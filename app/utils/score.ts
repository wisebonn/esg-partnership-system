// ---------------------------------------------------------------------------
// EPAS — scoring & analytics helpers
// ---------------------------------------------------------------------------

import type { ScorePeriod } from "./constants";

export type TaskLite = {
  id: string;
  title: string;
  status: string | null;
  weight: number | null;
  period: string | null;
  due_date: string | null;
  assigned_to: string | null;
  project_id: string | null;
  task_type: string | null;
  greenwash_overridden?: boolean | null;
};

export type EvidenceLite = {
  id: string;
  task_id: string;
  verified_by_manager: boolean | null;
};

export function isOverdue(task: Pick<TaskLite, "due_date" | "status">): boolean {
  if (!task.due_date) return false;
  if (task.status === "Verified") return false;
  
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const due = new Date(task.due_date);
  
  return due < d;
}

export function isDueSoon(
  task: Pick<TaskLite, "due_date" | "status">,
  withinDays = 7
): boolean {
  if (!task.due_date) return false;
  if (task.status === "Verified") return false;
  
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const due = new Date(task.due_date);
  
  const diffMs = due.getTime() - d.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  
  return diffDays >= 0 && diffDays <= withinDays;
}

export function taskCompletion(
  task: Pick<TaskLite, "status">,
  hasVerifiedEvidence: boolean
): 0 | 50 | 100 {
  if (task.status === "Verified" && hasVerifiedEvidence) return 100;
  if (task.status === "To Do") return 0;
  return 50;
}

export function isGreenwashing(
  task: Pick<TaskLite, "status" | "greenwash_overridden">,
  hasVerifiedEvidence: boolean
): boolean {
  if (task.greenwash_overridden === true) return false;
  
  return task.status === "Verified" && !hasVerifiedEvidence;
}

export type ScoreResult = {
  score: number;
  totalWeight: number;
  verifiedWeight: number;
  taskCount: number;
  verifiedCount: number;
  greenwashedCount: number;
};

export function weightedScore(
  tasks: TaskLite[],
  evidenceByTaskId: Record<string, EvidenceLite[]>,
  filter?: (task: TaskLite) => boolean
): ScoreResult {
  // FIX: Department score ONLY counts 'plan' tasks
  const scoped = tasks.filter(t => t.task_type === "plan");
  const filtered = filter ? scoped.filter(filter) : scoped;

  let totalWeight = 0;
  let verifiedWeight = 0;
  let verifiedCount = 0;
  let greenwashedCount = 0;

  for (const t of filtered) {
    const w = t.weight ?? 1;
    totalWeight += w;

    const evidence = evidenceByTaskId[t.id] ?? [];
    const hasVerified = evidence.some((e) => e.verified_by_manager === true);
    const isOverridden = t.greenwash_overridden === true;

    if ((t.status === "Verified" && hasVerified) || isOverridden) {
      verifiedWeight += w;
      verifiedCount += 1;
    } else if (t.status === "Verified" && !hasVerified) {
      greenwashedCount += 1;
    }
  }

  const score = totalWeight === 0 ? 0 : (verifiedWeight / totalWeight) * 100;

  return {
    score: Math.round(score * 10) / 10,
    totalWeight,
    verifiedWeight,
    taskCount: filtered.length,
    verifiedCount,
    greenwashedCount,
  };
}

export function individualScore(
  tasks: TaskLite[],
  evidenceByTaskId: Record<string, EvidenceLite[]>,
  userId: string
): ScoreResult {
  // FIX: Individual score counts ALL task types (plan, project, ad_hoc) assigned to the user
  const myTasks = tasks.filter((t) => t.assigned_to === userId);
  
  let totalWeight = 0;
  let verifiedWeight = 0;
  let verifiedCount = 0;
  let greenwashedCount = 0;

  for (const t of myTasks) {
    const w = t.weight ?? 1;
    totalWeight += w;

    const evidence = evidenceByTaskId[t.id] ?? [];
    const hasVerified = evidence.some((e) => e.verified_by_manager === true);
    const isOverridden = t.greenwash_overridden === true;

    if ((t.status === "Verified" && hasVerified) || isOverridden) {
      verifiedWeight += w;
      verifiedCount += 1;
    } else if (t.status === "Verified" && !hasVerified) {
      greenwashedCount += 1;
    }
  }

  const score = totalWeight === 0 ? 0 : (verifiedWeight / totalWeight) * 100;

  return {
    score: Math.round(score * 10) / 10,
    totalWeight,
    verifiedWeight,
    taskCount: myTasks.length,
    verifiedCount,
    greenwashedCount,
  };
}

export function periodPredicate(
  period: ScorePeriod
): (task: Pick<TaskLite, "period">) => boolean {
  if (period === "All") return () => true;
  if (period === "YTD") {
    return (t) => t.period !== "N/A";
  }
  return (t) => t.period === period;
}

/**
 * A task is awaiting verification when it was submitted ("Pending Evidence")
 * and no evidence on it has been verified by a manager yet.
 * This is the same rule the Audit page uses for its "Pending" flag, so the
 * Dashboard and Audit always show the same number.
 */
export function isPendingVerification(
  task: Pick<TaskLite, "status">,
  hasVerifiedEvidence: boolean
): boolean {
  return task.status === "Pending Evidence" && !hasVerifiedEvidence;
}

export function pendingVerificationCount(
  tasks: TaskLite[],
  evidenceByTaskId: Record<string, EvidenceLite[]>,
  filter?: (task: TaskLite) => boolean
): number {
  let n = 0;
  for (const t of tasks) {
    if (filter && !filter(t)) continue;
    const evidence = evidenceByTaskId[t.id] ?? [];
    const hasVerified = evidence.some((e) => e.verified_by_manager === true);
    if (isPendingVerification(t, hasVerified)) n += 1;
  }
  return n;
}

// ---------------------------------------------------------------------------
// Project status, derived live from the project's tasks
// ---------------------------------------------------------------------------

export type ProjectStatus = "Planning" | "Execution" | "Completed";

// A task counts as "started" once work has begun on it. "Blocked" is deliberately not
// included: the Task Center also uses it for reassignment requests on tasks nobody has started.
const STARTED_STATUSES = new Set(["In Progress", "Pending Evidence", "Verified"]);

/**
 * Planning  : no task has been started
 * Execution : at least one task has been started, but not all are complete
 * Completed : every task is Verified
 * A project with no tasks has nothing to derive from, so it keeps the status saved on it.
 */
export function deriveProjectStatus(
  projectTasks: Pick<TaskLite, "status">[],
  storedStatus?: string | null
): ProjectStatus {
  if (projectTasks.length === 0) {
    if (storedStatus === "Completed") return "Completed";
    if (storedStatus === "Execution") return "Execution";
    return "Planning";
  }
  if (projectTasks.every((t) => t.status === "Verified")) return "Completed";
  if (projectTasks.some((t) => STARTED_STATUSES.has(t.status ?? "To Do"))) return "Execution";
  return "Planning";
}