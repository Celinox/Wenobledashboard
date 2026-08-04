"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { AlertTriangle, CalendarClock, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PriorityBadge } from "@/lib/internal-projects/badges";
import {
  TASK_STATUS_LABELS,
  daysUntil,
  isOverdue,
  type InternalTask,
} from "@/lib/internal-projects/types";
import {
  setInternalTaskStatus,
  rescheduleInternalTask,
  setPersonalPlannedDate,
} from "@/lib/internal-projects/actions";

// Carte de tâche pour "Mon travail interne" — volontairement plus riche que
// TaskRow (utilisé dans la fiche projet) : reporter l'échéance officielle et
// planifier une date personnelle sont deux actions distinctes qui ne doivent
// jamais se modifier l'une l'autre.
export function InternalTaskCard({ task }: { task: InternalTask }) {
  const [isPending, startTransition] = useTransition();
  const [showReschedule, setShowReschedule] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  const router = useRouter();

  const overdue = isOverdue(task.due_date, task.status);
  const remaining = daysUntil(task.due_date);

  function handleStatusChange(status: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("status", status);
    startTransition(async () => {
      const result = await setInternalTaskStatus(formData);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleReschedule(date: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("dueDate", date);
    startTransition(async () => {
      const result = await rescheduleInternalTask(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Échéance reportée.");
        setShowReschedule(false);
        router.refresh();
      }
    });
  }

  function handlePlanDate(date: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("date", date);
    startTransition(async () => {
      const result = await setPersonalPlannedDate(formData);
      if (result?.error) toast.error(result.error);
      else {
        setShowPlan(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{task.title}</p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            {task.project ? (
              <Link href={`/projets-internes/projets/${task.project.id}`} className="hover:underline">
                {task.project.name}
              </Link>
            ) : (
              <span>Sans projet</span>
            )}
            {task.due_date && (
              <span className={overdue ? "flex items-center gap-1 text-destructive" : undefined}>
                {overdue && <AlertTriangle className="size-3" />}
                Échéance : {new Date(task.due_date).toLocaleDateString("fr-FR")}
                {overdue && remaining !== null && ` (${Math.abs(remaining)}j de retard)`}
              </span>
            )}
            {task.personal_planned_date && (
              <span>Prévu dans mon plan : {new Date(task.personal_planned_date).toLocaleDateString("fr-FR")}</span>
            )}
          </div>
        </div>
        <PriorityBadge priority={task.priority} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={task.status} onValueChange={(v) => v && handleStatusChange(v)} disabled={isPending}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Statut">
              {(value: string | null) => TASK_STATUS_LABELS[(value as keyof typeof TASK_STATUS_LABELS) ?? "todo"]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(TASK_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button type="button" variant="ghost" size="sm" onClick={() => setShowReschedule((v) => !v)}>
          <CalendarClock className="size-3.5" />
          Reporter
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setShowPlan((v) => !v)}>
          Plan personnel
        </Button>
        {task.project && (
          <Link
            href={`/projets-internes/projets/${task.project.id}`}
            className="ml-auto flex items-center text-xs text-muted-foreground hover:text-foreground"
          >
            Ouvrir le projet
            <ChevronRight className="size-3.5" />
          </Link>
        )}
      </div>

      {showReschedule && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`reschedule-${task.id}`} className="text-xs text-muted-foreground">
            Nouvelle échéance officielle
          </label>
          <input
            id={`reschedule-${task.id}`}
            type="date"
            defaultValue={task.due_date ?? ""}
            disabled={isPending}
            onChange={(e) => handleReschedule(e.target.value)}
            className="rounded border border-input bg-background px-2 py-1 text-sm text-foreground"
          />
        </div>
      )}

      {showPlan && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`plan-${task.id}`} className="text-xs text-muted-foreground">
            Date personnelle de travail (ne change pas l&apos;échéance officielle)
          </label>
          <input
            id={`plan-${task.id}`}
            type="date"
            defaultValue={task.personal_planned_date ?? ""}
            disabled={isPending}
            onChange={(e) => handlePlanDate(e.target.value)}
            className="rounded border border-input bg-background px-2 py-1 text-sm text-foreground"
          />
        </div>
      )}
    </div>
  );
}
