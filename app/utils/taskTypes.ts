// app/utils/taskTypes.ts
// Single source of truth for how tasks are classified and linked.

/** Rows that are real, executable work. Only these are scored, audited and shown in the Task Center. */
export const EXECUTABLE_TYPES = ["plan", "project", "ad_hoc"] as const;
const EXECUTABLE_SET = new Set<string>(EXECUTABLE_TYPES);

export const isExecutable = (t: { task_type?: string | null }): boolean =>
  EXECUTABLE_SET.has(t.task_type ?? "");

/** Structural rows (key_number, goal, kpi) link to each other through tasks.dependency. */
export type DepKind = "KEY" | "GOAL" | "KPI";

export const makeDependency = (kind: DepKind, id: string): string => `${kind}:${id}`;

export const parseDependency = (
  dep: string | null | undefined
): { kind: DepKind; id: string } | null => {
  const m = /^(KEY|GOAL|KPI):(.+)$/.exec(dep ?? "");
  return m ? { kind: m[1] as DepKind, id: m[2] } : null;
};

/** A task stores ONE parent: the most specific one chosen (KPI beats Goal beats Key). */
export const pickDependency = (l: { key?: string; goal?: string; kpi?: string }): string | null =>
  l.kpi
    ? makeDependency("KPI", l.kpi)
    : l.goal
    ? makeDependency("GOAL", l.goal)
    : l.key
    ? makeDependency("KEY", l.key)
    : null;