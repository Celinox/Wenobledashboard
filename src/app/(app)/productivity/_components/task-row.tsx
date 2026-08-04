"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Play, Plus, Square, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  TASK_PRIORITY_LABELS,
  computeSubtaskProgress,
  type ProductivityCategory,
  type ProductivityTask,
  type TaskPriority,
} from "@/lib/productivity/types";
import { archiveTask, createSubtask, getTaskClosureSummaryAction, reopenTask, setTaskPriority, setTaskStatus, updateTask } from "@/lib/productivity/actions";
import { addManualTime, startTimer } from "@/lib/productivity/timer-actions";
import { TaskCloseDialog } from "./task-close-dialog";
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
    <div className="flex items-center gap-2 py-1 pl-8 text-sm">
      <input type="checkbox" checked={done} onChange={toggle} disabled={isPending || !canEdit} className="size-3.5" />
      <span className={done ? "text-muted-foreground line-through" : "text-foreground"}>{subtask.title}</span>
    </div>
  );
}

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
  const [expanded, setExpanded] = useState(false);
  const [showSubtasks, setShowSubtasks] = useState(true);
  const [newSubtask, setNewSubtask] = useState("");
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

  function changePriority(priority: string) {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("boardId", boardId);
    fd.set("priority", priority);
    startTransition(async () => {
      const result = await setTaskPriority(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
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

  function addSubtask() {
    const title = newSubtask.trim();
    if (!title) return;
    const fd = new FormData();
    fd.set("parentTaskId", task.id);
    fd.set("boardId", boardId);
    fd.set("title", title);
    setNewSubtask("");
    startTransition(async () => {
      const result = await createSubtask(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function saveDetails(formData: FormData) {
    formData.set("taskId", task.id);
    formData.set("boardId", boardId);
    startTransition(async () => {
      const result = await updateTask(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Tâche mise à jour.");
        router.refresh();
      }
    });
  }

  function addManual(minutes: number) {
    const fd = new FormData();
    fd.set("taskId", task.id);
    fd.set("date", new Date().toISOString().slice(0, 10));
    fd.set("minutes", String(minutes));
    startTransition(async () => {
      const result = await addManualTime(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Temps ajouté.");
        router.refresh();
      }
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
      <div className="flex items-center gap-2 p-2.5">
        <input type="checkbox" checked={done} onChange={toggleDone} disabled={isPending || !canEdit} className="size-4 shrink-0" />
        <span className={`size-1.5 shrink-0 rounded-full ${PRIORITY_DOT[task.priority]}`} title={TASK_PRIORITY_LABELS[task.priority]} />
        <button type="button" onClick={() => setExpanded((v) => !v)} className="min-w-0 flex-1 truncate text-left">
          <span className={done ? "text-muted-foreground line-through" : "text-foreground"}>{task.title}</span>
        </button>
        {progress.total > 0 && (
          <button type="button" onClick={() => setShowSubtasks((v) => !v)} className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            {showSubtasks ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            {progress.done}/{progress.total}
          </button>
        )}
        {done && task.final_actual_seconds != null && (
          <span className="shrink-0 text-xs text-muted-foreground">{formatMinutes(Math.round(task.final_actual_seconds / 60))}</span>
        )}
        {!done && task.estimated_minutes != null && <span className="shrink-0 text-xs text-muted-foreground">Est. {formatMinutes(task.estimated_minutes)}</span>}
        {task.planned_date && (
          <span className="shrink-0 text-xs text-muted-foreground">{new Date(task.planned_date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
        )}
        {canEdit && !done && (
          <>
            {hasActiveTimer ? (
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-accent-orange">
                <Square className="size-3" /> En cours
              </span>
            ) : (
              <button
                type="button"
                onClick={handleStartTimer}
                disabled={isPending || Boolean(activeTimerTaskId)}
                className="shrink-0 text-muted-foreground hover:text-accent-orange disabled:opacity-40"
                aria-label="Lancer le timer"
                title={activeTimerTaskId ? "Un timer est déjà actif" : "Lancer le timer"}
              >
                <Play className="size-4" />
              </button>
            )}
          </>
        )}
        {canEdit && (
          <button type="button" onClick={handleArchive} disabled={isPending} className="shrink-0 text-muted-foreground hover:text-destructive" aria-label="Archiver">
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>

      {showSubtasks && subtasks.length > 0 && (
        <div className="border-t border-border">
          {subtasks.map((s) => (
            <SubtaskRow key={s.id} subtask={s} boardId={boardId} canEdit={canEdit} />
          ))}
        </div>
      )}

      {canEdit && expanded && (
        <div className="space-y-2 border-t border-border p-3">
          <form action={saveDetails} className="space-y-2">
            <Textarea name="description" placeholder="Description" defaultValue={task.description ?? ""} rows={2} />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Input name="plannedDate" type="date" defaultValue={task.planned_date ?? ""} />
              <Input name="dueDate" type="date" placeholder="Deadline" defaultValue={task.due_date ?? ""} />
              <Input name="estimatedMinutes" type="number" placeholder="Estimation (min)" defaultValue={task.estimated_minutes ?? ""} />
              <Select defaultValue={task.priority} onValueChange={(v) => v && changePriority(v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Priorité">{(v: string | null) => TASK_PRIORITY_LABELS[(v as TaskPriority) ?? task.priority]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_PRIORITY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {categories.length > 0 && (
              <select name="categoryId" defaultValue={task.category_id ?? ""} className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                <option value="">Sans catégorie</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <Textarea name="notes" placeholder="Notes" defaultValue={task.notes ?? ""} rows={2} />
            <button type="submit" disabled={isPending} className="rounded-lg bg-accent-orange px-3 py-1.5 text-sm font-medium text-white">
              Enregistrer
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Ajouter du temps travaillé :</span>
            {[15, 30, 45, 60].map((m) => (
              <button key={m} type="button" onClick={() => addManual(m)} disabled={isPending} className="rounded-full border border-border px-2 py-0.5 text-xs">
                {m < 60 ? `${m} min` : "1 h"}
              </button>
            ))}
          </div>

          <div className="flex gap-2 pt-1">
            <Input
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSubtask();
                }
              }}
              placeholder="Ajouter une sous-tâche…"
            />
            <button type="button" onClick={addSubtask} className="shrink-0 rounded-lg border border-border px-2">
              <Plus className="size-4" />
            </button>
          </div>
        </div>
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
