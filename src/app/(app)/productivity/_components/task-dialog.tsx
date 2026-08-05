"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from "@/lib/productivity/types";
import type { ProductivityCategory, ProductivityTask, TaskPriority } from "@/lib/productivity/types";
import { createTask, updateTask } from "@/lib/productivity/actions";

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
