export type BoardVisibility = "private" | "team" | "managers" | "selected";
export type TaskStatus = "todo" | "in_progress" | "paused" | "done" | "cancelled";
export type TaskPriority = "low" | "normal" | "high" | "urgent";
export type BoardPermission = "view" | "comment" | "create_task" | "edit" | "manage";
export type TimeEntryType = "timer" | "manual" | "correction";
export type TimeEntryStatus = "active" | "paused" | "completed" | "cancelled";

export const BOARD_VISIBILITY_LABELS: Record<BoardVisibility, string> = {
  private: "Privée",
  team: "Visible par l'équipe",
  managers: "Visible par les managers",
  selected: "Membres sélectionnés",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "À faire",
  in_progress: "En cours",
  paused: "En pause",
  done: "Terminée",
  cancelled: "Annulée",
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  urgent: "Urgente",
};

export type ProfileRef = { id: string; full_name: string | null; email: string | null; avatar_url: string | null };

export type ProductivityBoard = {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  visibility: BoardVisibility;
  configuration: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  owner?: ProfileRef | null;
};

export type ProductivityCategory = {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  name: string;
  position: number;
};

export type ProductivityTask = {
  id: string;
  workspace_id: string;
  board_id: string;
  owner_user_id: string;
  created_by_user_id: string;
  parent_task_id: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  planned_date: string | null;
  planned_time: string | null;
  due_date: string | null;
  estimated_minutes: number | null;
  notes: string | null;
  category_id: string | null;
  linked_entity_type: string | null;
  linked_entity_id: string | null;
  calendar_sync_enabled: boolean;
  position: number;
  completed_at: string | null;
  final_actual_seconds: number | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  owner?: ProfileRef | null;
};

export type ProductivityTimeEntry = {
  id: string;
  workspace_id: string;
  task_id: string;
  user_id: string;
  entry_type: TimeEntryType;
  status: TimeEntryStatus;
  started_at: string;
  stopped_at: string | null;
  duration_seconds: number | null;
  final_duration_seconds: number | null;
  adjustment_reason: string | null;
  note: string | null;
  created_at: string;
  task?: { id: string; title: string } | null;
};

export type ProductivityTaskClosure = {
  id: string;
  workspace_id: string;
  task_id: string;
  closed_by_user_id: string | null;
  estimated_seconds: number | null;
  calculated_seconds: number;
  final_seconds: number;
  adjustment_reason: string | null;
  open_subtasks_count: number;
  closed_at: string;
  reopened_at: string | null;
  closed_by?: ProfileRef | null;
};

export type TaskClosureSummary = {
  taskId: string;
  estimatedSeconds: number | null;
  calculatedSeconds: number;
  pausedSeconds: number;
  sessionsCount: number;
  openSubtasksCount: number;
  totalSubtasksCount: number;
};

export type ProductivityTimeEntryPause = {
  id: string;
  time_entry_id: string;
  paused_at: string;
  resumed_at: string | null;
  duration_seconds: number | null;
};

export function computeSubtaskProgress(subtasks: ProductivityTask[]): { done: number; total: number; percent: number } {
  const total = subtasks.length;
  const done = subtasks.filter((t) => t.status === "done").length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}
