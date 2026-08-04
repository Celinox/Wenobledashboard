export type ProjectStatus =
  | "draft"
  | "to_start"
  | "in_progress"
  | "at_risk"
  | "blocked"
  | "on_hold"
  | "done"
  | "abandoned"
  | "archived";

export type Priority = "low" | "normal" | "high" | "critical";

export type TaskStatus = "todo" | "in_progress" | "in_review" | "blocked" | "on_hold" | "done" | "cancelled";

export type ConfidentialityLevel = "standard" | "confidential";

export type ProjectMemberRole = "contributor" | "observer";

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: "Brouillon",
  to_start: "À démarrer",
  in_progress: "En cours",
  at_risk: "À risque",
  blocked: "Bloqué",
  on_hold: "En attente",
  done: "Terminé",
  abandoned: "Abandonné",
  archived: "Archivé",
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  critical: "Critique",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "À faire",
  in_progress: "En cours",
  in_review: "En revue",
  blocked: "Bloquée",
  on_hold: "En attente",
  done: "Terminée",
  cancelled: "Annulée",
};

export const ACTIVE_PROJECT_STATUSES: ProjectStatus[] = ["to_start", "in_progress", "at_risk", "blocked", "on_hold"];
export const ACTIVE_TASK_STATUSES: TaskStatus[] = ["todo", "in_progress", "in_review", "blocked", "on_hold"];

export type InternalProfileRef = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

export type InternalProject = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  objective: string | null;
  expected_outcome: string | null;
  status: ProjectStatus;
  priority: Priority;
  dri_user_id: string;
  backup_dri_user_id: string | null;
  start_date: string | null;
  due_date: string | null;
  completed_at: string | null;
  confidentiality_level: ConfidentialityLevel;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  dri: InternalProfileRef | null;
  backup_dri: InternalProfileRef | null;
};

export type InternalProjectMember = {
  id: string;
  project_id: string;
  user_id: string;
  role: ProjectMemberRole;
  profile: InternalProfileRef | null;
};

export type InternalTask = {
  id: string;
  workspace_id: string;
  project_id: string | null;
  parent_task_id: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: Priority;
  assignee_user_id: string | null;
  created_by: string;
  start_date: string | null;
  due_date: string | null;
  personal_planned_date: string | null;
  completed_at: string | null;
  effort_estimate: number | null;
  created_at: string;
  updated_at: string;
  assignee: InternalProfileRef | null;
  project: { id: string; name: string } | null;
};

export type ProjectProgress = {
  percent: number;
  totalActive: number;
  done: number;
  remaining: number;
  blocked: number;
  overdue: number;
};

export function daysUntil(dueDate: string | null): number | null {
  if (!dueDate) return null;
  return Math.ceil((new Date(dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

export function isOverdue(dueDate: string | null, status: TaskStatus | ProjectStatus): boolean {
  if (!dueDate) return false;
  if (status === "done" || status === "cancelled" || status === "abandoned" || status === "archived") return false;
  return new Date(dueDate) < new Date(new Date().toDateString());
}

export function computeProjectProgress(tasks: InternalTask[]): ProjectProgress {
  const active = tasks.filter((t) => t.status !== "cancelled");
  const done = active.filter((t) => t.status === "done").length;
  const blocked = active.filter((t) => t.status === "blocked").length;
  const overdue = active.filter((t) => isOverdue(t.due_date, t.status)).length;
  const totalActive = active.length;
  const percent = totalActive > 0 ? Math.round((done / totalActive) * 100) : 0;
  return { percent, totalActive, done, remaining: totalActive - done, blocked, overdue };
}
