"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/app/utils/supabase";
import { Printer, Loader2, CalendarDays, CheckCircle2, AlertTriangle, Download, MessageSquare, Clock, ArrowRight } from "lucide-react";
import { downloadCsv, tasksToCsv } from "@/app/utils/excel";

type Task = {
  id: string;
  title: string;
  status: string;
  weight: number | null;
  due_date: string | null;
  assigned_to: string | null;
  task_type: string | null;
  description?: string | null;
  period?: string | null;
  project_id?: string | null;
  phase?: string | null;
  notes?: string | null;
  doc_link?: string | null;
  budgeted_cost?: number | null;
  actual_cost?: number | null;
  variance?: number | null;
  recurring?: string | null;
  zoho_link?: string | null;
};

type Profile = {
  id: string;
  full_name: string | null;
  role: string | null;
};

type Comment = {
  id: string;
  task_id: string;
  content: string;
  created_at: string;
};

type Meeting = {
  id: string;
  title: string;
  date: string;
  minutes_summary: string;
};

export default function MondayReportPage() {
  const supabase = createClient();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [comments, setComments] = useState<Comment[]>([]);
  const [lastMeeting, setLastMeeting] = useState<Meeting | null>(null);
  const [weekRange, setWeekRange] = useState({ start: "", end: "", startIso: "", endIso: "", nextStartIso: "", nextEndIso: "" });

  useEffect(() => {
    // 1. Calculate Dates (This Week and Next Week)
    const now = new Date();
    const day = now.getDay();
    const diffToMonday = now.getDate() - day + (day === 0 ? -6 : 1);
    
    const startObj = new Date(now);
    startObj.setDate(diffToMonday);
    startObj.setHours(0, 0, 0, 0);
    
    const endObj = new Date(startObj);
    endObj.setDate(startObj.getDate() + 6);
    endObj.setHours(23, 59, 59, 999);

    const nextStartObj = new Date(startObj);
    nextStartObj.setDate(startObj.getDate() + 7);
    
    const nextEndObj = new Date(endObj);
    nextEndObj.setDate(endObj.getDate() + 7);

    setWeekRange({
      start: startObj.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      end: endObj.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
      startIso: startObj.toISOString(),
      endIso: endObj.toISOString(),
      nextStartIso: nextStartObj.toISOString(),
      nextEndIso: nextEndObj.toISOString()
    });

    // 2. Fetch Data
    async function fetchData() {
      setLoading(true);
      
      // Fetch ALL incomplete tasks (we filter them by date later) + tasks due next week
      const { data: taskData } = await supabase
        .from("tasks")
        .select("*")
        .neq("task_type", "kpi")
        .neq("status", "Verified")
        .lte("due_date", nextEndObj.toISOString())
        .order("due_date", { ascending: true });

      const { data: profData } = await supabase.from("profiles").select("id, full_name, role").order("full_name");
      
      // Fetch task comments for updates
      const { data: commentData } = await supabase.from("task_comments").select("id, task_id, content, created_at").order("created_at", { ascending: false });

      // Fetch the most recent Monday ESG meeting
      const { data: meetingData } = await supabase
        .from("meetings")
        .select("*")
        .ilike("title", "%ESG%")
        .lte("date", endObj.toISOString())
        .order("date", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (taskData) setTasks(taskData);
      if (profData) setProfiles(profData);
      if (commentData) setComments(commentData);
      if (meetingData) setLastMeeting(meetingData);

      setLoading(false);
    }
    fetchData();
  }, [supabase]);

  // --- PROCESSING DATA INTO SECTIONS ---
  const processedData = useMemo(() => {
    if (!weekRange.startIso) return { overdue: [], thisWeek: [], nextWeek: [], blocked: 0 };

    const overdue: Task[] = [];
    const thisWeek: Task[] = [];
    const nextWeek: Task[] = [];

    tasks.forEach(t => {
      if (!t.due_date) return; // Skip tasks without dates
      
      const dueDate = new Date(t.due_date).getTime();
      const start = new Date(weekRange.startIso).getTime();
      const end = new Date(weekRange.endIso).getTime();
      const nextStart = new Date(weekRange.nextStartIso).getTime();

      if (dueDate < start) {
        overdue.push(t);
      } else if (dueDate >= start && dueDate <= end) {
        thisWeek.push(t);
      } else if (dueDate > end && dueDate <= new Date(weekRange.nextEndIso).getTime()) {
        nextWeek.push(t);
      }
    });

    return {
      overdue,
      thisWeek,
      nextWeek,
      blocked: tasks.filter(t => t.status === "Blocked").length
    };
  }, [tasks, weekRange]);

  // Grouping logic for rendering
  const groupByAssignee = (taskList: Task[]) => {
    const groups: Record<string, { profile: Profile | null; tasks: Task[] }> = {};
    profiles.forEach(p => groups[p.id] = { profile: p, tasks: [] });
    groups["unassigned"] = { profile: null, tasks: [] };

    taskList.forEach(t => {
      const key = t.assigned_to || "unassigned";
      if (groups[key]) groups[key].tasks.push(t);
      else groups["unassigned"].tasks.push(t);
    });

    return Object.values(groups).filter(g => g.tasks.length > 0);
  };

  // Helpers
  const getLatestComment = (taskId: string) => {
    const taskComments = comments.filter(c => c.task_id === taskId);
    if (taskComments.length === 0) return null;
    return taskComments[0].content; // Ordered by created_at desc
  };

  const calculateDaysOverdue = (dueDateStr: string) => {
    const due = new Date(dueDateStr).getTime();
    const now = new Date().getTime();
    const diff = now - due;
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return "Due Today";
    return `${days} day${days > 1 ? 's' : ''} overdue`;
  };

  function handleExport() {
    const allTasks = [...processedData.overdue, ...processedData.thisWeek, ...processedData.nextWeek];
    const csv = tasksToCsv(allTasks.map((t) => ({
      title: t.title, description: t.description ?? null, status: t.status ?? null, period: t.period ?? null, weight: t.weight ?? null, due_date: t.due_date ?? null, assigned_to: profiles.find(p => p.id === t.assigned_to)?.full_name ?? "Unassigned", project_id: t.project_id ?? null, task_type: t.task_type ?? null, phase: t.phase ?? null, notes: t.notes ?? null, doc_link: t.doc_link ?? null, budgeted_cost: t.budgeted_cost ?? null, actual_cost: t.actual_cost ?? null, variance: t.variance ?? null, recurring: !!t.recurring, zoho_link: t.zoho_link ?? null,
    })));
    downloadCsv(`monday-report-${weekRange.start.replace(/\s/g, '-')}.csv`, csv);
  }

  if (loading) return <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-blue-500" /></div>;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-10">
      {/* Header (Non-printable) */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <CalendarDays className="text-blue-500" /> Monday Team Report
          </h1>
          <p className="text-slate-400 mt-1">
            Strategic briefing for the week of <strong className="text-white">{weekRange.start}</strong> to <strong className="text-white">{weekRange.end}</strong>.
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={handleExport} className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium rounded-xl flex items-center gap-2 shadow-lg">
            <Download size={18} /> Export CSV
          </button>
          <button onClick={() => window.print()} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium rounded-xl flex items-center gap-2 shadow-lg shadow-blue-900/30">
            <Printer size={18} /> Print / PDF
          </button>
        </div>
      </div>

      {/* Printable Area */}
      <div className="bg-white text-slate-900 p-8 rounded-2xl shadow-xl print:shadow-none print:p-0 print:bg-transparent">
        
        {/* Report Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-6 flex justify-between items-end">
          <div>
            <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">ESG & Partnerships Weekly Briefing</h2>
            <p className="text-sm font-medium text-slate-600 mt-1">Davis & Shirtliff (Dayliff) · Know H2O Through Experience</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Week Of</p>
            <p className="text-lg font-bold text-slate-900">{weekRange.start}</p>
          </div>
        </div>

        {/* Executive Summary */}
        <div className="mb-8 p-5 bg-slate-100 rounded-lg border border-slate-200 print:bg-slate-50">
          <h3 className="font-bold text-slate-800 mb-2 text-lg">Executive Summary</h3>
          <p className="text-sm text-slate-700 leading-relaxed">
            The team is currently managing <strong>{processedData.thisWeek.length} tasks due this week</strong>. 
            There are <strong className={processedData.overdue.length > 0 ? "text-red-600" : ""}>{processedData.overdue.length} tasks overdue</strong> from previous weeks, 
            and <strong>{processedData.blocked} blocked tasks</strong> requiring management intervention.
            Looking ahead, <strong>{processedData.nextWeek.length} tasks</strong> are scheduled for next week.
          </p>
        </div>

        {/* Previous Meeting Minutes */}
        {lastMeeting && (
          <div className="mb-8 border-l-4 border-blue-600 pl-4">
            <h3 className="font-bold text-slate-800 mb-2 flex items-center gap-2">
              <MessageSquare size={16} className="text-blue-600" /> Minutes from Previous Meeting: {lastMeeting.title} ({new Date(lastMeeting.date).toLocaleDateString()})
            </h3>
            <p className="text-sm text-slate-600 whitespace-pre-wrap italic">
              "{lastMeeting.minutes_summary}"
            </p>
          </div>
        )}

        {/* --- OVERDUE TASKS --- */}
        {processedData.overdue.length > 0 && (
          <div className="mb-8">
            <h3 className="font-bold text-red-600 uppercase tracking-wide border-b border-red-200 pb-1 mb-4 flex items-center gap-2">
              <AlertTriangle size={18} /> Critical: Overdue from Previous Weeks
            </h3>
            <div className="space-y-6">
              {groupByAssignee(processedData.overdue).map(group => (
                <div key={group.profile?.id || "unassigned"} className="break-inside-avoid">
                  <h4 className="font-bold text-slate-800 text-sm mb-2">{group.profile?.full_name || "Unassigned"}</h4>
                  <div className="space-y-2">
                    {group.tasks.map(t => {
                      const latestComment = getLatestComment(t.id);
                      return (
                        <div key={t.id} className="p-3 bg-red-50 border border-red-200 rounded text-sm">
                          <div className="flex justify-between items-start">
                            <span className="font-semibold text-slate-900">{t.title}</span>
                            <span className="text-xs font-bold text-red-600 bg-red-100 px-2 py-0.5 rounded">{calculateDaysOverdue(t.due_date!)}</span>
                          </div>
                          {latestComment && (
                            <p className="mt-2 text-xs text-slate-700 bg-white/50 p-2 rounded border border-red-100">
                              <strong>Latest Update:</strong> {latestComment}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* --- THIS WEEK'S TASKS --- */}
        <div className="mb-8">
          <h3 className="font-bold text-amber-600 uppercase tracking-wide border-b border-amber-200 pb-1 mb-4 flex items-center gap-2">
            <Clock size={18} /> In Progress: Due This Week
          </h3>
          {processedData.thisWeek.length === 0 ? (
             <p className="text-sm text-slate-500 italic mb-4">No tasks are due this week.</p>
          ) : (
            <div className="space-y-6">
              {groupByAssignee(processedData.thisWeek).map(group => (
                <div key={group.profile?.id || "unassigned"} className="break-inside-avoid">
                  <h4 className="font-bold text-slate-800 text-sm mb-2">{group.profile?.full_name || "Unassigned"}</h4>
                  <div className="space-y-2">
                    {group.tasks.map(t => {
                      const latestComment = getLatestComment(t.id);
                      return (
                        <div key={t.id} className="p-3 bg-slate-50 border border-slate-200 rounded text-sm">
                          <div className="flex justify-between items-start">
                            <span className="font-semibold text-slate-900">{t.title}</span>
                            <span className="text-xs font-bold text-slate-500 bg-slate-200 px-2 py-0.5 rounded">
                              {new Date(t.due_date!).toLocaleDateString("en-GB", { weekday: 'short', day: 'numeric', month: 'short' })}
                            </span>
                          </div>
                          <div className="flex gap-2 mt-1">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded">{t.task_type || "Plan"}</span>
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-200 px-1.5 py-0.5 rounded">{t.status}</span>
                          </div>
                          {latestComment && (
                            <p className="mt-2 text-xs text-slate-600 border-l-2 border-slate-300 pl-2">
                              <strong>Update:</strong> {latestComment}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* --- NEXT WEEK'S TASKS --- */}
        <div className="mb-8">
          <h3 className="font-bold text-emerald-600 uppercase tracking-wide border-b border-emerald-200 pb-1 mb-4 flex items-center gap-2">
            <ArrowRight size={18} /> Expected Next Week
          </h3>
          {processedData.nextWeek.length === 0 ? (
             <p className="text-sm text-slate-500 italic mb-4">No tasks scheduled for next week yet.</p>
          ) : (
            <div className="space-y-6">
              {groupByAssignee(processedData.nextWeek).map(group => (
                <div key={group.profile?.id || "unassigned"} className="break-inside-avoid">
                  <h4 className="font-bold text-slate-800 text-sm mb-2">{group.profile?.full_name || "Unassigned"}</h4>
                  <div className="space-y-2">
                    {group.tasks.map(t => (
                      <div key={t.id} className="p-3 bg-emerald-50/50 border border-emerald-100 rounded text-sm flex justify-between items-start">
                        <span className="font-semibold text-slate-900">{t.title}</span>
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded whitespace-nowrap ml-4">
                          {new Date(t.due_date!).toLocaleDateString("en-GB", { weekday: 'short', day: 'numeric', month: 'short' })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 pt-4 border-t border-slate-300 text-center text-xs text-slate-500">
          Generated on {new Date().toLocaleDateString("en-GB", { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} by EPAS · Davis & Shirtliff
        </div>
      </div>
    </div>
  );
}