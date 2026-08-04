import { Badge } from "@/components/ui/badge";
import type { Priority, ProjectStatus, TaskStatus } from "./types";
import { PRIORITY_LABELS, PROJECT_STATUS_LABELS, TASK_STATUS_LABELS } from "./types";

const PROJECT_STATUS_VARIANT: Record<ProjectStatus, "default" | "secondary" | "destructive" | "outline"> = {
  draft: "outline",
  to_start: "secondary",
  in_progress: "default",
  at_risk: "destructive",
  blocked: "destructive",
  on_hold: "secondary",
  done: "default",
  abandoned: "outline",
  archived: "outline",
};

const TASK_STATUS_VARIANT: Record<TaskStatus, "default" | "secondary" | "destructive" | "outline"> = {
  todo: "outline",
  in_progress: "default",
  in_review: "secondary",
  blocked: "destructive",
  on_hold: "secondary",
  done: "default",
  cancelled: "outline",
};

const PRIORITY_VARIANT: Record<Priority, "default" | "secondary" | "destructive" | "outline"> = {
  low: "outline",
  normal: "secondary",
  high: "default",
  critical: "destructive",
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <Badge variant={PROJECT_STATUS_VARIANT[status]}>{PROJECT_STATUS_LABELS[status]}</Badge>;
}

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  return <Badge variant={TASK_STATUS_VARIANT[status]}>{TASK_STATUS_LABELS[status]}</Badge>;
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return <Badge variant={PRIORITY_VARIANT[priority]}>{PRIORITY_LABELS[priority]}</Badge>;
}
