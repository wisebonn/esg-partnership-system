"use client";

import { useEffect, useState, Suspense } from "react";
import { createClient } from "@/app/utils/supabase";
import { 
  ChevronLeft, Loader2, Calendar, CheckCircle2, DollarSign, Briefcase, 
  TrendingUp, Edit, Trash2, X, Save, FileText, Printer, Plus, AlertTriangle, Link as LinkIcon, ExternalLink, Users, Clock
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";

type Project = {
  id: string; name: string; project_type: string; status: string; start_date: string; target_end_date: string;
  interventions: string[]; tie_to_plan: boolean; period: string | null; partner?: { name: string } | null;
  bc_job_link: string | null; bc_job_number: string | null;
};
type Site = { id: string; name: string; location: string; approved_quote: number; actual_spend: number; c_cost: number; partner_revenue: number; };
type Task = { id: string; title: string; status: string; phase?: string | null; weight: number; period: string | null; assigned_to?: string | null; };
type Evidence = { id: string; task_id: string; evidence_link: string | null; file_url: string | null; };
type Profile = { id: string; full_name: string | null };
type Meeting = { id: string; title: string; date: string | null; category: string | null; };

const formCls = "w-full bg-slate-950 border border-slate-800 rounded-lg py-2 px-3 text-sm text-white focus:outline-none focus:border-blue-500";
const labelCls = "text-xs text-slate-400 mb-1 block";

// --- DYNAMIC LIFECYCLE DEFINITIONS ---
const LIFECYCLE_MAP: Record<string, { stages: string[], defaultTasks: Record<string, string[]> }> = {
  "CSR Project": {
    stages: ["Assessment", "Procurement", "Installation", "Commissioning", "Reconciliation"],
    defaultTasks: {
      "Assessment": ["Project Kick-off & Partner Meeting", "Conduct Needs Assessment"],
      "Procurement": ["Procure Materials", "Select Contractor"],
      "Installation": ["Mobilize Team", "Execute Installation"],
      "Commissioning": ["System Testing", "Handover to Community"],
      "Reconciliation": ["Final Project Report", "Financial Reconciliation"]
    }
  },
  "Grant Project (RBF/OBA)": {
    stages: ["Contracting & Baseline", "Pre-Financed Execution", "Output Delivery & QA", "Independent Verification (IVA)", "Claim & Disbursement"],
    defaultTasks: {
      "Contracting & Baseline": ["Sign Grant Agreement & Define DLIs", "Baseline Beneficiary Audit", "Register Sites on Donor Portal"],
      "Pre-Financed Execution": ["Secure Bridge Financing", "Procure Equipment", "Mobilize Field Teams"],
      "Output Delivery & QA": ["Complete Physical Installation", "Collect KYC & GPS Data", "Internal QA Inspection"],
      "Independent Verification (IVA)": ["Submit Verification Dossier", "Facilitate IVA Field Audit", "Resolve IVA Queries"],
      "Claim & Disbursement": ["Receive IVA Certificate", "Submit Subsidy Payment Claim", "Reconcile Disbursement"]
    }
  },
  "Grant Project (MBG/Matching)": {
    stages: ["Grant Inception & Co-Funding", "Compliant Procurement", "Implementation & Milestones", "Monitoring & Evaluation (M&E)", "Donor Audit & Closeout"],
    defaultTasks: {
      "Grant Inception & Co-Funding": ["Sign Grant Agreement", "Deposit Matching Contribution", "Conduct ESIA / NEMA Compliance"],
      "Compliant Procurement": ["Solicit 3 Vendor Quotes", "Issue Purchase Orders", "Deliver Materials & Sign GRNs"],
      "Implementation & Milestones": ["Execute Civil Works", "Community Sensitization", "Submit Mid-Term Report"],
      "Monitoring & Evaluation (M&E)": ["Beneficiary Impact Survey", "Commission System", "Compile Donor Visibility Evidence"],
      "Donor Audit & Closeout": ["External Financial Audit", "Submit Final Narrative Report", "Process Final Retention Tranche"]
    }
  },
  "Internal Project": {
    stages: ["Business Case & Scoping", "Budget & Resource Allocation", "Execution & Build", "Testing & UAT", "Operational Handover & ROI Review"],
    defaultTasks: {
      "Business Case & Scoping": ["Draft Project Charter", "Technical Feasibility Assessment", "Obtain Executive Sign-Off"],
      "Budget & Resource Allocation": ["Approve CapEx/OpEx Budget", "Assign Project Lead", "Procure Hardware/Software"],
      "Execution & Build": ["Execute Development/Construction", "Weekly Sprint Reviews", "Draft SOPs"],
      "Testing & UAT": ["Perform QA & Stress Testing", "Staff Training", "Resolve Bugs"],
      "Operational Handover & ROI Review": ["Go-Live Handover", "Reconcile Final Spend", "90-Day ROI Review"]
    }
  }
};

export default function ProjectDetailsPage() {
  return (
    <Suspense fallback={<div className="p-12 flex justify-center"><Loader2 className="animate-spin text-blue-500" size={32} /></div>}>
      <ProjectDetailsContent />
    </Suspense>
  );
}

function ProjectDetailsContent() {
  const supabase = createClient();
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;

  const [loading, setLoading] = useState(true);
  const [project, setProject] = useState<Project | null>(null);
  const [sites, setSites] = useState<Site[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [meetings, setMeetings] = useState<Meeting[]>([]); // NEW
  const [error, setError] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);

  // Modals
  const [isEditProjectOpen, setIsEditProjectOpen] = useState(false);
  const [editProjectForm, setEditProjectForm] = useState<Partial<Project>>({});
  
  const [isSiteModalOpen, setIsSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Partial<Site> | null>(null);

  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<Partial<Task> | null>(null);

  const [saving, setSaving] = useState(false);

  const fetchData = async () => {
    if (!id) return;
    setLoading(true);
    const { data: proj } = await supabase.from("projects").select(`*, partner:partners(name)`).eq("id", id).single();
    if (proj) { setProject(proj as unknown as Project); setEditProjectForm(proj); }

    const { data: sData } = await supabase.from("project_sites").select("*").eq("project_id", id);
    if (sData) setSites(sData as Site[]);

    const { data: tData } = await supabase.from("tasks").select("id, title, status, phase, weight, period, assigned_to").eq("project_id", id).order("created_at", { ascending: true });
    if (tData) {
      setTasks(tData as Task[]);
      // Fetch evidence for these tasks
      const taskIds = tData.map(t => t.id);
      if (taskIds.length > 0) {
        const { data: evData } = await supabase.from("evidence").select("id, task_id, evidence_link, file_url").in("task_id", taskIds);
        if (evData) setEvidence(evData as Evidence[]);
      }
    }

    const { data: pData } = await supabase.from("profiles").select("id, full_name");
    if (pData) setProfiles(pData);

    // NEW: Fetch meetings linked to this project
    const { data: mData } = await supabase.from("meetings").select("id, title, date, category").eq("project_id", id).order("date", { ascending: false });
    if (mData) setMeetings(mData as Meeting[]);

    setLoading(false);
  };

  useEffect(() => { fetchData(); }, [id]);

  // Realtime listener for live updates on this page
  useEffect(() => {
    const handleUpdate = () => fetchData();
    window.addEventListener("realtime-update", handleUpdate);
    return () => window.removeEventListener("realtime-update", handleUpdate);
  }, []);

  // --- ACTIONS ---
  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    await supabase.from("projects").update({ 
      name: editProjectForm.name, 
      start_date: editProjectForm.start_date, 
      target_end_date: editProjectForm.target_end_date,
      bc_job_link: editProjectForm.bc_job_link,
      bc_job_number: editProjectForm.bc_job_number
    }).eq("id", id);
    setIsEditProjectOpen(false); fetchData(); setSaving(false);
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault(); if (!editingSite) return; setSaving(true);
    
    const payload = {
      project_id: id,
      name: editingSite.name || "Unnamed Site",
      location: editingSite.location || null,
      approved_quote: Number(editingSite.approved_quote) || 0,
      actual_spend: Number(editingSite.actual_spend) || 0,
      c_cost: Number(editingSite.c_cost) || 0,
      partner_revenue: Number(editingSite.partner_revenue) || 0,
    };

    if (editingSite.id) {
      await supabase.from("project_sites").update(payload).eq("id", editingSite.id);
    } else {
      await supabase.from("project_sites").insert(payload);
    }
    setIsSiteModalOpen(false); setEditingSite(null); fetchData(); setSaving(false);
  };

  const handleDeleteSite = async (siteId: string) => {
    if (!confirm("Delete this site?")) return;
    await supabase.from("project_sites").delete().eq("id", siteId);
    fetchData();
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault(); if (!editingTask) return; setSaving(true);
    
    const payload = {
      project_id: id,
      task_type: "project",
      title: editingTask.title || "Untitled Task",
      phase: editingTask.phase || "Assessment",
      weight: editingTask.weight || 2,
      status: editingTask.status || "To Do",
      assigned_to: editingTask.assigned_to || null,
      period: project?.tie_to_plan ? project.period : null 
    };

    if (editingTask.id) {
      await supabase.from("tasks").update(payload).eq("id", editingTask.id);
    } else {
      await supabase.from("tasks").insert(payload);
    }
    setIsTaskModalOpen(false); setEditingTask(null); fetchData(); setSaving(false);
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!confirm("Delete this task?")) return;
    await supabase.from("tasks").delete().eq("id", taskId);
    fetchData();
  };

  // --- REPORT GENERATOR (WITH PRINT COLORS) ---
  const generateReport = () => {
    if (!project) return;
    
    const totalBudget = sites.reduce((sum, s) => sum + Number(s.approved_quote || 0), 0);
    const totalCost = sites.reduce((sum, s) => sum + Number(s.actual_spend || 0), 0);
    const totalRevenue = sites.reduce((sum, s) => sum + Number(s.partner_revenue || 0), 0);
    const totalCCost = sites.reduce((sum, s) => sum + Number(s.c_cost || 0), 0);
    
    const completedTasks = tasks.filter(t => t.status === "Verified").length;
    const totalTasks = tasks.length;
    const scopePercent = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    
    const budgetPercent = totalBudget > 0 ? Math.round((totalCost / totalBudget) * 100) : 0;
    const isOverBudget = totalCost > totalBudget;
    
    const scopeColor = scopePercent === 100 ? "#10b981" : scopePercent >= 50 ? "#f59e0b" : "#ef4444";
    const budgetColor = isOverBudget ? "#ef4444" : budgetPercent >= 90 ? "#f59e0b" : "#10b981";
    const isPastDue = project.target_end_date && new Date(project.target_end_date) < new Date();
    const scheduleColor = isPastDue && scopePercent < 100 ? "#ef4444" : scopePercent >= 90 ? "#10b981" : "#f59e0b";

    const blockedTasks = tasks.filter(t => t.status === "Blocked");
    const accomplishments = tasks.filter(t => t.status === "Verified").slice(0, 5);
    const nextSteps = tasks.filter(t => t.status !== "Verified").slice(0, 5);

    let reportHtml = `
      <html>
      <head>
        <title>Executive Report - ${project.name}</title>
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #1f2937; line-height: 1.5; max-width: 900px; margin: 0 auto; }
          h1 { color: #111827; border-bottom: 3px solid #2563eb; padding-bottom: 10px; margin-bottom: 5px; }
          .subtitle { color: #6b7280; font-size: 0.9em; margin-bottom: 30px; }
          h2 { color: #1e3a8a; margin-top: 30px; border-bottom: 1px solid #e5e7eb; padding-bottom: 5px; font-size: 1.2em; text-transform: uppercase; letter-spacing: 0.05em; }
          ul { margin-top: 10px; padding-left: 20px; }
          li { margin-bottom: 8px; }
          .status-container { display: flex; gap: 20px; margin: 20px 0; }
          .status-box { flex: 1; padding: 15px; border-radius: 8px; text-align: center; font-weight: bold; color: white; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
          .metrics-table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          .metrics-table th, .metrics-table td { padding: 10px; text-align: left; border-bottom: 1px solid #e5e7eb; }
          .metrics-table th { background-color: #f9fafb; color: #374151; font-weight: 600; }
          .raid-box { background: #fef2f2; border-left: 4px solid #ef4444; padding: 15px; margin-top: 15px; border-radius: 4px; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .raid-box h3 { color: #991b1b; margin: 0 0 10px 0; font-size: 1em; }
          .badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 0.8em; font-weight: bold; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .bg-red { background: #fee2e2; color: #991b1b; }
          .bg-green { background: #d1fae5; color: #065f46; }
          .legend { margin-top: 10px; font-size: 0.8em; color: #6b7280; display: flex; gap: 15px; justify-content: center; }
        </style>
      </head>
      <body>
        <h1>${project.name}</h1>
        <div class="subtitle">
          <strong>Partner:</strong> ${project.partner?.name || "Internal"} | 
          <strong>Timeline:</strong> ${project.start_date || "N/A"} to ${project.target_end_date || "N/A"} |
          <strong>Report Date:</strong> ${new Date().toLocaleDateString()}
        </div>

        <h2>1. Executive Summary</h2>
        <ul>
          <li><strong>Overall Health:</strong> The project is currently <strong>${scopePercent}% complete</strong> and is <strong>${isOverBudget ? "OVER BUDGET" : "WITHIN BUDGET"}</strong>.</li>
          <li><strong>Key Wins:</strong> Successfully completed ${completedTasks} tasks including ${accomplishments.length > 0 ? accomplishments[0].title : "initial milestones"}.</li>
          <li><strong>Roadblocks:</strong> ${blockedTasks.length > 0 ? `<strong>${blockedTasks.length} tasks are currently blocked.</strong> Immediate attention required.` : "No critical blockers at this time."}</li>
        </ul>

        <h2>2. Status Dashboard</h2>
        <div class="status-container">
          <div class="status-box" style="background-color: ${scheduleColor};">Schedule</div>
          <div class="status-box" style="background-color: ${budgetColor};">Budget</div>
          <div class="status-box" style="background-color: ${scopeColor};">Scope</div>
        </div>
        <div class="legend">
          <span>🟢 Green: On Track / Completed</span>
          <span>🟡 Amber: At Risk / Delayed</span>
          <span>🔴 Red: Critical / Over Budget</span>
        </div>

        <h2>3. Key Metrics & Variance</h2>
        <table class="metrics-table">
          <thead>
            <tr><th>Metric</th><th>Target / Baseline</th><th>Actual</th><th>Variance</th></tr>
          </thead>
          <tbody>
            <tr>
              <td>Tasks Completed</td>
              <td>${totalTasks} Tasks</td>
              <td>${completedTasks} Tasks</td>
              <td><strong>${scopePercent}%</strong></td>
            </tr>
            <tr>
              <td>Approved Budget</td>
              <td>KES ${totalBudget.toLocaleString()}</td>
              <td>KES ${totalCost.toLocaleString()}</td>
              <td style="color: ${isOverBudget ? '#ef4444' : '#10b981'}; font-weight: bold;">
                ${isOverBudget ? '-' : '+'} KES ${Math.abs(totalBudget - totalCost).toLocaleString()}
              </td>
            </tr>
            <tr>
              <td>Partner Revenue</td>
              <td>--</td>
              <td>KES ${totalRevenue.toLocaleString()}</td>
              <td><strong>KES ${(totalRevenue - totalCCost).toLocaleString()} (Profit)</strong></td>
            </tr>
          </tbody>
        </table>

        <h2>4. Accomplishments vs Next Steps</h2>
        <div style="display: flex; gap: 30px;">
          <div style="flex: 1;">
            <h3 style="font-size: 1em; color: #065f46; margin-bottom: 10px;">Accomplishments</h3>
            <ul>${accomplishments.map(t => `<li><span class="badge bg-green">Done</span> ${t.title}</li>`).join('') || '<li>No tasks completed yet.</li>'}</ul>
          </div>
          <div style="flex: 1;">
            <h3 style="font-size: 1em; color: #1e3a8a; margin-bottom: 10px;">Next Steps</h3>
            <ul>${nextSteps.map(t => `<li><span class="badge bg-red" style="background:#e5e7eb; color:#374151;">Pending</span> ${t.title}</li>`).join('') || '<li>All tasks completed!</li>'}</ul>
          </div>
        </div>

        <h2>5. Risks, Issues & Blockers</h2>
        ${blockedTasks.length > 0 ? `
          <div class="raid-box">
            <h3>⚠️ Active Blockers</h3>
            <ul>${blockedTasks.map(t => `<li><strong>${t.title}</strong></li>`).join('')}</ul>
          </div>
        ` : '<p style="color: #10b981; font-weight: bold;">✅ No current risks or blockers. Project is on track.</p>'}
      </body>
      </html>
    `;

    const newWindow = window.open('', '_blank');
    if (newWindow) {
      newWindow.document.write(reportHtml);
      newWindow.document.close();
      setTimeout(() => newWindow.print(), 500);
    }
  };

  if (loading) return <div className="p-12 flex justify-center"><Loader2 className="animate-spin text-blue-500" size={32} /></div>;
  if (!project) return <div className="p-12 text-center text-red-400">Project not found.</div>;

  // --- GET DYNAMIC LIFECYCLE ---
  const lifecycle = LIFECYCLE_MAP[project.project_type] || LIFECYCLE_MAP["CSR Project"];
  const PHASES = lifecycle.stages;

  // --- FINANCIALS ---
  const totalBudget = sites.reduce((sum, s) => sum + Number(s.approved_quote || 0), 0);
  const totalCost = sites.reduce((sum, s) => sum + Number(s.actual_spend || 0), 0);
  const totalCCost = sites.reduce((sum, s) => sum + Number(s.c_cost || 0), 0);
  const totalRevenue = sites.reduce((sum, s) => sum + Number(s.partner_revenue || 0), 0);
  
  const variance = totalBudget - totalCost;
  const profit = totalRevenue - totalCCost;
  const margin = totalRevenue > 0 ? (profit / totalRevenue) * 100 : 0;

  const allSitesHaveCost = sites.length > 0 && sites.every(s => Number(s.actual_spend) > 0);

  const phaseProgress = PHASES.map(phase => {
    const phaseTasks = tasks.filter(t => t.phase === phase);
    let completed = phaseTasks.filter(t => t.status === "Verified").length;
    let total = phaseTasks.length;
    
    let isLocked = false;
    const lastPhase = PHASES[PHASES.length - 1];
    if (phase === lastPhase && !allSitesHaveCost) {
      isLocked = true;
      if (completed === total && total > 0) completed = total - 1; 
    }

    return { name: phase, tasks: phaseTasks, total, completed, percent: total > 0 ? (completed / total) * 100 : 0, isLocked };
  });

  return (
    <div className="space-y-6 pb-10 max-w-7xl mx-auto">
      <div className="flex justify-between items-center">
        <Link href="/dashboard/projects" className="text-sm text-slate-400 hover:text-white flex items-center gap-1">
          <ChevronLeft size={16} /> Back to Projects
        </Link>
        <div className="flex items-center gap-2">
          {project.bc_job_link && (
            <a href={project.bc_job_link} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 bg-blue-500/10 px-3 py-1.5 rounded-lg border border-blue-500/20">
              <ExternalLink size={14} /> BC Job: {project.bc_job_number || "Link"}
            </a>
          )}
          <button onClick={() => setShowReport(true)} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 bg-blue-500/10 px-3 py-1.5 rounded-lg border border-blue-500/20">
            <FileText size={14} /> Generate Report
          </button>
        </div>
      </div>

      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-white">{project.name}</h1>
            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-900/30 text-blue-400 border border-blue-800/50">{project.project_type}</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">{project.status}</span>
            {project.tie_to_plan && <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">Tied to Plan: {project.period}</span>}
            <button onClick={() => setIsEditProjectOpen(true)} className="text-slate-400 hover:text-white ml-2"><Edit size={16} /></button>
          </div>
          <p className="text-sm text-slate-400 mt-1 flex items-center gap-3">
            <span className="flex items-center gap-1"><Briefcase size={14}/> {project.partner?.name || "Internal Project"}</span>
            <span className="flex items-center gap-1"><Calendar size={14}/> {project.start_date || "TBD"} to {project.target_end_date || "TBD"}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
           {project.interventions?.map(int => <span key={int} className="text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-2 py-1 rounded-md">{int}</span>)}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Approved Budget</p>
          <p className="text-2xl font-bold text-slate-200">KES {totalBudget.toLocaleString()}</p>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 uppercase tracking-wide mb-1">Actual Cost</p>
          <p className="text-2xl font-bold text-slate-200">KES {totalCost.toLocaleString()}</p>
        </div>
        <div className={`border rounded-xl p-5 ${variance >= 0 ? "bg-emerald-500/10 border-emerald-500/30" : "bg-red-500/10 border-red-500/30"}`}>
          <p className="text-xs uppercase tracking-wide mb-1 opacity-70 flex items-center gap-1"><TrendingUp size={14}/> Variance</p>
          <p className={`text-2xl font-bold ${variance >= 0 ? "text-emerald-400" : "text-red-400"}`}>KES {variance.toLocaleString()}</p>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-5 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-3 opacity-10"><DollarSign size={48}/></div>
          <p className="text-xs text-blue-400 uppercase tracking-wide mb-1 font-semibold">Partner Revenue</p>
          <p className="text-2xl font-bold text-white">KES {totalRevenue.toLocaleString()}</p>
          <p className={`text-xs mt-1 font-medium ${profit >= 0 ? "text-emerald-400" : "text-red-400"}`}>Profit: KES {profit.toLocaleString()}</p>
        </div>
      </div>

      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-white mb-6 uppercase tracking-wide">Project Lifecycle</h2>
        <div className="flex flex-col md:flex-row gap-2">
          {phaseProgress.map((p, idx) => (
            <div key={idx} className={`flex-1 p-3 rounded-lg border ${p.isLocked ? "bg-red-500/10 border-red-500/30" : p.percent === 100 ? "bg-emerald-500/10 border-emerald-500/30" : "bg-slate-950 border-slate-800"}`}>
              <div className="flex justify-between items-center mb-2">
                <span className={`text-xs font-semibold ${p.isLocked ? "text-red-400" : p.percent === 100 ? "text-emerald-400" : "text-slate-300"}`}>{p.name}</span>
                {p.isLocked ? <AlertTriangle size={14} className="text-red-400" /> : p.percent === 100 && <CheckCircle2 size={14} className="text-emerald-400" />}
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div className={`h-full ${p.isLocked ? "bg-red-500" : p.percent === 100 ? "bg-emerald-500" : "bg-blue-500"}`} style={{ width: `${p.percent}%` }} />
              </div>
              <p className="text-[10px] text-slate-500 mt-2">{p.completed} / {p.total} tasks</p>
              {p.isLocked && <p className="text-[9px] text-red-400 mt-1">Enter site costs to reconcile</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Project Tasks Column */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-sm font-semibold text-white uppercase tracking-wide">Project Tasks</h2>
            <button onClick={() => { 
              const firstStage = PHASES[0];
              const defaultTitle = lifecycle.defaultTasks[firstStage]?.[0] || "";
              setEditingTask({ phase: firstStage, title: defaultTitle }); 
              setIsTaskModalOpen(true); 
            }} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"><Plus size={12}/> Add Task</button>
          </div>
          <div className="space-y-6 max-h-[500px] overflow-y-auto pr-2">
            {phaseProgress.map(phase => (
              phase.tasks.length > 0 && (
                <div key={phase.name}>
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2 border-b border-slate-800 pb-1">{phase.name}</h3>
                  <div className="space-y-2">
                    {phase.tasks.map((t, index) => {
                      const taskEvidence = evidence.find(ev => ev.task_id === t.id);
                      const evidenceLink = taskEvidence?.evidence_link || taskEvidence?.file_url;

                      return (
                        <div key={t.id} className="flex flex-col gap-2 p-3 bg-slate-950 border border-slate-800 rounded-lg hover:border-blue-500/30 transition-colors group">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-3">
                              <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-400 text-xs flex items-center justify-center font-bold">{index + 1}</span>
                              <span className="text-sm text-slate-200">{t.title}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              {evidenceLink && (
                                <a href={evidenceLink} target="_blank" rel="noopener noreferrer" className="text-[10px] bg-blue-500/10 text-blue-400 px-2 py-1 rounded-full flex items-center gap-1 hover:bg-blue-500/20">
                                  <LinkIcon size={10} /> Evidence
                                </a>
                              )}
                              <span className={`text-[10px] px-2 py-1 rounded-full ${t.status === "Verified" ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-800 text-slate-400"}`}>{t.status === "Pending Evidence" ? "Awaiting Approval" : t.status}</span>
                              <button onClick={() => { setEditingTask(t); setIsTaskModalOpen(true); }} className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-blue-400"><Edit size={12}/></button>
                              <button onClick={() => handleDeleteTask(t.id)} className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400"><Trash2 size={12}/></button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )
            ))}
          </div>
        </div>

        {/* Site Financials Column */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-sm font-semibold text-white uppercase tracking-wide">Site Breakdown</h2>
            <button onClick={() => { setEditingSite({}); setIsSiteModalOpen(true); }} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"><Plus size={12}/> Add Site</button>
          </div>
          <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
            {sites.length === 0 && <p className="text-sm text-slate-500">No sites added.</p>}
            {sites.map(s => {
              const siteVar = Number(s.approved_quote) - Number(s.actual_spend);
              const siteProfit = Number(s.partner_revenue) - Number(s.c_cost);
              return (
                <div key={s.id} className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-medium text-white">{s.name}</span>
                    <div className="flex gap-2">
                      <button onClick={() => { setEditingSite(s); setIsSiteModalOpen(true); }} className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1 bg-blue-500/10 px-2 py-1 rounded"><Edit size={12} /> Edit</button>
                      <button onClick={() => handleDeleteSite(s.id)} className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 bg-red-500/10 px-2 py-1 rounded"><Trash2 size={12} /> Delete</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-5 gap-2 text-xs">
                    <div><span className="block text-[10px] text-slate-500">Approved</span> {Number(s.approved_quote).toLocaleString()}</div>
                    <div><span className="block text-[10px] text-slate-500">Actual</span> {Number(s.actual_spend).toLocaleString()}</div>
                    <div><span className="block text-[10px] text-slate-500">C-Cost</span> {Number(s.c_cost).toLocaleString()}</div>
                    <div><span className="block text-[10px] text-slate-500">Revenue</span> {Number(s.partner_revenue).toLocaleString()}</div>
                    <div>
                      <span className="block text-[10px] text-slate-500">Variance</span> 
                      <span className={siteVar >= 0 ? "text-emerald-400" : "text-red-400"}>{siteVar.toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="text-[10px] text-right text-blue-400 font-medium">
                    Site Profit: {siteProfit.toLocaleString()}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* NEW: LINKED MEETINGS COLUMN */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6">
        <h2 className="text-sm font-semibold text-white uppercase tracking-wide mb-4 flex items-center gap-2">
          <Users size={16} className="text-blue-500"/> Linked Meetings
        </h2>
        {meetings.length === 0 ? (
          <p className="text-sm text-slate-500 italic">No meetings linked to this project yet. Go to the Meeting Hub to log one.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {meetings.map(m => (
              <div key={m.id} className="p-4 bg-slate-950 border border-slate-800 rounded-lg flex flex-col gap-2 hover:border-blue-500/30 transition-colors">
                <div className="flex justify-between items-start">
                  <p className="text-sm font-medium text-white">{m.title}</p>
                  <span className="text-[10px] bg-purple-900/40 text-purple-400 px-2 py-0.5 rounded-full border border-purple-800/50">{m.category}</span>
                </div>
                <p className="text-xs text-slate-400 flex items-center gap-1"><Clock size={12}/> {m.date ? new Date(m.date).toLocaleDateString() : "No date"}</p>
                <Link href={`/dashboard/meetings`} className="text-xs text-blue-400 hover:text-blue-300 font-medium mt-2">View in Meeting Hub &rarr;</Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* --- MODALS --- */}

      {/* Generate Report Modal */}
      {showReport && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl p-6 flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-white flex items-center gap-2"><FileText size={20} className="text-blue-500"/> Executive Report</h2>
              <button onClick={() => setShowReport(false)} className="text-slate-400 hover:text-white"><X size={20}/></button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-4 text-sm text-slate-300 pr-2">
              <p>This will generate a professional, executive-ready report. It includes Status Dashboard, Planned vs Actual variance, and a RAID log.</p>
            </div>
            <div className="pt-4 border-t border-slate-800 mt-4 flex justify-end gap-3">
              <button onClick={() => setShowReport(false)} className="px-4 py-2 bg-slate-800 text-white rounded-lg font-medium">Cancel</button>
              <button onClick={generateReport} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium flex items-center gap-2">
                <Printer size={16}/> Generate & Print Report
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Task Modal */}
      {isTaskModalOpen && editingTask && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-6">
            <h2 className="text-lg font-semibold text-white mb-4">{editingTask.id ? "Edit Task" : "Add Task"}</h2>
            <form onSubmit={handleSaveTask} className="space-y-4">
              <div><label className={labelCls}>Title</label><input required value={editingTask.title || ""} onChange={e => setEditingTask({...editingTask, title: e.target.value})} className={formCls} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Phase</label>
                  <select value={editingTask.phase || PHASES[0]} onChange={e => setEditingTask({...editingTask, phase: e.target.value})} className={formCls}>
                    {PHASES.map(p => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div><label className={labelCls}>Status</label>
                  <select value={editingTask.status || "To Do"} onChange={e => setEditingTask({...editingTask, status: e.target.value})} className={formCls}>
                    {["To Do", "In Progress", "Blocked", "Pending Evidence", "Verified"].map(s => <option key={s} value={s}>{s === "Pending Evidence" ? "Awaiting Approval" : s}</option>)}
                  </select>
                </div>
              </div>
              <div><label className={labelCls}>Assignee</label>
                <select value={editingTask.assigned_to || ""} onChange={e => setEditingTask({...editingTask, assigned_to: e.target.value})} className={formCls}>
                  <option value="">Unassigned</option>
                  {profiles.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setIsTaskModalOpen(false)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg font-medium">{saving ? <Loader2 className="animate-spin" size={18} /> : "Save"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Site Modal */}
      {isSiteModalOpen && editingSite && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-6">
            <h2 className="text-lg font-semibold text-white mb-4">{editingSite.id ? "Edit Site" : "Add Site"}</h2>
            <form onSubmit={handleSaveSite} className="space-y-4">
              <div><label className={labelCls}>Site Name</label><input required value={editingSite.name || ""} onChange={e => setEditingSite({...editingSite, name: e.target.value})} className={formCls} /></div>
              <div><label className={labelCls}>Location</label><input value={editingSite.location || ""} onChange={e => setEditingSite({...editingSite, location: e.target.value})} className={formCls} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Approved Budget</label><input type="number" value={editingSite.approved_quote || 0} onChange={e => setEditingSite({...editingSite, approved_quote: Number(e.target.value)})} className={formCls} /></div>
                <div><label className={labelCls}>Actual Cost</label><input type="number" value={editingSite.actual_spend || 0} onChange={e => setEditingSite({...editingSite, actual_spend: Number(e.target.value)})} className={formCls} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>C-Cost (Internal)</label><input type="number" value={editingSite.c_cost || 0} onChange={e => setEditingSite({...editingSite, c_cost: Number(e.target.value)})} className={formCls} /></div>
                <div><label className={labelCls}>Partner Revenue</label><input type="number" value={editingSite.partner_revenue || 0} onChange={e => setEditingSite({...editingSite, partner_revenue: Number(e.target.value)})} className={formCls} /></div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setIsSiteModalOpen(false)} className="flex-1 py-2.5 bg-slate-800 text-white rounded-lg font-medium">Cancel</button>
                <button type="submit" disabled={saving} className="flex-1 py-2.5 bg-emerald-600 text-white rounded-lg font-medium">{saving ? <Loader2 className="animate-spin" size={18} /> : "Save Site"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Project Modal */}
      {isEditProjectOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md shadow-2xl p-6">
            <h2 className="text-lg font-semibold text-white mb-4">Edit Project</h2>
            <form onSubmit={handleUpdateProject} className="space-y-4">
              <div><label className={labelCls}>Project Name</label><input required value={editProjectForm.name || ""} onChange={e => setEditProjectForm({...editProjectForm, name: e.target.value})} className={formCls} /></div>
              <div><label className={labelCls}>Start Date</label><input type="date" value={editProjectForm.start_date || ""} onChange={e => setEditProjectForm({...editProjectForm, start_date: e.target.value})} className={formCls} /></div>
              <div><label className={labelCls}>Target End Date</label><input type="date" value={editProjectForm.target_end_date || ""} onChange={e => setEditProjectForm({...editProjectForm, target_end_date: e.target.value})} className={formCls} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>BC Job Link</label><input value={editProjectForm.bc_job_link || ""} onChange={e => setEditProjectForm({...editProjectForm, bc_job_link: e.target.value})} className={formCls} /></div>
                <div><label className={labelCls}>BC Job Number</label><input value={editProjectForm.bc_job_number || ""} onChange={e => setEditProjectForm({...editProjectForm, bc_job_number: e.target.value})} className={formCls} /></div>
              </div>
              <button type="submit" disabled={saving} className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-medium flex justify-center items-center gap-2">
                {saving ? <Loader2 className="animate-spin" size={18}/> : <><Save size={18}/> Save Changes</>}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}