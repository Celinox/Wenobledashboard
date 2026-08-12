"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Play, Square, Trash2 } from "lucide-react";
import {
  TASK_PRIORITY_LABELS,
  computeSubtaskProgress,
  type ProductivityCategory,
  type ProductivityTask,
  type TaskPriority,
} from "@/lib/productivity/types";
import { archiveTask, reopenTask, setTaskStatus, getTaskClosureSummaryAction } from "@/lib/productivity/actions";
import { startTimer } from "@/lib/productivity/timer-actions";
import { TaskCloseDialog } from "./task-close-dialog";
import { TaskDialog } from "./task-dialog";
import type { PendingSourceConfirm } from "./source-confirm-dialog";
import type { TaskClosureSummary } from "@/lib/productivity/types";

function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

const PRIORITY_DOT: Record<TaskPriority, string> = {
  low: "bg-muted-foreground",
  normal: "bg-info",
  high: "bg-warning",
  urgent: "bg-destructive",
};

function SubtaskRow({ subtask, boardId, canEdit }: { subtask: ProductivityTask; boardId: string; canEdit: boolean }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const done = subtask.status === "done";

  function toggle() {
    const fd = new FormData();
    fd.set("taskId", subtask.id);
    fd.set("boardId", boardId);
    fd.set("status", done ? "todo" : "done");
    startTransition(async () => {
      const result = await setTaskStatus(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex min-w-0 items-center gap-2 py-1 pl-8 text-sm">
      <input type="checkbox" checked={done} onChange={toggle} disabled={isPending || !canEdit} className="size-3.5 shrink-0" />
      <span className={`min-w-0 truncate ${done ? "text-muted-foreground line-through" : "text-foreground"}`}>{subtask.title}</span>
    </div>
  );
}

// Carte compacte de la vue "Ma semaine" — délibérément réduite au strict
// nécessaire (case à cocher, titre, badges, démarrer, archiver). Toute
// action secondaire (temps manuel, sous-tâches détaillées, description...)
// vit dans la pop-up TaskDialog ouverte au clic sur le titre, pas dans la
// carte elle-même (audit UX "vue de pilotage, pas vue d'édition").
export function TaskRow({
  task,
  subtasks,
  boardId,
  categories,
  activeTimerTaskId,
  canEdit,
  onLinkedClosed,
}: {
  task: ProductivityTask;
  subtasks: ProductivityTask[];
  boardId: string;
  categories: ProductivityCategory[];
  activeTimerTaskId: string | null;
  canEdit: boolean;
  onLinkedClosed?: (link: PendingSourceConfirm) => void;
}) {
  const [showSubtasks, setShowSubtasks] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [closureSummary, setClosureSummary] = useState<TaskClosureSummary | null>(null);
  const [showCloseDialog, setShowCloseDialog] = useState(false);
  const router = useRouter();

  const done = task.status === "done";
  const progress = computeSubtaskProgress(subtasks);
  const hasActiveTimer = activeTimerTaskId === task.id;

  function toggleDone() {
    if (done) {
      // Réouverture : conserve le temps déjà enregistré et l'historique de clôture.
      const fd = new FormData();
      fd.set("taskId", task.id);
      fd.set("boardId", boardId);
      startTransition(async () => {
        const result = await reopenTask(fd);
        if (result?.error) toast.error(result.error);
        else router.refresh();
      });
      return;
    }
    // Cocher une tâche ouvre la fenêtre de clôture plutôt que de la valider immédiatement (cf. section 10).
    startTransition(async () => {
      const summary = await getTaskClosureSummaryAction(task.id);
      setClosureSummary(summary);
      setShowCloseDialog(true);
    });
  }

  function handleStartTimer() {
    const fd = new FormData();
    fd.set("taskId", task.id);
    startTransition(async () => {
      const result = await startTimer(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleArchive() {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("boardId", boardId);
    startTransition(async () => {
      const result = await archiveTask(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border">
      <div className="space-y-1 p-2 pb-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <input type="checkbox" checked={done} onChange={toggleDone} disabled={isPending || !canEdit} className="size-4 shrink-0" />
          <span className={`size-1.5 shrink-0 rounded-full ${PRIORITY_DOT[task.priority]}`} title={TASK_PRIORITY_LABELS[task.priority]} />
          <button type="button" onClick={() => setShowDialog(true)} className="min-w-0 flex-1 truncate text-left">
            <span className={done ? "text-muted-foreground line-through" : "text-foreground"}>{task.title}</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pl-6 text-xs text-muted-foreground">
          {progress.total > 0 && (
            <button type="button" onClick={() => setShowSubtasks((v) => !v)} className="flex shrink-0 items-center gap-0.5">
              {showSubtasks ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
              {progress.done}/{progress.total}
            </button>
          )}
          {done && task.final_actual_seconds != null && <span className="shrink-0">{formatMinutes(Math.round(task.final_actual_seconds / 60))}</span>}
          {!done && task.estimated_minutes != null && <span className="shrink-0">{formatMinutes(task.estimated_minutes)} estimée</span>}
          {task.planned_date && (
            <span className="shrink-0">{new Date(task.planned_date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {canEdit && !done && (
              <>
                {hasActiveTimer ? (
                  <span className="flex items-center gap-1 font-medium text-accent-orange">
                    <Square className="size-3" /> En cours
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartTimer}
                    disabled={isPending || Boolean(activeTimerTaskId)}
                    className="flex items-center gap-1 hover:text-accent-orange disabled:opacity-40"
                    aria-label="Lancer le timer"
                    title={activeTimerTaskId ? "Un timer est déjà actif" : "Lancer le timer"}
                  >
                    <Play className="size-3.5" /> Démarrer
                  </button>
                )}
              </>
            )}
            {canEdit && (
              <button type="button" onClick={handleArchive} disabled={isPending} className="hover:text-destructive" aria-label="Archiver">
                <Trash2 className="size-3.5" />
              </button>
            )}
          </span>
        </div>
      </div>

      {showSubtasks && subtasks.length > 0 && (
        <div className="space-y-0.5 border-t border-border py-1">
          {subtasks.map((s) => (
            <SubtaskRow key={s.id} subtask={s} boardId={boardId} canEdit={canEdit} />
          ))}
        </div>
      )}

      {showDialog && (
        <TaskDialog
          mode="edit"
          task={task}
          subtasks={subtasks}
          boardId={boardId}
          categories={categories}
          activeTimerTaskId={activeTimerTaskId}
          canEdit={canEdit}
          open={showDialog}
          onOpenChange={setShowDialog}
        />
      )}

      {showCloseDialog && (
        <TaskCloseDialog
          taskId={task.id}
          boardId={boardId}
          taskTitle={task.title}
          summary={closureSummary}
          linkedEntityType={task.linked_entity_type}
          linkedEntityId={task.linked_entity_id}
          onLinkedClosed={onLinkedClosed}
          onClose={() => {
            setShowCloseDialog(false);
            setClosureSummary(null);
          }}
        />
      )}
    </div>
  );
}
