"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Target, Plus, Trash2, Loader2, ChevronDown, ChevronRight,
  CheckCircle2, User, ListChecks, Edit2, Check, X
} from "lucide-react";
import { createClient } from "@/app/utils/supabase";
import { parseNotes, stringifyNotes, type BudgetData } from "@/app/utils/budget";

type Task = {
  id: string; title: string; description: string | null; task_type: string | null;
  status: string | null; dependency: string | null; assigned_to: string | null;
  weight: number | null; notes: string | null; budget?: BudgetData;
  // New columns (see SQL step)
  budget_2027?: number | string | null;
  label_current?: string | null;
  label_2026?: string | null;
  label_2027?: string | null;
  // Columns created by earlier attempts (used as fallback if notes are empty)
  budget_2026?: number | string | null;
  current_value?: number | string | null;
};
type Profile = { id: string; full_name: string | null };
type KpiNode = Task & { tasks: Task[]; progress: { total: number; completed: number } };
type GoalNode = Task & { kpis: KpiNode[]; progress: { total: number; completed: number } };
type KeyNode = Task & {
  goals: GoalNode[];
  directKpis: KpiNode[];
  directTasks: Task[];
  progress: { total: number; completed: number };
};

const inputCls = "w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500";
const blueInputCls = "w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white text-center focus:outline-none focus:border-blue-500";

const fmt = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "0";
};

// Partner CRM stores project_sites.partner_revenue in whatever unit it is typed in.
// If you enter it in full KES but your Key Numbers are in MKES, set this to 1000000.
const REVENUE_DIVISOR = 1;

// Your database has no separate calls table (only `meetings`), so calls logged
// in the CRM are counted through `meetings`. If you later add a calls table,
// put its exact name here and it will be added to the total.
const CALLS_TABLE: string | null = null;

// A Key Number whose YTD is calculated automatically from the Partner CRM
const isRevenueKey = (title: string) => /revenue/i.test(title) && /partner/i.test(title);
// A Key Number whose YTD is the count of partner interactions from the Partner CRM
const isInteractionsKey = (title: string) => /interaction/i.test(title) && /partner/i.test(title);

export default function KpiTracker() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [keyNumbers, setKeyNumbers] = useState<KeyNode[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);

  // Auto revenue from the Partner CRM (all project sites of partner-linked projects)
  const [partnerRevenue, setPartnerRevenue] = useState(0);
  const [revenueReady, setRevenueReady] = useState(false);
  // Auto interactions from the Partner CRM (meetings linked to a partner)
  const [partnerInteractions, setPartnerInteractions] = useState(0);
  const [interactionsReady, setInteractionsReady] = useState(false);
  // Shown on the card when a CRM lookup fails, so it never fails silently
  const [crmNote, setCrmNote] = useState<string | null>(null);

  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [expandedGoal, setExpandedGoal] = useState<string | null>(null);
  const [expandedKpi, setExpandedKpi] = useState<string | null>(null);

  const [addMode, setAddMode] = useState<"key" | "goal" | "key_kpi" | "key_task" | "kpi" | "task" | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", description: "", target: "", bCurr: "", bNext: "", aCurr: "", unit: "MKES" });
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBudget, setEditBudget] = useState<BudgetData>({});
  const [ef, setEf] = useState({ ytd: "", b26: "", b27: "", lc: "", l26: "", l27: "", unit: "" });

  // Year is read on the client inside loadData (never during render) so the route can prerender safely
  const [currentYear, setCurrentYear] = useState(0);
  const nextYear = currentYear + 1;
  const defLabelCurrent = "YTD";
  const defLabel26 = `${currentYear} BUD`;
  const defLabel27 = `${nextYear} BUD`;

  const loadData = useCallback(async () => {
    setLoading(true);
    const thisYear = new Date().getFullYear();
    setCurrentYear(thisYear);
    const { data: allTasks } = await supabase.from("tasks").select("*");
    const { data: profData } = await supabase.from("profiles").select("id, full_name");
    if (profData) setProfiles(profData as Profile[]);

    // Partner CRM revenue: same calculation as the CRM's "Revenue from Projects" tile
    try {
      const [projRes, siteRes] = await Promise.all([
        supabase.from("projects").select("id").not("partner_id", "is", null),
        supabase.from("project_sites").select("project_id, partner_revenue"),
      ]);
      if (!projRes.error && !siteRes.error) {
        const partnerProjectIds = new Set((projRes.data ?? []).map((p: any) => p.id));
        const total = (siteRes.data ?? [])
          .filter((x: any) => partnerProjectIds.has(x.project_id))
          .reduce((sum: number, x: any) => sum + (Number(x.partner_revenue) || 0), 0);
        setPartnerRevenue(total / REVENUE_DIVISOR);
        setRevenueReady(true);
      } else {
        setRevenueReady(false);
      }
    } catch {
      setRevenueReady(false);
    }

    // Partner CRM interactions: meetings linked to a partner.
    // Each table is counted on its own, so one failing table never zeroes the total.
    try {
      const countTable = async (table: string) => {
        const { count, error } = await supabase
          .from(table)
          .select("id", { count: "exact", head: true })
          .not("partner_id", "is", null);
        return { count: count ?? 0, error };
      };

      const meet = await countTable("meetings");
      const call = CALLS_TABLE ? await countTable(CALLS_TABLE) : { count: 0, error: null };

      if (meet.error) {
        // meetings is the essential table: if it fails, fall back to the manual value
        console.warn("Partner meetings lookup failed", meet.error);
        setCrmNote(meet.error.message);
        setInteractionsReady(false);
      } else {
        setPartnerInteractions(meet.count + call.count);
        setInteractionsReady(true);
        // Soft warning only: the number still shows
        setCrmNote(call.error ? `calls not counted (${call.error.message})` : null);
      }
    } catch (err: any) {
      setCrmNote(err?.message || "lookup failed");
      setInteractionsReady(false);
    }

    if (allTasks) {
      const all = (allTasks as Task[]).map(t => ({ ...t, budget: parseNotes(t.notes) }));
      const keyTasks = all.filter((t) => t.task_type === "key_number");
      const goalTasks = all.filter((t) => t.task_type === "goal");
      const kpiTasks = all.filter((t) => t.task_type === "kpi");
      const actionTasks = all.filter((t) => t.task_type === "plan" || t.task_type === "project" || t.task_type === "ad_hoc");

      const tasksUnderKpi = (kpiId: string) => actionTasks.filter((t) => t.dependency === `KPI:${kpiId}`);
      const kpisUnderGoal = (goalId: string) => kpiTasks.filter((t) => t.dependency === `GOAL:${goalId}`);
      const directKpisUnderKey = (keyId: string) => kpiTasks.filter((t) => t.dependency === `KEY:${keyId}`);
      const directTasksUnderKey = (keyId: string) => actionTasks.filter((t) => t.dependency === `KEY:${keyId}`);

      const structured: KeyNode[] = keyTasks.map((key) => {
        let keyTotal = 0; let keyCompleted = 0;

        const linkedGoals = goalTasks.filter((g) => g.dependency === `KEY:${key.id}`);
        const goalsWithKpis: GoalNode[] = linkedGoals.map((goal) => {
          const linkedKpis = kpisUnderGoal(goal.id);
          let goalTotal = 0; let goalCompleted = 0;
          const kpisWithTasks: KpiNode[] = linkedKpis.map((kpi) => {
            const linked = tasksUnderKpi(kpi.id);
            const completed = linked.filter((t) => t.status === "Verified").length;
            goalTotal += linked.length; goalCompleted += completed;
            return { ...kpi, tasks: linked, progress: { total: linked.length, completed } };
          });
          keyTotal += goalTotal; keyCompleted += goalCompleted;
          return { ...goal, kpis: kpisWithTasks, progress: { total: goalTotal, completed: goalCompleted } };
        });

        const directKpis: KpiNode[] = directKpisUnderKey(key.id).map((kpi) => {
          const linked = tasksUnderKpi(kpi.id);
          const completed = linked.filter((t) => t.status === "Verified").length;
          keyTotal += linked.length; keyCompleted += completed;
          return { ...kpi, tasks: linked, progress: { total: linked.length, completed } };
        });

        const directTasks = directTasksUnderKey(key.id);
        keyTotal += directTasks.length;
        keyCompleted += directTasks.filter((t) => t.status === "Verified").length;

        return { ...key, goals: goalsWithKpis, directKpis, directTasks, progress: { total: keyTotal, completed: keyCompleted } };
      });

      setKeyNumbers(structured);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { loadData(); }, [loadData]);

  const resetForm = () => setForm({ title: "", description: "", target: "", bCurr: "", bNext: "", aCurr: "", unit: "MKES" });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);

    if (addMode === "key") {
      const notesStr = stringifyNotes({
        description: form.description || undefined,
        target_current: form.target || undefined,
        budget_current: form.bCurr || undefined,
        actual_current: form.aCurr || undefined,
        unit: form.unit || "MKES",
      });
      const { error } = await supabase.from("tasks").insert({
        title: form.title.trim(), task_type: "key_number", status: "In Progress", notes: notesStr,
        budget_2027: form.bNext ? Number(form.bNext) : null,
      });
      if (error) alert("Failed to save: " + error.message);
    } else if (addMode === "goal" && parentId) {
      await supabase.from("tasks").insert({ title: form.title.trim(), task_type: "goal", status: "To Do", dependency: `KEY:${parentId}` });
    } else if (addMode === "key_kpi" && parentId) {
      await supabase.from("tasks").insert({ title: form.title.trim(), task_type: "kpi", status: "To Do", dependency: `KEY:${parentId}` });
    } else if (addMode === "key_task" && parentId) {
      await supabase.from("tasks").insert({ title: form.title.trim(), task_type: "plan", status: "To Do", dependency: `KEY:${parentId}` });
    } else if (addMode === "kpi" && parentId) {
      await supabase.from("tasks").insert({ title: form.title.trim(), task_type: "kpi", status: "To Do", dependency: `GOAL:${parentId}` });
    } else if (addMode === "task" && parentId) {
      await supabase.from("tasks").insert({ title: form.title.trim(), task_type: "plan", status: "To Do", dependency: `KPI:${parentId}` });
    }

    setAddMode(null); setParentId(null); resetForm();
    setSaving(false); loadData();
  };

  const startEdit = (key: KeyNode) => {
    const b = key.budget || {};
    setEditingId(key.id);
    setEditBudget(b);
    setEf({
      ytd: String(b.actual_current || key.current_value || ""),
      b26: String(b.budget_current || key.budget_2026 || ""),
      b27: key.budget_2027 != null ? String(key.budget_2027) : "",
      lc: key.label_current || defLabelCurrent,
      l26: key.label_2026 || defLabel26,
      l27: key.label_2027 || defLabel27,
      unit: String(b.unit ?? "MKES"),
    });
  };

  const saveBudget = async (key: KeyNode) => {
    setSaving(true);
    const auto = (isRevenueKey(key.title) && revenueReady) || (isInteractionsKey(key.title) && interactionsReady);
    const merged: BudgetData = {
      ...editBudget,
      budget_current: ef.b26,
      unit: ef.unit,
      // For auto keys, the YTD value is never typed in
      actual_current: auto ? editBudget.actual_current : ef.ytd,
    };
    const { error } = await supabase.from("tasks").update({
      notes: stringifyNotes(merged),
      budget_2027: ef.b27 === "" ? null : Number(ef.b27),
      label_current: ef.lc.trim() || null,
      label_2026: ef.l26.trim() || null,
      label_2027: ef.l27.trim() || null,
    }).eq("id", key.id);
    setSaving(false);
    if (error) { alert("Failed to save: " + error.message); return; }
    setEditingId(null);
    loadData();
  };

  const handleDelete = async (id: string, kind: string) => {
    if (!confirm(`Delete this ${kind}? Linked items will be unlinked.`)) return;
    await supabase.from("tasks").delete().eq("id", id);
    loadData();
  };

  if (loading) return <div className="p-6 flex justify-center"><Loader2 className="animate-spin text-blue-500" /></div>;

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 mt-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <Target className="text-blue-500" size={20} /> Key Numbers (Strategic Targets)
        </h2>
        <button onClick={() => setAddMode("key")} className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-lg flex items-center gap-1">
          <Plus size={14} /> Add Key Number
        </button>
      </div>

      {addMode === "key" && (
        <form onSubmit={handleCreate} className="mb-6 p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Key Number Name</label>
            <input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="e.g. Revenue Generated from Partnerships" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Description</label>
            <input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inputCls} placeholder="Short description" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-xs text-slate-400 mb-1 block">Unit (e.g. MKES, %, Persons)</label><input value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value })} className={inputCls} placeholder="MKES" /></div>
            <div><label className="text-xs text-slate-400 mb-1 block">Target note (optional)</label><input value={form.target} onChange={e => setForm({ ...form, target: e.target.value })} className={inputCls} placeholder="e.g. 117" /></div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div><label className="text-xs text-slate-400 mb-1 block">YTD</label><input type="number" value={form.aCurr} onChange={e => setForm({ ...form, aCurr: e.target.value })} className={inputCls} placeholder="0" /></div>
            <div><label className="text-xs text-slate-400 mb-1 block">{defLabel26}</label><input type="number" value={form.bCurr} onChange={e => setForm({ ...form, bCurr: e.target.value })} className={inputCls} placeholder="326" /></div>
            <div><label className="text-xs text-slate-400 mb-1 block">{defLabel27}</label><input type="number" value={form.bNext} onChange={e => setForm({ ...form, bNext: e.target.value })} className={inputCls} placeholder="567" /></div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddMode(null)} className="bg-slate-800 text-white px-4 py-2 rounded-lg text-sm">Cancel</button>
            <button type="submit" disabled={saving} className="bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm">{saving ? <Loader2 className="animate-spin" size={16} /> : "Save"}</button>
          </div>
        </form>
      )}

      {addMode !== "key" && addMode !== null && (
        <form onSubmit={handleCreate} className="mb-6 p-4 bg-slate-950 border border-slate-800 rounded-xl flex flex-col md:flex-row gap-3 items-end">
          <div className="flex-1 w-full">
            <label className="text-xs text-slate-400 mb-1 block">
              {addMode === "goal" ? "Goal Name" : addMode === "key_kpi" ? "Performance Target (KPI)" : "Task Name"}
            </label>
            <input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} className={inputCls} placeholder="Enter title..." />
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setAddMode(null)} className="bg-slate-800 text-white px-4 py-2 rounded-lg text-sm">Cancel</button>
            <button type="submit" disabled={saving} className="bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm">{saving ? <Loader2 className="animate-spin" size={16} /> : "Save"}</button>
          </div>
        </form>
      )}

      <div className="space-y-4">
        {keyNumbers.length === 0 && <p className="text-sm text-slate-500">No Key Numbers added yet.</p>}
        {keyNumbers.map(key => {
          const taskPct = key.progress.total > 0 ? (key.progress.completed / key.progress.total) * 100 : 0;
          const isExpanded = expandedKey === key.id;
          const isEditing = editingId === key.id;
          const b = key.budget || {};

          const autoKind: "revenue" | "interactions" | null =
            isRevenueKey(key.title) && revenueReady ? "revenue"
            : isInteractionsKey(key.title) && interactionsReady ? "interactions"
            : null;
          const autoRevenue = autoKind !== null; // YTD is locked and read from the Partner CRM
          const ytd = autoKind === "revenue" ? partnerRevenue
            : autoKind === "interactions" ? partnerInteractions
            : Number(b.actual_current) || Number(key.current_value) || 0;
          const b26 = Number(b.budget_current) || Number(key.budget_2026) || 0;
          const b27 = Number(key.budget_2027) || 0;
          const unit = b.unit || "MKES";

          // Budget bar runs against the furthest budget; the white tick marks the 2026 budget
          const barMax = b27 > 0 ? b27 : b26;
          const budPct = barMax > 0 ? Math.min((ytd / barMax) * 100, 100) : 0;
          const tickPct = b27 > 0 && b26 > 0 ? Math.min((b26 / b27) * 100, 100) : null;

          const lc = key.label_current || defLabelCurrent;
          const l26 = key.label_2026 || defLabel26;
          const l27 = key.label_2027 || defLabel27;

          return (
            <div key={key.id} className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-lg transition-colors hover:border-slate-700">
              {/* ===== KEY NUMBER CARD ===== */}
              <div
                className="bg-slate-900/80 text-white p-5 cursor-pointer hover:bg-slate-900 transition-colors"
                onClick={() => setExpandedKey(isExpanded ? null : key.id)}
              >
                <div className="flex flex-col gap-5 md:flex-row md:items-center md:gap-8">
                  {/* LEFT: title + task progress */}
                  <div className="flex-1 min-w-0 w-full">
                    <h3 className="text-sm font-bold uppercase tracking-wide truncate">{key.title}</h3>
                    {b.description && <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">{b.description}</p>}
                    <div className="mt-3 h-2.5 w-full overflow-hidden rounded bg-slate-800 border border-slate-700">
                      <div className="h-full bg-blue-500 transition-all" style={{ width: `${taskPct}%` }} />
                    </div>
                    <p className="mt-1 text-xs font-bold uppercase text-slate-300">{key.progress.completed}/{key.progress.total} tasks</p>
                  </div>

                  {/* RIGHT: YTD / BUD / BUD + small bar */}
                  <div className="w-full md:w-[22rem] shrink-0" onClick={isEditing ? (e) => e.stopPropagation() : undefined}>
                    <div className="flex items-center justify-end gap-1 mb-2">
                      {isEditing ? (
                        <>
                          <button onClick={(e) => { e.stopPropagation(); saveBudget(key); }} disabled={saving} className="p-1 text-emerald-500 hover:text-emerald-400"><Check size={18} /></button>
                          <button onClick={(e) => { e.stopPropagation(); setEditingId(null); }} className="p-1 text-slate-500 hover:text-slate-300"><X size={18} /></button>
                        </>
                      ) : (
                        <button onClick={(e) => { e.stopPropagation(); startEdit(key); }} className="p-1 text-slate-500 hover:text-blue-400" title="Edit"><Edit2 size={15} /></button>
                      )}
                      <button onClick={(e) => { e.stopPropagation(); handleDelete(key.id, "Key Number"); }} className="p-1 text-slate-500 hover:text-red-400" title="Delete"><Trash2 size={15} /></button>
                      {isExpanded ? <ChevronDown size={18} className="text-slate-400" /> : <ChevronRight size={18} className="text-slate-400" />}
                    </div>

                    {!isEditing ? (
                      <>
                        <div className="grid grid-cols-3 text-center">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{lc}</p>
                            <p className="mt-1 text-lg font-bold text-white">{fmt(ytd)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{l26}</p>
                            <p className="mt-1 text-lg font-bold text-slate-300">{b26 ? fmt(b26) : "—"}</p>
                          </div>
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{l27}</p>
                            <p className="mt-1 text-lg font-bold text-amber-400">{b27 ? fmt(b27) : "—"}</p>
                          </div>
                        </div>
                        <div className="relative mx-auto mt-2 h-1.5 w-[85%] overflow-hidden rounded bg-slate-800 border border-slate-700">
                          <div className="h-full bg-amber-400 transition-all" style={{ width: `${budPct}%` }} />
                          {tickPct !== null && (
                            <div className="absolute top-0 h-full w-0.5 bg-white/90" style={{ left: `${tickPct}%` }} title={l26} />
                          )}
                        </div>
                        <p className="mt-1 text-center text-[10px] text-slate-500">
                          {autoKind === "interactions"
                            ? `Counted from Partner CRM meetings${CALLS_TABLE ? " & calls" : ""}${crmNote ? ` · ${crmNote}` : ""}`
                            : <>{unit}{autoKind === "revenue" ? " · YTD auto-calculated from Partner CRM" : ""}</>}
                          {!autoKind && isInteractionsKey(key.title) && ` · Partner CRM unavailable${crmNote ? `: ${crmNote}` : ""}. Showing manual value.`}
                        </p>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <input value={ef.lc} onChange={e => setEf({ ...ef, lc: e.target.value })} className={blueInputCls} placeholder={defLabelCurrent} />
                            <input type="number" value={autoRevenue ? String(ytd) : ef.ytd} disabled={autoRevenue} onChange={e => setEf({ ...ef, ytd: e.target.value })} className={`${blueInputCls} ${autoRevenue ? "opacity-60 cursor-not-allowed" : ""}`} />
                          </div>
                          <div className="space-y-1">
                            <input value={ef.l26} onChange={e => setEf({ ...ef, l26: e.target.value })} className={blueInputCls} placeholder={defLabel26} />
                            <input type="number" value={ef.b26} onChange={e => setEf({ ...ef, b26: e.target.value })} className={blueInputCls} />
                          </div>
                          <div className="space-y-1">
                            <input value={ef.l27} onChange={e => setEf({ ...ef, l27: e.target.value })} className={blueInputCls} placeholder={defLabel27} />
                            <input type="number" value={ef.b27} onChange={e => setEf({ ...ef, b27: e.target.value })} className={blueInputCls} />
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <span className="text-[10px] text-slate-400">Unit</span>
                          <input value={ef.unit} onChange={e => setEf({ ...ef, unit: e.target.value })} className={`${blueInputCls} !w-20`} />
                        </div>
                        {autoRevenue && <p className="text-[10px] text-right text-slate-500">YTD is locked: it is read from the Partner CRM.</p>}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* ===== EXPANDED: goals / KPIs / tasks ===== */}
              {isExpanded && (
                <div className="border-t border-slate-800 bg-slate-950 p-4 pl-6 md:pl-12 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => { setParentId(key.id); setAddMode("goal"); }} className="text-xs bg-slate-800 text-slate-300 hover:text-white px-3 py-1.5 rounded-lg flex items-center gap-1"><Plus size={12} /> Add Goal</button>
                    <button onClick={() => { setParentId(key.id); setAddMode("key_kpi"); }} className="text-xs bg-slate-800 text-indigo-300 hover:text-indigo-200 px-3 py-1.5 rounded-lg flex items-center gap-1"><Plus size={12} /> Add Direct KPI</button>
                    <button onClick={() => { setParentId(key.id); setAddMode("key_task"); }} className="text-xs bg-slate-800 text-emerald-300 hover:text-emerald-200 px-3 py-1.5 rounded-lg flex items-center gap-1"><Plus size={12} /> Add Direct Task</button>
                  </div>

                  {key.directKpis.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold text-indigo-400 uppercase tracking-wide mb-2">Direct Targets</p>
                      {key.directKpis.map((kpi) => (
                        <KpiRow key={kpi.id} kpi={kpi} profiles={profiles} expanded={expandedKpi === kpi.id} onToggle={() => setExpandedKpi(expandedKpi === kpi.id ? null : kpi.id)} onAddTask={() => { setParentId(kpi.id); setAddMode("task"); }} onDelete={() => handleDelete(kpi.id, "KPI")} />
                      ))}
                    </div>
                  )}

                  {key.directTasks.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold text-emerald-400 uppercase tracking-wide mb-2">Direct Tasks</p>
                      {key.directTasks.map((t) => <TaskRow key={t.id} task={t} profiles={profiles} onDelete={() => handleDelete(t.id, "Task")} />)}
                    </div>
                  )}

                  {key.goals.length > 0 && (
                    <div>
                      <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-2">Goals</p>
                      {key.goals.map((goal) => {
                        const isGoalExpanded = expandedGoal === goal.id;
                        const goalPercent = goal.progress.total > 0 ? (goal.progress.completed / goal.progress.total) * 100 : 0;
                        return (
                          <div key={goal.id} className="bg-slate-950 border border-slate-800 rounded-lg overflow-hidden mb-2">
                            <div className="p-3 flex items-center justify-between cursor-pointer hover:bg-slate-900" onClick={() => setExpandedGoal(isGoalExpanded ? null : goal.id)}>
                              <div className="flex items-center gap-3 flex-1">
                                <CheckCircle2 size={16} className={goalPercent === 100 ? "text-emerald-500" : "text-slate-500"} />
                                <span className="text-sm text-slate-300 font-medium">{goal.title}</span>
                              </div>
                              <div className="flex items-center gap-4">
                                <span className="text-xs text-slate-500">{goal.progress.completed}/{goal.progress.total} done</span>
                                {isGoalExpanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
                              </div>
                            </div>
                            {isGoalExpanded && (
                              <div className="border-t border-slate-800 p-3 pl-8 space-y-3 bg-slate-900/30">
                                <div className="flex justify-between items-center mb-2">
                                  <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">KPIs under this Goal</p>
                                  <button onClick={() => { setParentId(goal.id); setAddMode("kpi"); }} className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-1"><Plus size={10} /> Add KPI</button>
                                </div>
                                {goal.kpis.length === 0 && <p className="text-xs text-slate-500">No KPIs linked yet.</p>}
                                {goal.kpis.map((kpi) => (
                                  <KpiRow key={kpi.id} kpi={kpi} profiles={profiles} expanded={expandedKpi === kpi.id} onToggle={() => setExpandedKpi(expandedKpi === kpi.id ? null : kpi.id)} onAddTask={() => { setParentId(kpi.id); setAddMode("task"); }} onDelete={() => handleDelete(kpi.id, "KPI")} />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KpiRow({ kpi, profiles, expanded, onToggle, onAddTask, onDelete }: any) {
  return (
    <div className="bg-slate-950 border border-slate-800 rounded-md overflow-hidden mb-2">
      <div className="p-3 flex items-center justify-between cursor-pointer hover:bg-slate-900" onClick={onToggle}>
        <div className="flex items-center gap-3 flex-1">
          <Target size={14} className="text-indigo-400" />
          <span className="text-xs text-slate-300 font-medium">{kpi.title}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-slate-500">{kpi.progress.completed}/{kpi.progress.total} done</span>
          <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="text-slate-500 hover:text-red-400 p-1"><Trash2 size={12} /></button>
          {expanded ? <ChevronDown size={14} className="text-slate-400" /> : <ChevronRight size={14} className="text-slate-400" />}
        </div>
      </div>
      {expanded && (
        <div className="border-t border-slate-800 p-2 pl-6 space-y-2 bg-slate-900/20">
          <div className="flex justify-between items-center mb-2">
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide flex items-center gap-1"><ListChecks size={10} /> Tasks</p>
            <button onClick={onAddTask} className="text-[10px] text-blue-400 hover:text-blue-300 flex items-center gap-1"><Plus size={10} /> Add Task</button>
          </div>
          {kpi.tasks.length === 0 && <p className="text-[10px] text-slate-500">No tasks linked.</p>}
          {kpi.tasks.map((t: any) => <TaskRow key={t.id} task={t} profiles={profiles} />)}
        </div>
      )}
    </div>
  );
}

function TaskRow({ task, profiles, onDelete }: any) {
  const assignee = profiles.find((p: any) => p.id === task.assigned_to)?.full_name || "Unassigned";
  return (
    <div className="flex justify-between items-center p-2 rounded bg-slate-950 border border-slate-800/50 mb-1">
      <div className="flex-1 min-w-0">
        <p className="text-xs text-slate-300 truncate">{task.title}</p>
        <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5"><User size={10} /> {assignee}</p>
      </div>
      <div className="flex items-center gap-2">
        <span className={`text-[10px] px-2 py-0.5 rounded-full ${task.status === "Verified" ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-800 text-slate-400"}`}>{task.status}</span>
        {onDelete && <button onClick={onDelete} className="text-slate-500 hover:text-red-400 p-1"><Trash2 size={12} /></button>}
      </div>
    </div>
  );
}