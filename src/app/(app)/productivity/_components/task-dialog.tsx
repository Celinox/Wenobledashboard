"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Play, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/lib/productivity/types";
import type { ProductivityCategory, ProductivityTask, TaskPriority } from "@/lib/productivity/types";
import { createSubtask, createTask, setTaskStatus, updateTask } from "@/lib/productivity/actions";
import { addManualTime, startTimer } from "@/lib/productivity/timer-actions";

function formatMinutes(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

// Section "Suivi du temps" — estimation, temps réellement enregistré, ajout
// manuel et démarrage du timer. Le pilotage pause/reprise/arrêt d'un timer
// déjà lancé reste dans la barre persistante (TimerBar) : cette pop-up ne
// duplique pas cette logique, elle se contente de refléter l'état et de
// permettre le démarrage (§ audit UX Ma semaine).
function TimeTrackingSection({
  task,
  activeTimerTaskId,
  canEdit,
}: {
  task: ProductivityTask;
  activeTimerTaskId?: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const done = task.status === "done";
  const hasActiveTimer = activeTimerTaskId === task.id;

  function handleStartTimer() {
    const fd = new FormData();
    fd.set("taskId", task.id);
    startTransition(async () => {
      const result = await startTimer(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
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

  return (
    <section className="space-y-2 rounded-lg border border-border p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suivi du temps</p>
      <div className="flex flex-wrap gap-4 text-sm">
        {task.estimated_minutes != null && (
          <p>
            <span className="text-muted-foreground">Estimé : </span>
            <span className="text-foreground">{formatMinutes(task.estimated_minutes)}</span>
          </p>
        )}
        {done && task.final_actual_seconds != null && (
          <p>
            <span className="text-muted-foreground">Temps réel : </span>
            <span className="text-foreground">{formatMinutes(Math.round(task.final_actual_seconds / 60))}</span>
          </p>
        )}
      </div>
      {hasActiveTimer ? (
        <p className="text-xs text-accent-orange">Un timer est actuellement actif sur cette tâche — gère-le depuis la barre en haut de page.</p>
      ) : (
        canEdit &&
        !done && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" variant="outline" size="sm" onClick={handleStartTimer} disabled={isPending || Boolean(activeTimerTaskId)} className="gap-1.5">
              <Play className="size-3.5" /> Démarrer
            </Button>
            <span className="text-xs text-muted-foreground">ou ajouter :</span>
            {[15, 30, 45, 60].map((m) => (
              <button key={m} type="button" onClick={() => addManual(m)} disabled={isPending} className="rounded-full border border-border px-2 py-0.5 text-xs">
                {m < 60 ? `${m} min` : "1 h"}
              </button>
            ))}
          </div>
        )
      )}
    </section>
  );
}

// Section "Sous-tâches" — liste + ajout, déplacée ici depuis la carte de la
// vue semaine pour garder celle-ci compacte (§ audit UX Ma semaine).
function SubtasksSection({ task, subtasks, boardId, canEdit }: { task: ProductivityTask; subtasks: ProductivityTask[]; boardId: string; canEdit: boolean }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [newSubtask, setNewSubtask] = useState("");

  function toggle(subtask: ProductivityTask) {
    const fd = new FormData();
    fd.set("taskId", subtask.id);
    fd.set("boardId", boardId);
    fd.set("status", subtask.status === "done" ? "todo" : "done");
    startTransition(async () => {
      const result = await setTaskStatus(fd);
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

  return (
    <section className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sous-tâches</p>
      {subtasks.length > 0 && (
        <div className="space-y-1 rounded-lg border border-border p-2">
          {subtasks.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={s.status === "done"} onChange={() => toggle(s)} disabled={isPending || !canEdit} className="size-3.5" />
              <span className={s.status === "done" ? "text-muted-foreground line-through" : "text-foreground"}>{s.title}</span>
            </label>
          ))}
        </div>
      )}
      {canEdit && (
        <div className="flex gap-2">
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
            className="h-8 text-sm"
          />
          <button type="button" onClick={addSubtask} disabled={isPending} className="shrink-0 rounded-lg border border-border px-2">
            <Plus className="size-4" />
          </button>
        </div>
      )}
    </section>
  );
}

// Pop-up unique de tâche — création ET édition, appelée depuis Ma semaine
// (ligne de tâche, "+ ajouter une tâche" d'un jour) et, dans une tranche
// suivante, depuis le Calendrier (§19 : un seul composant plutôt que
// plusieurs formulaires qui divergent). Remplace le petit panneau intégré
// dans la carte, trop étroit dans une colonne de 120px de large.
export function TaskDialog({
  mode,
  boardId,
  categories,
  task,
  subtasks,
  activeTimerTaskId,
  canEdit = true,
  defaultDate,
  defaultStartTime,
  defaultCalendarSync,
  open,
  onOpenChange,
  onSuccess,
}: {
  mode: "create" | "edit";
  boardId: string;
  categories: ProductivityCategory[];
  task?: ProductivityTask;
  subtasks?: ProductivityTask[];
  activeTimerTaskId?: string | null;
  canEdit?: boolean;
  defaultDate?: string | null;
  defaultStartTime?: string | null;
  defaultCalendarSync?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (taskId?: string) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [calendarSync, setCalendarSync] = useState(task?.calendar_sync_enabled ?? defaultCalendarSync ?? false);
  const [showOrganization, setShowOrganization] = useState(false);

  function submit(formData: FormData) {
    formData.set("boardId", boardId);
    formData.set("calendarSyncEnabled", String(calendarSync));
    if (mode === "edit" && task) formData.set("taskId", task.id);

    startTransition(async () => {
      const result = mode === "edit" ? await updateTask(formData) : await createTask(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(mode === "edit" ? "Tâche mise à jour." : "Tâche créée.");
      router.refresh();
      onSuccess?.("taskId" in result ? (result.taskId as string) : undefined);
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{mode === "edit" ? task?.title || "Tâche" : "Nouvelle tâche"}</DialogTitle>
          {mode === "edit" && task && <p className="text-xs text-muted-foreground">{TASK_STATUS_LABELS[task.status]}</p>}
        </DialogHeader>

        <form action={submit} className="contents">
          <div className="space-y-5">
            <section className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Informations principales</p>
              <Input name="title" placeholder="Titre de la tâche" defaultValue={task?.title ?? ""} required autoFocus />
              <Textarea name="description" placeholder="Description" defaultValue={task?.description ?? ""} rows={3} />
              <Select name="priority" defaultValue={task?.priority ?? "normal"}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Priorité">
                    {(v: string | null) => TASK_PRIORITY_LABELS[(v as TaskPriority) ?? "normal"]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TASK_PRIORITY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </section>

            {mode === "edit" && task && (
              <TimeTrackingSection task={task} activeTimerTaskId={activeTimerTaskId} canEdit={canEdit} />
            )}

            <section className="space-y-2 rounded-lg border border-border p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Planification</p>
              <div className="grid grid-cols-2 gap-2">
                <Input name="plannedDate" type="date" defaultValue={task?.planned_date ?? defaultDate ?? ""} />
                <Input name="dueDate" type="date" placeholder="Deadline" defaultValue={task?.due_date ?? ""} />
              </div>
              <label className="flex items-center gap-2 text-sm text-foreground">
                <input type="checkbox" checked={calendarSync} onChange={(e) => setCalendarSync(e.target.checked)} className="size-3.5" />
                Ajouter au calendrier
              </label>
              {calendarSync && (
                <div className="grid grid-cols-2 gap-2 rounded-md bg-accent-orange/5 p-2">
                  <Input name="plannedTime" type="time" defaultValue={task?.planned_time?.slice(0, 5) ?? defaultStartTime ?? ""} />
                  <Input name="estimatedMinutes" type="number" min={5} step={5} placeholder="Durée (min)" defaultValue={task?.estimated_minutes ?? 30} />
                </div>
              )}
            </section>

            <section className="space-y-2">
              <button
                type="button"
                onClick={() => setShowOrganization((v) => !v)}
                className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                {showOrganization ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                Organisation
              </button>
              {showOrganization && (
                <div className="space-y-2">
                  {categories.length > 0 && (
                    <select name="categoryId" defaultValue={task?.category_id ?? ""} className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                      <option value="">Sans catégorie</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <Input name="estimatedMinutes" type="number" placeholder="Estimation globale (min)" defaultValue={!calendarSync ? (task?.estimated_minutes ?? "") : undefined} disabled={calendarSync} />
                  <Textarea name="notes" placeholder="Notes" defaultValue={task?.notes ?? ""} rows={2} />
                </div>
              )}
            </section>

            {mode === "edit" && task && (
              <SubtasksSection task={task} subtasks={subtasks ?? []} boardId={boardId} canEdit={canEdit} />
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" disabled={isPending} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={isPending} className="min-w-28">
              {isPending ? "Enregistrement…" : mode === "edit" ? "Enregistrer" : "Créer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
