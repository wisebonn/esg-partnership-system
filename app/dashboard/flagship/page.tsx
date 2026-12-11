"use client";

import { useEffect, useState, useMemo } from "react";
import { createClient } from "@/app/utils/supabase";
import { 
  Leaf, Flame, ExternalLink, CheckCircle2, AlertTriangle, Plus, Loader2, ArrowLeft, 
  Target, Upload, ShieldCheck, X, ClipboardCheck, ListChecks, Settings, Activity, Trash2, Link as LinkIcon, FileDown, PlusCircle, Pencil, TreePine, Repeat
} from "lucide-react";

// --- TYPES ---
type Pillar = {
  id: string; name: string; scope: string; theme_color: string; hero_image_url: string;
  default_unit: string; emission_factor: number; formula_display_string: string;
};
type ConsumptionLog = {
  id: string; pillar_id: string; raw_quantity: number; calculated_co2e: number; verification_status: string; period_start: string;
};
type Initiative = {
  id: string; pillar_id: string; title: string; description: string; target_value: number; status: string; context: string; evidence_url?: string | null; data_to_collect?: string;
};
type InitiativeAction = {
  id: string; initiative_id: string; title: string; completed: boolean;
};
type EsgTask = {
  id: string; title: string; description: string; due_date: string | null; status: string; pillar_id: string | null;
  recurrence?: string | null; last_completed_at?: string | null;
};
type TargetSetting = {
  id: string; target_name: string; target_reduction: number; target_year: number;
};
type LogEvidence = { id: string; log_id: string; file_url: string };
type ActionEvidence = { id: string; action_id: string; file_url: string };
type Me = { role: string | null; can_approve: boolean | null; can_override: boolean | null };

// --- PROVEN INITIATIVES WITH DATA GUIDANCE ---
const PROVEN_INITIATIVES: Record<string, { title: string, desc: string, target: number, context: string, data: string, actions: string[] }[]> = {
  "Fuel Consumption": [
    { title: "Fleet Route Optimization", desc: "Use telematics to cut idle time in service vans.", target: 12, context: "Scope 1 reduction aligned with GHG Protocol.", data: "Baseline fuel card statements, Telematics idle-time reports, Post-implementation fuel efficiency (km/L).", actions: ["Install telematics in 10 vans", "Analyze 1 month of idle data", "Retrain drivers on eco-driving"] },
    { title: "Solar-Hybrid Generator Shift", desc: "Replace daytime diesel generator hours with solar.", target: 30, context: "Reduces reliance on fossil fuels.", data: "Generator run-hours, Diesel litres consumed, Solar inverter output (kWh).", actions: ["Conduct site solar feasibility study", "Procure hybrid inverter", "Install panels"] },
    { title: "Driver Eco-Driving Training", desc: "Train drivers to reduce idling and harsh braking.", target: 5, context: "Cost-effective Scope 1 reduction.", data: "Pre/post-training fuel efficiency (km/L), Training attendance sheet.", actions: ["Hire external eco-driving consultant", "Conduct 2-day training", "Track fleet fuel efficiency for 3 months"] }
  ],
  "Power Consumption": [
    { title: "LED Retrofit & Occupancy Sensors", desc: "Upgrade lighting to LED with automated sensors.", target: 15, context: "Aligned with Kenya's Energy Act efficiency guidelines.", data: "KPLC bills (baseline), Procurement invoices for LEDs, Photos of installed sensors.", actions: ["Audit current lighting load", "Install motion sensors", "Replace 100% halogen bulbs"] },
    { title: "Rooftop Solar PV Transition", desc: "Install solar to offset peak daytime grid draw.", target: 30, context: "Scope 2 reduction via renewable energy.", data: "KPLC bills, Inverter generation logs, Commissioning certificate.", actions: ["Get 3 quotes from Tier 1 vendors", "Approve CapEx budget", "Commission 50kW system"] },
    { title: "HVAC Optimization", desc: "Optimize chillers and AHUs to run only during occupied hours.", target: 20, context: "Reduces peak demand charges and kWh.", data: "BMS screenshots (run-hours), KPLC peak demand charges.", actions: ["Install smart thermostats", "Set schedule to occupancy hours", "Conduct quarterly maintenance"] }
  ],
  "Water Consumption": [
    { title: "Leak Detection & Aerators", desc: "Install low-flow fixtures and fix hidden leaks.", target: 20, context: "Supports SDG 6 (Clean Water and Sanitation).", data: "Water meter readings, Plumber invoices, Photos of installed aerators.", actions: ["Walk-through leak inspection", "Install 50 aerators", "Track monthly KPLC water bill"] },
    { title: "Rainwater Harvesting", desc: "Capture roof runoff for facility cleaning.", target: 50, context: "Reduces municipal water footprint.", data: "Litres captured in storage tanks, Monthly utility bill comparison.", actions: ["Install gutters and first-flush diverters", "Install 10,000L storage tank", "Connect to wash bay"] },
    { title: "Greywater Recycling", desc: "Treat and reuse water from sinks/showers for toilets.", target: 30, context: "Advanced water circularity.", data: "Recycled litres logged, System schematics.", actions: ["Install greywater treatment system", "Separate plumbing lines", "Monitor recycled volume"] }
  ],
  "Paper Consumption": [
    { title: "Digital Sign-Off Workflow", desc: "Mandate e-signatures for internal memos.", target: 50, context: "Scope 3 supply chain reduction.", data: "Ream purchase counts (baseline), E-signature software license.", actions: ["Select e-sign software (e.g., DocuSign)", "Train staff on digital workflows", "Phase out all physical LPOs"] },
    { title: "Pull-Printing (PIN Release)", desc: "Require badge/PIN release at printers.", target: 100, context: "Prevents uncollected printouts.", data: "Print server logs, Procurement invoices for paper.", actions: ["Enable secure print on all MFPs", "Set default to double-sided", "Remove individual desk printers"] },
    { title: "Recycled Paper Mandate", desc: "Switch 100% of remaining paper to recycled.", target: 20, context: "Reduces virgin pulp demand.", data: "Vendor certificates, Procurement invoices.", actions: ["Identify certified recycled paper supplier", "Update procurement policy", "Track monthly purchase volumes"] }
  ],
  "Business Flights": [
    { title: "Virtual Meeting Mandate", desc: "Replace domestic flights with video calls.", target: 30, context: "Reduces Scope 3 business travel emissions.", data: "Flight booking logs, Travel policy signed by VP.", actions: ["Upgrade Zoom/Teams licenses", "Set policy: domestic flights require VP approval"] },
    { title: "Economy Class Mandate", desc: "Require economy class for all flights under 6 hours.", target: 15, context: "Premium classes have 3x the carbon footprint.", data: "Flight itineraries, Updated travel policy.", actions: ["Draft policy update", "Get executive sign-off", "Update booking tool defaults"] },
    { title: "Direct Flight Preference", desc: "Mandate direct flights to avoid takeoff emissions.", target: 10, context: "Takeoffs are the most carbon-intensive phase.", data: "Passenger-km data, Booking tool screenshots.", actions: ["Configure booking tool to prioritize direct", "Add policy note to travel portal"] }
  ],
  "Afforestation & Trees": [
    { title: "Community Tree Survival Program", desc: "Plant trees with 6-month GPS survival audits.", target: 1000, context: "Verified carbon sink removal.", data: "GPS-tagged survival photos, Forestry commission report.", actions: ["Partner with local forestry commission", "Plant 1,000 indigenous saplings", "Schedule 6-month survival audit"] },
    { title: "Mangrove Restoration", desc: "Restore coastal mangroves which sequester 4x more carbon.", target: 500, context: "High-impact blue carbon sink.", data: "Hectares planted, Survival audit photos.", actions: ["Identify coastal restoration site", "Engage local community for planting", "Monitor survival rate"] },
    { title: "Agroforestry", desc: "Plant trees on agricultural land for dual benefit.", target: 200, context: "Combines carbon sequestration with food security.", data: "Farmer contracts, Tree growth measurements.", actions: ["Select 10 partner farms", "Distribute saplings", "Conduct annual growth audit"] }
  ]
};

// --- DATE HELPERS (reminders) ---
const pad2 = (n: number) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const addMonthsStr = (dateStr: string, months: number) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  const first = new Date(y, m - 1 + months, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return `${first.getFullYear()}-${pad2(first.getMonth() + 1)}-${pad2(Math.min(d, lastDay))}`;
};
const RECURRENCE_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, yearly: 12 };
// Next due date strictly after today, stepping from the current due date
const nextDueDate = (due: string | null, rec: string) => {
  let next = due || todayStr();
  do { next = addMonthsStr(next, RECURRENCE_MONTHS[rec]); } while (next <= todayStr());
  return next;
};
const daysUntil = (dateStr: string, today: string) =>
  Math.round((new Date(dateStr + "T00:00:00").getTime() - new Date(today + "T00:00:00").getTime()) / 86400000);

export default function FlagshipPage() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [logs, setLogs] = useState<ConsumptionLog[]>([]);
  const [initiatives, setInitiatives] = useState<Initiative[]>([]);
  const [actions, setActions] = useState<InitiativeAction[]>([]);
  const [esgTasks, setEsgTasks] = useState<EsgTask[]>([]);
  const [target, setTarget] = useState<TargetSetting | null>(null);

  // Permissions + evidence
  const [me, setMe] = useState<Me | null>(null);
  const [logEvidence, setLogEvidence] = useState<LogEvidence[]>([]);
  const [actionEvidence, setActionEvidence] = useState<ActionEvidence[]>([]);
  
  // Navigation
  const [activePillarId, setActivePillarId] = useState<string | null>(null);
  const [activeInitiativeId, setActiveInitiativeId] = useState<string | null>(null);

  // Modals
  const [isLogModalOpen, setIsLogModalOpen] = useState(false);
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [savingLog, setSavingLog] = useState(false);
  const [logForm, setLogForm] = useState({ raw_quantity: "", period_start: "", period_end: "" });
  
  const [evidenceLogId, setEvidenceLogId] = useState<string | null>(null);
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [uploadingEvidence, setUploadingEvidence] = useState(false);

  const [initEvidenceId, setInitEvidenceId] = useState<string | null>(null);
  const [initEvidenceUrl, setInitEvidenceUrl] = useState("");
  const [savingInitEvidence, setSavingInitEvidence] = useState(false);

  const [proofActionId, setProofActionId] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState("");
  const [savingProof, setSavingProof] = useState(false);

  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [targetForm, setTargetForm] = useState({ target_name: "", target_reduction: 0, target_year: 2030 });

  const [isCustomInitModalOpen, setIsCustomInitModalOpen] = useState(false);
  const [customInitForm, setCustomInitForm] = useState({ title: "", description: "", target_value: "", context: "", data_to_collect: "", actions: "" });

  // "Today" is set on the client inside fetchData (never during render) so the route can prerender safely
  const [today, setToday] = useState("");

  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [savingReminder, setSavingReminder] = useState(false);
  const [reminderForm, setReminderForm] = useState({ title: "", description: "", due_date: "", recurrence: "none" });

  // Permissions
  // canOverride = the person who can unverify (Lydia, via profiles.can_override)
  const canOverride = me?.can_override === true;
  const isManager = canOverride || me?.role === "manager" || me?.can_approve === true;

  const fetchData = async () => {
    setToday(todayStr());
    const { data: auth } = await supabase.auth.getUser();
    if (auth?.user) {
      const { data: prof } = await supabase.from("profiles").select("role,can_approve,can_override").eq("id", auth.user.id).maybeSingle();
      setMe((prof as Me) ?? null);
    }

    const { data: pillarData } = await supabase.from("pillars").select("*").order("name");
    if (pillarData) setPillars(pillarData);
    
    const { data: logData } = await supabase.from("consumption_logs").select("*").order("period_start", { ascending: true });
    if (logData) setLogs(logData);

    const { data: initData } = await supabase.from("initiatives").select("*");
    if (initData) setInitiatives(initData);

    const { data: actionData } = await supabase.from("initiative_actions").select("*");
    if (actionData) setActions(actionData);

    const { data: evFiles } = await supabase.from("evidence_files").select("id,log_id,file_url");
    if (evFiles) setLogEvidence(evFiles as LogEvidence[]);

    const { data: actEv } = await supabase.from("initiative_action_evidence").select("id,action_id,file_url").order("created_at", { ascending: true });
    if (actEv) setActionEvidence(actEv as ActionEvidence[]);

    const { data: taskData } = await supabase.from("esg_tasks").select("*").order("due_date", { ascending: true });
    if (taskData) setEsgTasks(taskData);

    const { data: targetData } = await supabase.from("target_settings").select("*").limit(1).maybeSingle();
    if (targetData) {
       setTarget(targetData);
       setTargetForm({ target_name: targetData.target_name, target_reduction: targetData.target_reduction, target_year: targetData.target_year });
    }

    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  // --- MATH & CALCULATIONS ---
  const totalEmissions = useMemo(() => logs.filter(l => {
    const p = pillars.find(pil => pil.id === l.pillar_id);
    return p && !p.name.includes("Trees");
  }).reduce((sum, l) => sum + l.calculated_co2e, 0), [logs, pillars]);

  const totalSequestration = useMemo(() => {
    const treePillar = pillars.find(p => p.name.includes("Trees"));
    if (!treePillar) return 0;
    return logs.filter(l => l.pillar_id === treePillar.id).reduce((sum, l) => sum + l.calculated_co2e, 0);
  }, [logs, pillars]);

  const netBalance = totalEmissions - totalSequestration;
  const verifiedCount = logs.filter(l => l.verification_status === "Verified").length;
  const verificationRate = logs.length > 0 ? Math.round((verifiedCount / logs.length) * 100) : 0;
  
  const targetReduction = target?.target_reduction || 0;
  const percentToGoal = targetReduction > 0 ? Math.min(Math.round((totalSequestration / targetReduction) * 100), 100) : 0;

  const dateMap = new Map<string, { date: string, total: number }>();
  logs.forEach(log => {
    const dateStr = new Date(log.period_start).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    if (!dateMap.has(dateStr)) dateMap.set(dateStr, { date: dateStr, total: 0 });
    dateMap.get(dateStr)!.total += log.calculated_co2e;
  });
  const chartData = Array.from(dateMap.values());

  // --- REMINDER / TRACKING HELPERS ---
  const hasLogThisMonth = (pillarId: string) =>
    !!today && logs.some(l => l.pillar_id === pillarId && l.period_start.slice(0, 7) === today.slice(0, 7));
  const overdueCountFor = (pillarId: string) =>
    esgTasks.filter(t => t.pillar_id === pillarId && t.status !== "Completed" && t.due_date && !!today && t.due_date.slice(0, 10) < today).length;

  // --- ACTIONS ---
  const openLogModal = (logToEdit?: ConsumptionLog) => {
    if (logToEdit) {
      setEditingLogId(logToEdit.id);
      setLogForm({ 
        raw_quantity: logToEdit.raw_quantity.toString(), 
        period_start: logToEdit.period_start.split("T")[0], 
        period_end: logToEdit.period_start.split("T")[0]
      });
    } else {
      setEditingLogId(null);
      setLogForm({ raw_quantity: "", period_start: "", period_end: "" });
    }
    setIsLogModalOpen(true);
  };

  const handleSaveLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePillarId || !logForm.raw_quantity) return;
    const pillar = pillars.find(p => p.id === activePillarId);
    if (!pillar) return;
    setSavingLog(true);

    const qty = parseFloat(logForm.raw_quantity);
    const calculatedCo2e = qty * pillar.emission_factor;

    if (editingLogId) {
      const { error } = await supabase.from("consumption_logs").update({
        period_start: logForm.period_start, period_end: logForm.period_end || logForm.period_start,
        raw_quantity: qty, calculated_co2e: calculatedCo2e
      }).eq("id", editingLogId);
      setSavingLog(false);
      if (!error) { setIsLogModalOpen(false); fetchData(); }
      else alert("Failed to update: " + error.message);
    } else {
      const { error } = await supabase.from("consumption_logs").insert({
        pillar_id: activePillarId, period_start: logForm.period_start || new Date().toISOString().split("T")[0],
        period_end: logForm.period_end || new Date().toISOString().split("T")[0],
        raw_quantity: qty, calculated_co2e: calculatedCo2e, verification_status: "Pending"
      });
      setSavingLog(false);
      if (!error) { setIsLogModalOpen(false); fetchData(); }
      else alert("Failed to save: " + error.message);
    }
  };

  const handleDeleteLog = async (id: string) => {
    if (!confirm("Delete this consumption log? This action cannot be undone.")) return;
    await supabase.from("consumption_logs").delete().eq("id", id);
    fetchData();
  };

  const handleUploadEvidence = async (e: React.FormEvent) => {
    e.preventDefault(); if (!evidenceLogId || !evidenceUrl.trim()) return;
    setUploadingEvidence(true);
    const { error: evError } = await supabase.from("evidence_files").insert({ log_id: evidenceLogId, file_url: evidenceUrl.trim(), file_type: "link" });
    if (evError) { alert("Failed to save evidence: " + evError.message); setUploadingEvidence(false); return; }
    const { error: logError } = await supabase.from("consumption_logs").update({ verification_status: "Verified" }).eq("id", evidenceLogId);
    setUploadingEvidence(false);
    if (logError) { alert("Failed to update status: " + logError.message); return; }
    setEvidenceLogId(null); setEvidenceUrl(""); fetchData();
  };

  // Only the override person (Lydia) can unverify a log: removes its evidence and re-opens it
  const handleUnverifyLog = async (id: string) => {
    if (!canOverride) return;
    if (!confirm("Unverify this log? Its evidence link will be removed so you can edit it or upload new evidence.")) return;
    const { error: delErr } = await supabase.from("evidence_files").delete().eq("log_id", id);
    if (delErr) { alert("Failed to remove evidence: " + delErr.message); return; }
    const { error } = await supabase.from("consumption_logs").update({ verification_status: "Pending" }).eq("id", id);
    if (error) { alert("Failed to unverify: " + error.message); return; }
    fetchData();
  };

  const handleUploadInitEvidence = async (e: React.FormEvent) => {
    e.preventDefault(); if (!initEvidenceId || !initEvidenceUrl.trim()) return;
    setSavingInitEvidence(true);
    const { error } = await supabase.from("initiatives").update({ evidence_url: initEvidenceUrl.trim() }).eq("id", initEvidenceId);
    setSavingInitEvidence(false);
    if (!error) { setInitEvidenceId(null); setInitEvidenceUrl(""); fetchData(); }
    else alert("Failed to save: " + error.message);
  };

  // Proof per action step (many allowed per step)
  const handleAddProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proofActionId || !proofUrl.trim()) return;
    setSavingProof(true);
    const { error } = await supabase.from("initiative_action_evidence").insert({ action_id: proofActionId, file_url: proofUrl.trim() });
    setSavingProof(false);
    if (error) { alert("Failed to save proof: " + error.message); return; }
    setProofActionId(null); setProofUrl(""); fetchData();
  };

  const handleDeleteProof = async (id: string) => {
    if (!confirm("Remove this proof? You can upload a new one afterwards.")) return;
    const { error } = await supabase.from("initiative_action_evidence").delete().eq("id", id);
    if (error) { alert("Failed to remove proof: " + error.message); return; }
    fetchData();
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault(); if (!target) return;
    await supabase.from("target_settings").update({
      target_name: targetForm.target_name, target_reduction: targetForm.target_reduction, target_year: targetForm.target_year
    }).eq("id", target.id);
    setIsTargetModalOpen(false); fetchData();
  };

  const startInitiative = async (pillarId: string, tmpl: any) => {
    const { data: newInit, error: initErr } = await supabase.from("initiatives").insert({
      pillar_id: pillarId, title: tmpl.title, description: tmpl.desc, target_value: tmpl.target, context: tmpl.context, data_to_collect: tmpl.data, status: "Active"
    }).select("id").single();
    
    if (newInit && !initErr) {
      const actionsToInsert = tmpl.actions.map((a: string) => ({ initiative_id: newInit.id, title: a }));
      await supabase.from("initiative_actions").insert(actionsToInsert);
      setActiveInitiativeId(newInit.id);
      fetchData();
    } else {
      alert("Error starting initiative: " + initErr?.message);
    }
  };

  const handleSaveCustomInitiative = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePillarId) return;
    
    const actionsArray = customInitForm.actions.split("\n").filter(a => a.trim() !== "");
    
    const { data: newInit, error: initErr } = await supabase.from("initiatives").insert({
      pillar_id: activePillarId, title: customInitForm.title, description: customInitForm.description, 
      target_value: Number(customInitForm.target_value), context: customInitForm.context, 
      data_to_collect: customInitForm.data_to_collect, status: "Active"
    }).select("id").single();
    
    if (newInit && !initErr) {
      if (actionsArray.length > 0) {
        const actionsToInsert = actionsArray.map((a: string) => ({ initiative_id: newInit.id, title: a.trim() }));
        await supabase.from("initiative_actions").insert(actionsToInsert);
      }
      setIsCustomInitModalOpen(false);
      setCustomInitForm({ title: "", description: "", target_value: "", context: "", data_to_collect: "", actions: "" });
      setActiveInitiativeId(newInit.id);
      fetchData();
    } else {
      alert("Error creating custom initiative: " + initErr?.message);
    }
  };

  const deleteInitiative = async (id: string) => {
    if (!confirm("Are you sure you want to delete this initiative and all its actions?")) return;
    const actionIds = actions.filter(a => a.initiative_id === id).map(a => a.id);
    if (actionIds.length > 0) await supabase.from("initiative_action_evidence").delete().in("action_id", actionIds);
    await supabase.from("initiative_actions").delete().eq("initiative_id", id);
    await supabase.from("initiatives").delete().eq("id", id);
    setActiveInitiativeId(null);
    fetchData();
  };

  const toggleAction = async (actionId: string, current: boolean) => {
    await supabase.from("initiative_actions").update({ completed: !current }).eq("id", actionId);
    fetchData();
  };

  // Completing a recurring reminder rolls it forward to its next due date instead of closing it
  const toggleEsgTask = async (task: EsgTask) => {
    const rec = task.recurrence && task.recurrence !== "none" ? task.recurrence : null;
    let patch: Record<string, unknown>;
    if (task.status === "Completed") {
      patch = { status: "Pending" };
    } else if (rec) {
      patch = { due_date: nextDueDate(task.due_date ? task.due_date.slice(0, 10) : null, rec), status: "Pending", last_completed_at: new Date().toISOString() };
    } else {
      patch = { status: "Completed", last_completed_at: new Date().toISOString() };
    }
    const { error } = await supabase.from("esg_tasks").update(patch).eq("id", task.id);
    if (error) { alert("Failed to update reminder: " + error.message); return; }
    fetchData();
  };

  const handleSaveReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePillarId || !reminderForm.title.trim()) return;
    setSavingReminder(true);
    const { error } = await supabase.from("esg_tasks").insert({
      title: reminderForm.title.trim(),
      description: reminderForm.description.trim() || null,
      due_date: reminderForm.due_date || null,
      recurrence: reminderForm.recurrence,
      pillar_id: activePillarId,
      status: "Pending",
    });
    setSavingReminder(false);
    if (error) { alert("Failed to save reminder: " + error.message); return; }
    setIsReminderModalOpen(false);
    setReminderForm({ title: "", description: "", due_date: "", recurrence: "none" });
    fetchData();
  };

  const handleDeleteReminder = async (id: string) => {
    if (!confirm("Delete this reminder?")) return;
    await supabase.from("esg_tasks").delete().eq("id", id);
    fetchData();
  };

  // Manager approves initiative
  const handleApproveInitiative = async (initiativeId: string) => {
    await supabase.from("initiatives").update({ status: "Verified" }).eq("id", initiativeId);
    fetchData();
  };

  // Only the override person (Lydia) can undo a sign-off
  const handleUnverifyInitiative = async (initiativeId: string) => {
    if (!canOverride) return;
    if (!confirm("Remove the manager sign-off on this initiative? It will be unlocked for changes.")) return;
    await supabase.from("initiatives").update({ status: "Active" }).eq("id", initiativeId);
    fetchData();
  };

  // --- YTD REPORT GENERATOR ---
  const generateYtdReport = () => {
    const ytdLogs = logs.filter(l => new Date(l.period_start).getFullYear() === new Date().getFullYear());
    const ytdEmissions = ytdLogs.filter(l => { const p = pillars.find(pil => pil.id === l.pillar_id); return p && !p.name.includes("Trees"); }).reduce((s, l) => s + l.calculated_co2e, 0);
    const ytdSequestration = (() => { const treePillar = pillars.find(p => p.name.includes("Trees")); return treePillar ? ytdLogs.filter(l => l.pillar_id === treePillar.id).reduce((s, l) => s + l.calculated_co2e, 0) : 0; })();
    
    const byScope = { scope1: 0, scope2: 0, scope3: 0 };
    ytdLogs.forEach(l => {
      const p = pillars.find(pil => pil.id === l.pillar_id);
      if (!p || p.name.includes("Trees")) return;
      if (p.scope === "Scope 1") byScope.scope1 += l.calculated_co2e;
      else if (p.scope === "Scope 2") byScope.scope2 += l.calculated_co2e;
      else byScope.scope3 += l.calculated_co2e;
    });

    const activeInits = initiatives.map(i => ({ title: i.title, progress: actions.filter(a => a.initiative_id === i.id && a.completed).length + "/" + actions.filter(a => a.initiative_id === i.id).length }));

    let html = `
      <html><head><title>ESG YTD Report - Dayliff</title>
      <style>body { font-family: Arial, sans-serif; padding: 40px; color: #333; max-width: 900px; margin: 0 auto; line-height: 1.6; }
      h1 { color: #065f46; border-bottom: 2px solid #065f46; padding-bottom: 10px; }
      h2 { color: #1e3a8a; margin-top: 30px; border-bottom: 1px solid #ddd; padding-bottom: 5px; }
      table { width: 100%; border-collapse: collapse; margin: 15px 0; }
      th, td { padding: 10px; text-align: left; border-bottom: 1px solid #ddd; }
      th { background-color: #f3f4f6; font-weight: bold; }
      .highlight { background-color: #ecfdf5; font-weight: bold; }
      .footer { margin-top: 40px; font-size: 0.8em; color: #666; text-align: center; border-top: 1px solid #ddd; padding-top: 10px; }
      </style></head><body>
      <h1>ESG & Carbon Performance Report (YTD)</h1>
      <p><strong>Organization:</strong> Davis & Shirtliff (Dayliff) | <strong>Reporting Period:</strong> YTD ${new Date().getFullYear()} | <strong>Boundary:</strong> Operational Control</p>
      
      <h2>1. Organizational Boundary & Scope</h2>
      <p>This report covers all operations under the operational control of Davis & Shirtliff. Emissions are categorized in accordance with the <strong>GHG Protocol Corporate Standard</strong> and reported using the <strong>Location-Based method</strong> for Scope 2.</p>

      <h2>2. GHG Emissions Data (Gross)</h2>
      <table>
        <tr><th>Scope</th><th>Category</th><th>Emissions (tCO₂e)</th></tr>
        <tr><td>Scope 1</td><td>Direct Emissions (Fuel)</td><td>${byScope.scope1.toLocaleString(undefined, {maximumFractionDigits: 1})}</td></tr>
        <tr><td>Scope 2</td><td>Indirect (Purchased Power)</td><td>${byScope.scope2.toLocaleString(undefined, {maximumFractionDigits: 1})}</td></tr>
        <tr><td>Scope 3</td><td>Other Indirect (Water, Paper, Flights)</td><td>${byScope.scope3.toLocaleString(undefined, {maximumFractionDigits: 1})}</td></tr>
        <tr class="highlight"><td colspan="2"><strong>Total Gross Emissions</strong></td><td><strong>${ytdEmissions.toLocaleString(undefined, {maximumFractionDigits: 1})}</strong></td></tr>
      </table>

      <h2>3. Carbon Removals (Sequestration)</h2>
      <table>
        <tr><th>Category</th><th>Removals (tCO₂e)</th></tr>
        <tr><td>Afforestation & Trees</td><td>${ytdSequestration.toLocaleString(undefined, {maximumFractionDigits: 1})}</td></tr>
        <tr class="highlight"><td><strong>Total Removals</strong></td><td><strong>${ytdSequestration.toLocaleString(undefined, {maximumFractionDigits: 1})}</strong></td></tr>
      </table>

      <h2>4. Net Carbon Balance</h2>
      <p><strong>Net Balance = Gross Emissions (${ytdEmissions.toLocaleString()}) - Removals (${ytdSequestration.toLocaleString()}) = ${(ytdEmissions - ytdSequestration).toLocaleString()} tCO₂e</strong></p>

      <h2>5. Targets & Performance</h2>
      <p><strong>Target:</strong> ${target?.target_name} (Reduce ${target?.target_reduction} tCO₂e by ${target?.target_year})</p>
      <p><strong>Progress:</strong> ${percentToGoal}% achieved through sequestration.</p>

      <h2>6. Active Initiatives</h2>
      <ul>
        ${activeInits.map(i => `<li>${i.title} (${i.progress} actions complete)</li>`).join("") || "<li>No active initiatives.</li>"}
      </ul>

      <h2>7. Verification Statement</h2>
      <p>All consumption logs in this report are subject to internal verification. Currently, <strong>${verifiedCount} of ${logs.length} logs (${verificationRate}%)</strong> have been formally verified with supporting evidence by the ESG Manager.</p>

      <div class="footer">Generated on ${new Date().toLocaleDateString()} by EPAS · Davis & Shirtliff</div>
      </body></html>
    `;

    const win = window.open('', '_blank');
    if (win) { win.document.write(html); win.document.close(); setTimeout(() => win.print(), 500); }
  };

  if (loading) return <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-emerald-500" size={32} /></div>;

  // ==========================================
  // TIER 1: GLOBAL DASHBOARD
  // ==========================================
  if (!activePillarId) {
    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-10">
        <div className="relative rounded-3xl overflow-hidden h-64 flex items-center px-10 shadow-2xl">
          <img src="https://images.unsplash.com/photo-1466611653911-95081537e5b7?q=80&w=2000&auto=format&fit=crop" alt="ESG Hero" className="absolute inset-0 w-full h-full object-cover opacity-50" />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-900/80 to-transparent"></div>
          <div className="relative z-10 flex justify-between items-end w-full">
            <div>
              <h1 className="text-4xl font-black text-white tracking-tight flex items-center gap-3"><Leaf className="text-emerald-400" size={40} /> Sustainability Command Center</h1>
              <p className="text-emerald-100 mt-2 max-w-2xl text-lg">Live carbon accounting, evidence-backed sequestration, and net-zero tracking.</p>
            </div>
            <button onClick={generateYtdReport} className="px-5 py-2.5 bg-white/10 hover:bg-white/20 backdrop-blur-md text-white text-sm font-medium rounded-xl flex items-center gap-2 border border-white/20 transition-all"><FileDown size={16}/> Export YTD Report</button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-sm">
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Total Gross Emissions</p>
            <p className="text-3xl font-bold text-white">{totalEmissions.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className="text-sm text-slate-500">tCO₂e</span></p>
          </div>
          <div className="bg-emerald-950/30 border border-emerald-800/50 rounded-2xl p-5 backdrop-blur-sm">
            <p className="text-xs text-emerald-400 uppercase tracking-wider mb-1 flex items-center gap-1"><TreePine size={12}/> Total Sequestration</p>
            <p className="text-3xl font-bold text-emerald-400">{totalSequestration.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className="text-sm text-emerald-600">tCO₂e</span></p>
          </div>
          <div className={`border rounded-2xl p-5 backdrop-blur-sm ${netBalance <= 0 ? "bg-emerald-500/10 border-emerald-500/30" : "bg-red-500/10 border-red-500/30"}`}>
            <p className="text-xs uppercase tracking-wider mb-1 font-semibold opacity-70">Net Carbon Balance</p>
            <p className={`text-3xl font-bold ${netBalance <= 0 ? "text-emerald-400" : "text-red-400"}`}>{netBalance.toLocaleString(undefined, { maximumFractionDigits: 1 })} <span className="text-sm opacity-50">tCO₂e</span></p>
          </div>
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 backdrop-blur-sm relative overflow-hidden">
            <div className="absolute top-0 right-0 p-3 opacity-10"><ShieldCheck size={48}/></div>
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Evidence Verified</p>
            <p className="text-3xl font-bold text-white">{verificationRate}%</p>
            <p className="text-[10px] text-emerald-400 mt-1">{verifiedCount} of {logs.length} logs verified</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-sm font-semibold text-white uppercase tracking-wide flex items-center gap-2"><Activity size={16} className="text-blue-500"/> Footprint Trend (tCO₂e)</h3>
            </div>
            {chartData.length > 0 ? (
              <div className="h-48 w-full flex items-end justify-between gap-2 relative border-b border-l border-slate-700 pb-2 pl-2">
                 {chartData.map((d, i) => {
                   const maxTotal = Math.max(...chartData.map(c => c.total));
                   const height = maxTotal > 0 ? (d.total / maxTotal) * 100 : 0;
                   return (
                     <div key={i} className="flex flex-col items-center gap-2 group relative w-full h-full justify-end">
                       <div className="absolute -top-8 bg-slate-800 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity z-10 whitespace-nowrap">{d.total.toLocaleString()} tCO₂e</div>
                       <div className="w-full bg-emerald-500/20 hover:bg-emerald-500/40 transition-colors rounded-t-md relative flex justify-center" style={{ height: `${height}%` }}>
                          <div className="w-1 bg-emerald-400 h-full rounded-full"></div>
                       </div>
                       <span className="text-[10px] text-slate-400 absolute -bottom-6 whitespace-nowrap">{d.date}</span>
                     </div>
                   );
                 })}
              </div>
            ) : (
              <p className="text-slate-500 text-sm italic">No data logged yet.</p>
            )}
          </div>
          
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center text-center relative overflow-hidden">
             <div className="absolute top-0 right-0 p-4 opacity-5"><Target size={100}/></div>
             <Target size={32} className="text-emerald-500 mb-3" />
             <h3 className="text-sm font-semibold text-white uppercase tracking-wide">{target?.target_name || "Net Zero Target"}</h3>
             <p className="text-xs text-slate-400 mt-1 mb-4">
               {targetReduction > 0 ? `Reduce carbon footprint by ${targetReduction} tCO₂e by ${target?.target_year}` : "No target set yet."}
             </p>
             
             {targetReduction > 0 && (
               <div className="w-full max-w-xs bg-slate-950 h-4 rounded-full overflow-hidden border border-slate-700 relative mb-6">
                  <div className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full" style={{ width: `${percentToGoal}%` }}></div>
                  <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-white shadow-sm">{percentToGoal}% Achieved</span>
               </div>
             )}
             
             <button onClick={() => setIsTargetModalOpen(true)} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"><Settings size={12}/> Set Target</button>
          </div>
        </div>

        <h2 className="text-xl font-bold text-white mt-8 mb-4">Explore Pillars</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {pillars.map(p => (
            <div key={p.id} onClick={() => setActivePillarId(p.id)} className="group relative h-64 rounded-2xl overflow-hidden cursor-pointer border border-slate-800 hover:border-emerald-500/50 transition-all shadow-lg">
              <img src={p.hero_image_url} alt={p.name} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/60 to-transparent"></div>
              <div className="absolute top-3 right-3 z-10 flex flex-col items-end gap-1">
                {overdueCountFor(p.id) > 0 && <span className="text-[10px] font-bold text-red-300 bg-red-950/80 border border-red-500/40 px-2 py-0.5 rounded-full backdrop-blur-md">{overdueCountFor(p.id)} reminder{overdueCountFor(p.id) > 1 ? "s" : ""} overdue</span>}
                {!hasLogThisMonth(p.id) && <span className="text-[10px] font-bold text-amber-300 bg-amber-950/80 border border-amber-500/40 px-2 py-0.5 rounded-full backdrop-blur-md">No log this month</span>}
              </div>
              <div className="absolute inset-0 p-5 flex flex-col justify-end">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 bg-slate-800/80 px-2 py-1 rounded w-fit mb-2 backdrop-blur-md border border-slate-700">{p.scope}</span>
                <h3 className="text-xl font-bold text-white">{p.name}</h3>
                <div className="flex justify-between items-end mt-1">
                  <p className="text-sm text-slate-300">{logs.filter(l => l.pillar_id === p.id).length} logs</p>
                  <p className="text-lg font-bold text-emerald-400">{logs.filter(l => l.pillar_id === p.id).reduce((s, l) => s + l.calculated_co2e, 0).toLocaleString()} <span className="text-xs">tCO₂e</span></p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* TARGET MODAL */}
        {isTargetModalOpen && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6">
              <div className="flex justify-between items-center mb-4"><h2 className="text-lg font-semibold text-white">Set Net Zero Target</h2><button onClick={() => setIsTargetModalOpen(false)} className="text-slate-400 hover:text-white"><X size={20}/></button></div>
              <form onSubmit={handleSaveTarget} className="space-y-4">
                <div><label className="block text-xs text-slate-400 mb-1">Target Name</label><input type="text" required value={targetForm.target_name} onChange={e => setTargetForm({...targetForm, target_name: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="block text-xs text-slate-400 mb-1">Target Reduction (tCO₂e)</label><input type="number" required value={targetForm.target_reduction} onChange={e => setTargetForm({...targetForm, target_reduction: Number(e.target.value)})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" /></div>
                  <div><label className="block text-xs text-slate-400 mb-1">Target Year</label><input type="number" required value={targetForm.target_year} onChange={e => setTargetForm({...targetForm, target_year: Number(e.target.value)})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" /></div>
                </div>
                <div className="flex gap-3 pt-2"><button type="button" onClick={() => setIsTargetModalOpen(false)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button><button type="submit" className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg font-medium">Save Target</button></div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // TIER 3 & 4: PILLAR DETAIL & INITIATIVES
  // ==========================================
  const activePillar = pillars.find(p => p.id === activePillarId);
  const pillarLogs = logs.filter(l => l.pillar_id === activePillarId).sort((a, b) => new Date(b.period_start).getTime() - new Date(a.period_start).getTime());
  const pillarInitiatives = initiatives.filter(i => i.pillar_id === activePillarId);
  const activeInitiative = initiatives.find(i => i.id === activeInitiativeId);
  const initiativeActions = actions.filter(a => a.initiative_id === activeInitiativeId);
  const pillarTasks = esgTasks.filter(t => t.pillar_id === activePillarId);
  const sortedTasks = [...pillarTasks].sort((a, b) => {
    if ((a.status === "Completed") !== (b.status === "Completed")) return a.status === "Completed" ? 1 : -1;
    return (a.due_date || "9999").localeCompare(b.due_date || "9999");
  });
  const loggedThisMonth = activePillarId ? hasLogThisMonth(activePillarId) : false;
  const monthLabel = today ? new Date(today + "T00:00:00").toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "";

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10">
      <div className="relative rounded-3xl overflow-hidden h-48 flex items-end px-8 pb-6 shadow-2xl">
        <img src={activePillar?.hero_image_url} alt={activePillar?.name} className="absolute inset-0 w-full h-full object-cover opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/60 to-transparent"></div>
        <button onClick={() => { setActivePillarId(null); setActiveInitiativeId(null); }} className="absolute top-4 left-4 z-20 flex items-center gap-1 text-sm font-medium text-white bg-black/50 hover:bg-black/80 px-3 py-1.5 rounded-lg backdrop-blur-md transition"><ArrowLeft size={16} /> Back</button>
        <div className="relative z-10">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-200 bg-slate-800/80 px-2 py-1 rounded backdrop-blur-md border border-slate-700 mb-2 inline-block">{activePillar?.scope}</span>
          <h1 className="text-3xl font-black text-white">{activePillar?.name}</h1>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-sm font-semibold text-white uppercase tracking-wide mb-3 flex items-center gap-2"><Target size={16} className="text-blue-500"/> Methodology</h2>
            <div className="bg-slate-950 p-4 rounded-lg border border-slate-800 font-mono text-sm text-emerald-400">{activePillar?.formula_display_string}</div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-sm font-semibold text-white uppercase tracking-wide flex items-center gap-2"><Flame size={16} className="text-amber-500"/> Initiatives Engine</h2>
              <button onClick={() => setIsCustomInitModalOpen(true)} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"><PlusCircle size={14}/> Custom</button>
            </div>
            <div className="space-y-3">
              {pillarInitiatives.map(init => {
                const initActions = actions.filter(a => a.initiative_id === init.id);
                const doneActions = initActions.filter(a => a.completed).length;
                const progress = initActions.length > 0 ? Math.round((doneActions / initActions.length) * 100) : 0;
                return (
                  <div key={init.id} className={`p-4 border rounded-lg transition-colors ${activeInitiativeId === init.id ? "bg-slate-800 border-blue-500" : "bg-slate-950 border-slate-800 hover:border-blue-500/50"}`}>
                    <div className="flex justify-between items-start">
                      <div onClick={() => setActiveInitiativeId(init.id)} className="cursor-pointer">
                        <p className="text-sm font-medium text-white">{init.title}</p>
                        <p className="text-[10px] text-slate-400 mt-1">{init.context}</p>
                      </div>
                      <button onClick={() => deleteInitiative(init.id)} className="text-slate-500 hover:text-red-400 p-1"><Trash2 size={14}/></button>
                    </div>
                    <div className="flex justify-between items-center mt-3 cursor-pointer" onClick={() => setActiveInitiativeId(init.id)}>
                      <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">Target: {init.target_value}%</span>
                      <span className="text-[10px] font-bold text-slate-300">{progress}% Done</span>
                    </div>
                    <div className="w-full bg-slate-900 h-1 mt-1 rounded-full overflow-hidden"><div className="bg-blue-500 h-full" style={{width: `${progress}%`}}></div></div>
                  </div>
                );
              })}

              {(!PROVEN_INITIATIVES[activePillar?.name || ""] || PROVEN_INITIATIVES[activePillar?.name || ""].length > pillarInitiatives.length) && (
                <div className="mt-6 pt-4 border-t border-slate-800">
                  <p className="text-xs text-slate-400 mb-3 uppercase tracking-wider font-semibold">Proven Initiatives</p>
                  {PROVEN_INITIATIVES[activePillar?.name || ""]?.filter(tmpl => !pillarInitiatives.find(pi => pi.title === tmpl.title)).map((tmpl, idx) => (
                    <div key={idx} className="p-3 bg-slate-900 border border-slate-800 rounded-lg mb-2 flex flex-col gap-2 group">
                      <div>
                        <p className="text-sm font-medium text-white">{tmpl.title}</p>
                        <p className="text-[10px] text-slate-500">{tmpl.desc}</p>
                      </div>
                      <button onClick={() => startInitiative(activePillarId, tmpl)} className="text-xs text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 px-3 py-1.5 rounded-lg flex items-center justify-center gap-1 transition-colors"><Plus size={12}/> Start Initiative</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-6">
          
          {/* ACTIVE INITIATIVE WORKSPACE */}
          {activeInitiative ? (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 relative overflow-hidden">
               <div className="absolute top-0 right-0 p-4 opacity-5"><ClipboardCheck size={120}/></div>
               <button onClick={() => setActiveInitiativeId(null)} className="text-xs text-slate-400 hover:text-white flex items-center gap-1 mb-4"><ArrowLeft size={14}/> Back to {activePillar?.name}</button>
               <div className="flex justify-between items-start mb-2">
                 <div>
                    <h2 className="text-xl font-bold text-white">{activeInitiative.title}</h2>
                    <p className="text-sm text-slate-400">{activeInitiative.description}</p>
                 </div>
                 {activeInitiative.status === "Verified" && (
                    <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1"><ShieldCheck size={14}/> Verified by Manager</span>
                 )}
               </div>
               
               <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                 <div className="p-4 bg-blue-950/20 border border-blue-900/50 rounded-lg">
                   <p className="text-xs text-blue-400 font-bold uppercase tracking-wide mb-1">Context & Alignment</p>
                   <p className="text-sm text-blue-200">{activeInitiative.context}</p>
                 </div>
                 <div className="p-4 bg-emerald-950/20 border border-emerald-900/50 rounded-lg">
                   <p className="text-xs text-emerald-400 font-bold uppercase tracking-wide mb-1">Data to Collect</p>
                   <p className="text-sm text-emerald-200">{activeInitiative.data_to_collect || "No specific data requirements."}</p>
                 </div>
               </div>

               <h3 className="text-sm font-semibold text-white uppercase tracking-wide mb-3 flex items-center gap-2"><ListChecks size={16}/> Action Steps</h3>
               <div className="space-y-3 mb-6">
                 {initiativeActions.length === 0 && <p className="text-sm text-slate-500 italic">No actions generated.</p>}
                 {initiativeActions.map(action => {
                   const proofs = actionEvidence.filter(p => p.action_id === action.id);
                   const locked = activeInitiative.status === "Verified";
                   return (
                     <div key={action.id} className="space-y-1.5">
                       <div onClick={() => !locked && toggleAction(action.id, action.completed)} className={`p-3 rounded-lg border flex items-center gap-3 transition-colors ${action.completed ? "bg-slate-950 border-slate-800 opacity-50" : "bg-slate-800 border-slate-700"} ${!locked ? "cursor-pointer hover:border-blue-500" : "cursor-default"}`}>
                         <div className={`w-5 h-5 rounded border flex items-center justify-center ${action.completed ? "bg-emerald-500 border-emerald-500" : "border-slate-500"}`}>
                            {action.completed && <CheckCircle2 size={14} className="text-white"/>}
                         </div>
                         <span className={`text-sm ${action.completed ? "line-through text-slate-400" : "text-white"}`}>{action.title}</span>
                       </div>
                       <div className="ml-8 flex flex-wrap items-center gap-2">
                         {proofs.map((p, i) => (
                           <span key={p.id} className="inline-flex items-center gap-1.5 rounded bg-slate-950 border border-slate-800 px-2 py-1 text-[11px]">
                             <a href={p.file_url} target="_blank" rel="noreferrer" className="text-blue-400 hover:underline flex items-center gap-1"><LinkIcon size={10}/> Proof {i + 1}</a>
                             {(!locked || canOverride) && (
                               <button onClick={() => handleDeleteProof(p.id)} title="Remove proof" className="text-red-400 hover:text-red-300"><Trash2 size={11}/></button>
                             )}
                           </span>
                         ))}
                         {proofs.length === 0 && <span className="text-[11px] text-slate-500 italic">No proof yet</span>}
                         {!locked && (
                           <button onClick={() => { setProofActionId(action.id); setProofUrl(""); }} className="text-[11px] text-blue-400 hover:text-blue-300 flex items-center gap-1"><Plus size={11}/> Add proof</button>
                         )}
                       </div>
                     </div>
                   );
                 })}
               </div>

               <div className="p-4 bg-emerald-950/20 border border-emerald-900/50 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative">
                 <div className="flex-1">
                   <p className="text-xs text-emerald-400 font-bold uppercase tracking-wide">Evidence Proof</p>
                   {activeInitiative.evidence_url ? (
                     <div className="flex items-center gap-2 mt-1">
                       <a href={activeInitiative.evidence_url} target="_blank" rel="noreferrer" className="text-xs text-blue-400 hover:underline truncate max-w-xs flex items-center gap-1"><LinkIcon size={12}/> {activeInitiative.evidence_url}</a>
                       {activeInitiative.status !== "Verified" && isManager && (
                         <button onClick={async () => { await supabase.from("initiatives").update({ evidence_url: null }).eq("id", activeInitiative.id); fetchData(); }} className="text-red-400 hover:text-red-300 p-1"><Trash2 size={12}/></button>
                       )}
                     </div>
                   ) : (
                     <p className="text-xs text-emerald-200/60 mt-1">Attach vendor quotes or photos here.</p>
                   )}
                 </div>
                 
                 <div className="flex gap-2">
                   {activeInitiative.status !== "Verified" && (
                     <button onClick={() => setInitEvidenceId(activeInitiative.id)} className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium rounded-lg flex items-center gap-2"><Upload size={14}/> {activeInitiative.evidence_url ? "Update Proof" : "Upload Proof"}</button>
                   )}
                   
                   {activeInitiative.evidence_url && activeInitiative.status !== "Verified" && isManager && (
                     <button onClick={() => handleApproveInitiative(activeInitiative.id)} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium rounded-lg flex items-center gap-2 shadow-lg"><ShieldCheck size={14}/> Manager Sign-off</button>
                   )}

                   {activeInitiative.status === "Verified" && canOverride && (
                     <button onClick={() => handleUnverifyInitiative(activeInitiative.id)} className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white text-sm font-medium rounded-lg">Unverify</button>
                   )}
                 </div>
               </div>
            </div>
          ) : (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-sm font-semibold text-white uppercase tracking-wide">Consumption Logs</h2>
                <button onClick={() => openLogModal()} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium rounded-lg flex items-center gap-2 shadow-lg"><Plus size={16} /> Log Data</button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-950 text-slate-400 text-xs uppercase tracking-wide">
                    <tr><th className="px-4 py-3 rounded-tl-lg">Period</th><th className="px-4 py-3">Raw Qty</th><th className="px-4 py-3">Emissions</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right rounded-tr-lg">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {pillarLogs.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500 italic">No logs recorded yet.</td></tr>}
                    {pillarLogs.map(log => {
                      const logFiles = logEvidence.filter(e => e.log_id === log.id);
                      return (
                        <tr key={log.id} className="hover:bg-slate-950/50">
                          <td className="px-4 py-3 text-slate-300">{new Date(log.period_start).toLocaleDateString()}</td>
                          <td className="px-4 py-3 text-white font-medium">{log.raw_quantity.toLocaleString()} <span className="text-xs text-slate-500">{activePillar?.default_unit}</span></td>
                          <td className="px-4 py-3 text-emerald-400 font-bold">{log.calculated_co2e.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                          <td className="px-4 py-3">{log.verification_status === "Verified" ? <span className="text-[11px] font-medium text-emerald-400 flex items-center gap-1"><CheckCircle2 size={12}/> Verified</span> : <span className="text-[11px] font-medium text-amber-400 flex items-center gap-1"><AlertTriangle size={12}/> Pending</span>}</td>
                          <td className="px-4 py-3 text-right">
                            {log.verification_status !== "Verified" ? (
                              <div className="flex items-center justify-end gap-2">
                                <button onClick={() => openLogModal(log)} className="text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1"><Pencil size={12}/> Edit</button>
                                <button onClick={() => handleDeleteLog(log.id)} className="text-xs font-semibold text-red-400 hover:text-red-300 flex items-center gap-1"><Trash2 size={12}/> Del</button>
                                <button onClick={() => setEvidenceLogId(log.id)} className="text-xs font-semibold text-blue-400 hover:text-blue-300 flex items-center gap-1"><Upload size={12}/> Verify</button>
                              </div>
                            ) : (
                              <div className="flex items-center justify-end gap-3">
                                {logFiles.length === 0 && <span className="text-xs text-slate-500 italic">No link saved</span>}
                                {logFiles.map((f, i) => (
                                  <a key={f.id} href={f.file_url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-blue-400 hover:underline flex items-center gap-1">
                                    <ExternalLink size={12}/> Evidence{i > 0 ? ` ${i + 1}` : ""}
                                  </a>
                                ))}
                                {canOverride ? (
                                  <button onClick={() => handleUnverifyLog(log.id)} className="text-xs font-semibold text-amber-400 hover:text-amber-300">Unverify</button>
                                ) : (
                                  <span className="text-[10px] text-slate-600 italic">Locked</span>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ESG REMINDERS & TRACKING */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-sm font-semibold text-white uppercase tracking-wide flex items-center gap-2"><Settings size={16}/> ESG Reminders & Tracking</h2>
              <button onClick={() => { setReminderForm({ title: "", description: "", due_date: "", recurrence: "none" }); setIsReminderModalOpen(true); }} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"><PlusCircle size={14}/> Add reminder</button>
            </div>

            {/* Data logging status for this pillar */}
            <div className={`mb-4 p-3 rounded-lg border flex items-center justify-between gap-3 ${loggedThisMonth ? "bg-emerald-950/20 border-emerald-900/50" : "bg-amber-950/20 border-amber-900/50"}`}>
              <div className="flex items-center gap-2 text-xs">
                {loggedThisMonth ? <CheckCircle2 size={14} className="text-emerald-400"/> : <AlertTriangle size={14} className="text-amber-400"/>}
                <span className={loggedThisMonth ? "text-emerald-200" : "text-amber-200"}>
                  {loggedThisMonth
                    ? `${activePillar?.name} is logged for ${monthLabel}.`
                    : `No ${activePillar?.name} log yet for ${monthLabel}.`}
                </span>
              </div>
              {!loggedThisMonth && (
                <button onClick={() => openLogModal()} className="text-xs font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1 shrink-0"><Plus size={12}/> Log data</button>
              )}
            </div>

            <div className="space-y-2">
              {sortedTasks.length === 0 && <p className="text-xs text-slate-500 italic">No reminders for this pillar yet. Add one, for example &quot;Log monthly electricity bill&quot; set to repeat monthly.</p>}
              {sortedTasks.map(task => {
                const done = task.status === "Completed";
                const due = task.due_date ? task.due_date.slice(0, 10) : null;
                const d = due && today ? daysUntil(due, today) : null;
                const rec = task.recurrence && task.recurrence !== "none" ? task.recurrence : null;
                let badge: { text: string; cls: string } | null = null;
                if (!done && due && d !== null) {
                  if (d < 0) badge = { text: `Overdue ${-d}d`, cls: "bg-red-500/15 text-red-300" };
                  else if (d <= 7) badge = { text: d === 0 ? "Due today" : `Due in ${d}d`, cls: "bg-amber-500/15 text-amber-300" };
                  else badge = { text: new Date(due + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" }), cls: "bg-slate-800 text-slate-400" };
                }
                return (
                  <div key={task.id} onClick={() => toggleEsgTask(task)} className={`p-3 rounded-lg border flex items-center gap-3 cursor-pointer ${done ? "bg-slate-950 border-slate-800 opacity-50" : "bg-slate-800 border-slate-700 hover:border-blue-500"}`}>
                    <div className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${done ? "bg-emerald-500 border-emerald-500" : "border-slate-500"}`}>
                      {done && <CheckCircle2 size={14} className="text-white"/>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`text-sm ${done ? "line-through text-slate-400" : "text-white"}`}>{task.title}</p>
                      {task.description && <p className="text-[10px] text-slate-500 mt-0.5">{task.description}</p>}
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {rec && <span className="text-[10px] text-slate-400 flex items-center gap-1"><Repeat size={10}/> Repeats {rec}</span>}
                        {task.last_completed_at && <span className="text-[10px] text-slate-500">Last done {new Date(task.last_completed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>}
                      </div>
                    </div>
                    {badge && <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${badge.cls}`}>{badge.text}</span>}
                    <button onClick={(e) => { e.stopPropagation(); handleDeleteReminder(task.id); }} className="text-slate-500 hover:text-red-400 p-1 shrink-0" title="Delete reminder"><Trash2 size={13}/></button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* REMINDER MODAL */}
      {isReminderModalOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white">Add reminder · {activePillar?.name}</h2>
              <button onClick={() => setIsReminderModalOpen(false)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <form onSubmit={handleSaveReminder} className="space-y-4">
              <div><label className="block text-xs text-slate-400 mb-1">Reminder *</label><input type="text" required value={reminderForm.title} onChange={e => setReminderForm({...reminderForm, title: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="e.g., Log monthly KPLC electricity bill" /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Details</label><input type="text" value={reminderForm.description} onChange={e => setReminderForm({...reminderForm, description: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="Optional note" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs text-slate-400 mb-1">Next due date</label><input type="date" value={reminderForm.due_date} onChange={e => setReminderForm({...reminderForm, due_date: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" /></div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Repeats</label>
                  <select value={reminderForm.recurrence} onChange={e => setReminderForm({...reminderForm, recurrence: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white">
                    <option value="none">Does not repeat</option>
                    <option value="monthly">Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-3 pt-2"><button type="button" onClick={() => setIsReminderModalOpen(false)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button><button type="submit" disabled={savingReminder} className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg font-medium flex justify-center items-center gap-2">{savingReminder ? <Loader2 className="animate-spin" size={18}/> : "Save Reminder"}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* LOG MODAL */}
      {isLogModalOpen && activePillar && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white">{editingLogId ? "Edit Log" : "Log"} {activePillar.name}</h2>
              <button onClick={() => setIsLogModalOpen(false)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <form onSubmit={handleSaveLog} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs text-slate-400 mb-1">Start</label><input type="date" required value={logForm.period_start} onChange={e => setLogForm({...logForm, period_start: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" /></div>
                <div><label className="block text-xs text-slate-400 mb-1">End</label><input type="date" value={logForm.period_end} onChange={e => setLogForm({...logForm, period_end: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" /></div>
              </div>
              <div><label className="block text-xs text-slate-400 mb-1">Raw Quantity ({activePillar.default_unit})</label><input type="number" step="0.01" required value={logForm.raw_quantity} onChange={e => setLogForm({...logForm, raw_quantity: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white font-mono text-lg" placeholder="0.00" /></div>
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg flex justify-between items-center"><span className="text-xs text-slate-400">Calculated:</span><span className="text-sm font-bold text-emerald-400">{logForm.raw_quantity ? (parseFloat(logForm.raw_quantity) * activePillar.emission_factor).toLocaleString(undefined, {maximumFractionDigits: 2}) : "0.00"} tCO₂e</span></div>
              <div className="flex gap-3 pt-2"><button type="button" onClick={() => setIsLogModalOpen(false)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button><button type="submit" disabled={savingLog} className="flex-1 py-2.5 bg-emerald-600 text-white rounded-lg font-medium flex justify-center items-center gap-2">{savingLog ? <Loader2 className="animate-spin" size={18}/> : "Save Log"}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* LOG EVIDENCE MODAL */}
      {evidenceLogId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white">Upload Log Evidence</h2>
              <button onClick={() => setEvidenceLogId(null)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <form onSubmit={handleUploadEvidence} className="space-y-4">
              <div><label className="block text-xs text-slate-400 mb-1">Evidence Link (Utility Bill, Receipt URL)</label><input type="url" required value={evidenceUrl} onChange={e => setEvidenceUrl(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="https://..." /></div>
              <div className="flex gap-3 pt-2"><button type="button" onClick={() => setEvidenceLogId(null)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button><button type="submit" disabled={uploadingEvidence} className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg font-medium flex justify-center items-center gap-2">{uploadingEvidence ? <Loader2 className="animate-spin" size={18}/> : "Verify & Lock Log"}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* INITIATIVE EVIDENCE MODAL */}
      {initEvidenceId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white">Upload Initiative Proof</h2>
              <button onClick={() => setInitEvidenceId(null)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <form onSubmit={handleUploadInitEvidence} className="space-y-4">
              <div><label className="block text-xs text-slate-400 mb-1">Evidence Link (Photo, Document URL)</label><input type="url" required value={initEvidenceUrl} onChange={e => setInitEvidenceUrl(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="https://..." /></div>
              <div className="flex gap-3 pt-2"><button type="button" onClick={() => setInitEvidenceId(null)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button><button type="submit" disabled={savingInitEvidence} className="flex-1 py-2.5 bg-emerald-600 text-white rounded-lg font-medium flex justify-center items-center gap-2">{savingInitEvidence ? <Loader2 className="animate-spin" size={18}/> : "Save Proof"}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* ACTION STEP PROOF MODAL */}
      {proofActionId && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white">Add proof to this step</h2>
              <button onClick={() => setProofActionId(null)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <form onSubmit={handleAddProof} className="space-y-4">
              <div><label className="block text-xs text-slate-400 mb-1">Proof Link (Photo, Invoice, Document URL)</label><input type="url" required value={proofUrl} onChange={e => setProofUrl(e.target.value)} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="https://..." /></div>
              <div className="flex gap-3 pt-2"><button type="button" onClick={() => setProofActionId(null)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button><button type="submit" disabled={savingProof} className="flex-1 py-2.5 bg-emerald-600 text-white rounded-lg font-medium flex justify-center items-center gap-2">{savingProof ? <Loader2 className="animate-spin" size={18}/> : "Save Proof"}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* CUSTOM INITIATIVE MODAL */}
      {isCustomInitModalOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white">Create Custom Initiative</h2>
              <button onClick={() => setIsCustomInitModalOpen(false)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <form onSubmit={handleSaveCustomInitiative} className="space-y-4">
              <div><label className="block text-xs text-slate-400 mb-1">Initiative Title *</label><input type="text" required value={customInitForm.title} onChange={e => setCustomInitForm({...customInitForm, title: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="e.g., Switch to Green Hydrogen Backup" /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Description</label><input type="text" value={customInitForm.description} onChange={e => setCustomInitForm({...customInitForm, description: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="Short summary of the initiative" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-xs text-slate-400 mb-1">Target Reduction (%)</label><input type="number" required value={customInitForm.target_value} onChange={e => setCustomInitForm({...customInitForm, target_value: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="e.g., 15" /></div>
                <div><label className="block text-xs text-slate-400 mb-1">Context & Alignment</label><input type="text" value={customInitForm.context} onChange={e => setCustomInitForm({...customInitForm, context: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="e.g., Aligns with National Climate Action Plan" /></div>
              </div>
              <div><label className="block text-xs text-slate-400 mb-1">Data to Collect (What evidence proves this?)</label><input type="text" value={customInitForm.data_to_collect} onChange={e => setCustomInitForm({...customInitForm, data_to_collect: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white" placeholder="e.g., Hydrogen purchase receipts, Maintenance logs" /></div>
              <div><label className="block text-xs text-slate-400 mb-1">Action Steps (One per line)</label><textarea rows={5} required value={customInitForm.actions} onChange={e => setCustomInitForm({...customInitForm, actions: e.target.value})} className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white font-mono text-sm" placeholder="Step 1&#10;Step 2&#10;Step 3" /></div>
              
              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setIsCustomInitModalOpen(false)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button>
                <button type="submit" className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium">Save Initiative</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}