"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { PriorityBadge, DependencyBlockedIndicator } from "@/lib/client-projects/badges";
import { CLIENT_TASK_STATUS_LABELS, daysUntil, isTaskOverdue } from "@/lib/client-projects/types";
import type { ClientTaskBreadcrumb } from "@/lib/client-projects/queries";
import { setClientTaskStatus, rescheduleClientProjectTask } from "@/lib/client-projects/actions";

export function ClientTaskCard({ task, onOpenTask }: { task: ClientTaskBreadcrumb; onOpenTask: (taskId: string) => void }) {
  const [isPending, startTransition] = useTransition();
  const [showReschedule, setShowReschedule] = useState(false);
  const router = useRouter();

  const overdue = isTaskOverdue(task.due_date, task.status);
  const remaining = daysUntil(task.due_date);

  const breadcrumb = [task.clientLabel, task.project?.name, task.sectionName, task.parentTaskTitle, task.title]
    .filter(Boolean)
    .join(" › ");

  function handleStatusChange(status: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("status", status);
    startTransition(async () => {
      const result = await setClientTaskStatus(formData);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleReschedule(date: string) {
    const formData = new FormData();
    formData.set("id", task.id);
    formData.set("dueDate", date);
    startTransition(async () => {
      const result = await rescheduleClientProjectTask(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Échéance reportée.");
        setShowReschedule(false);
        router.refresh();
      }
    });
  }

  return (
    <div className="space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onOpenTask(task.id)} className="truncate text-left text-sm font-medium text-foreground hover:underline">
            {task.title}
          </button>
          <p className="truncate text-xs text-muted-foreground">{breadcrumb}</p>
          {task.due_date && (
            <p className={overdue ? "flex items-center gap-1 text-xs text-destructive" : "text-xs text-muted-foreground"}>
              {overdue && <AlertTriangle className="size-3" />}
              Échéance : {new Date(task.due_date).toLocaleDateString("fr-FR")}
              {overdue && remaining !== null && ` (${Math.abs(remaining)}j de retard)`}
            </p>
          )}
          {task.dependency_blocked && (
            <div className="pt-1">
              <DependencyBlockedIndicator />
            </div>
          )}
        </div>
        <PriorityBadge priority={task.priority} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={task.status} onValueChange={(v) => v && handleStatusChange(v)} disabled={isPending}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Statut">
              {(value: string | null) =>
                CLIENT_TASK_STATUS_LABELS[(value as keyof typeof CLIENT_TASK_STATUS_LABELS) ?? "todo"]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(CLIENT_TASK_STATUS_LABELS).map(([value, label]) => (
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
        <button type="button" onClick={() => onOpenTask(task.id)} className="ml-auto flex items-center text-xs text-muted-foreground hover:text-foreground">
          Ouvrir la fiche complète
          <ChevronRight className="size-3.5" />
        </button>
      </div>

      {showReschedule && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`reschedule-${task.id}`} className="text-xs text-muted-foreground">
            Nouvelle échéance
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
    </div>
  );
}
