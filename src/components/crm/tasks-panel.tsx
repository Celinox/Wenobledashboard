"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ProfileRow } from "@/lib/crm/queries";
import type { Task } from "@/lib/crm/types";
import { createTask, completeTask } from "@/lib/crm/server-actions/tasks";
import { TaskForm } from "./task-form";

const priorityVariant: Record<string, "secondary" | "default" | "destructive"> = {
  low: "secondary",
  normal: "secondary",
  high: "default",
  urgent: "destructive",
};

const priorityLabels: Record<string, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  urgent: "Urgente",
};

function isOverdue(task: Task) {
  if (!task.due_date) return false;
  return task.due_date < new Date().toISOString().slice(0, 10) && task.status !== "done";
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(
    new Date(date)
  );
}

function TaskRow({ task, onChanged }: { task: Task; onChanged?: () => void }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleComplete() {
    const fd = new FormData();
    fd.set("id", task.id);
    startTransition(async () => {
      await completeTask(fd);
      router.refresh();
      onChanged?.();
    });
  }

  return (
    <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
      <input
        type="checkbox"
        checked={task.status === "done"}
        disabled={isPending || task.status === "done"}
        onChange={handleComplete}
        className="size-4 accent-accent-orange"
      />
      <span className={`flex-1 ${task.status === "done" ? "text-muted-foreground line-through" : ""}`}>
        {task.title}
      </span>
      {task.due_date && (
        <span className={`text-xs ${isOverdue(task) ? "text-destructive" : "text-muted-foreground"}`}>
          {formatDate(task.due_date)}
        </span>
      )}
      <Badge variant={priorityVariant[task.priority]} className="text-[10px]">
        {priorityLabels[task.priority]}
      </Badge>
    </div>
  );
}

export function TasksPanel({
  tasks,
  profiles,
  dealId,
  prospectId,
  onChanged,
}: {
  tasks: Task[];
  profiles: ProfileRow[];
  dealId?: string;
  prospectId?: string;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);

  const overdue = tasks.filter((t) => isOverdue(t));
  const upcoming = tasks.filter((t) => !isOverdue(t) && t.status !== "done");
  const done = tasks.filter((t) => t.status === "done");

  return (
    <div className="space-y-4">
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          render={
            <Button size="sm">
              <Plus className="size-4" />
              Nouvelle tâche
            </Button>
          }
        />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nouvelle tâche</DialogTitle>
          </DialogHeader>
          <TaskForm
            action={createTask}
            profiles={profiles}
            dealId={dealId}
            prospectId={prospectId}
            submitLabel="Créer"
            onSuccess={() => {
              setOpen(false);
              onChanged?.();
            }}
          />
        </DialogContent>
      </Dialog>

      {overdue.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-destructive">
            En retard
          </p>
          <div className="space-y-1.5">
            {overdue.map((task) => (
              <TaskRow key={task.id} task={task} onChanged={onChanged} />
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          À venir
        </p>
        {upcoming.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune tâche à venir.</p>
        ) : (
          <div className="space-y-1.5">
            {upcoming.map((task) => (
              <TaskRow key={task.id} task={task} onChanged={onChanged} />
            ))}
          </div>
        )}
      </div>

      {done.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Terminées
          </p>
          <div className="space-y-1.5">
            {done.map((task) => (
              <TaskRow key={task.id} task={task} onChanged={onChanged} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
