"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { closeTask } from "@/lib/productivity/actions";
import type { ProductivitySourceType } from "@/lib/productivity/links";
import type { TaskClosureSummary } from "@/lib/productivity/types";

const ADJUSTMENT_REASONS = ["Pause oubliée", "Timer arrêté trop tard", "Travail effectué sans timer", "Mauvaise tâche sélectionnée", "Correction manuelle"];

function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

export function TaskCloseDialog({
  taskId,
  boardId,
  taskTitle,
  summary,
  linkedEntityType,
  linkedEntityId,
  onClose,
  onLinkedClosed,
}: {
  taskId: string;
  boardId: string;
  taskTitle: string;
  summary: TaskClosureSummary | null;
  linkedEntityType?: string | null;
  linkedEntityId?: string | null;
  onClose: () => void;
  onLinkedClosed?: (link: { linkedEntityType: ProductivitySourceType; linkedEntityId: string }) => void;
}) {
  const [finalMinutes, setFinalMinutes] = useState("0");
  const [reason, setReason] = useState("");
  const [showAdjust, setShowAdjust] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (summary) setFinalMinutes(String(Math.round(summary.calculatedSeconds / 60)));
  }, [summary]);

  const isLinkedToSource = linkedEntityType === "internal_task" || linkedEntityType === "client_project_task";

  if (!summary) return null;

  const calculatedMinutes = Math.round(summary.calculatedSeconds / 60);
  const finalMinutesNum = Number(finalMinutes) || 0;
  const adjusted = finalMinutesNum !== calculatedMinutes;
  const hasOpenSubtasks = summary.openSubtasksCount > 0;

  function submit(cascadeSubtasks: boolean) {
    const fd = new FormData();
    fd.set("taskId", taskId);
    fd.set("boardId", boardId);
    fd.set("finalSeconds", String(finalMinutesNum * 60));
    if (adjusted && reason) fd.set("reason", reason);
    fd.set("cascadeSubtasks", cascadeSubtasks ? "true" : "false");
    startTransition(async () => {
      const result = await closeTask(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Tâche finalisée.");
        // closeTask() revalide la liste de tâches côté serveur, ce qui démonte cette ligne
        // (et ce dialogue) dès que l'action résout. La confirmation "marquer la tâche source
        // terminée ?" est donc déléguée au board via onLinkedClosed, pour survivre au démontage.
        if (isLinkedToSource && linkedEntityType && linkedEntityId && onLinkedClosed) {
          onLinkedClosed({ linkedEntityType: linkedEntityType as ProductivitySourceType, linkedEntityId });
        }
        onClose();
      }
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Finaliser la tâche</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <p className="font-medium text-foreground">{taskTitle}</p>

          <div className="space-y-1.5 rounded-lg border border-border p-3 text-muted-foreground">
            {summary.estimatedSeconds != null && (
              <div className="flex justify-between">
                <span>Temps estimé</span>
                <span className="text-foreground">{formatDuration(summary.estimatedSeconds)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Temps enregistré ({summary.sessionsCount} session{summary.sessionsCount > 1 ? "s" : ""})</span>
              <span className="text-foreground">{formatDuration(summary.calculatedSeconds)}</span>
            </div>
            {summary.pausedSeconds > 0 && (
              <div className="flex justify-between">
                <span>Pauses</span>
                <span className="text-foreground">{formatDuration(summary.pausedSeconds)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-1.5 font-medium">
              <span className="text-foreground">Temps de travail retenu</span>
              <span className="text-accent-orange">{formatDuration(finalMinutesNum * 60)}</span>
            </div>
          </div>

          <div>
            <button type="button" onClick={() => setShowAdjust((v) => !v)} className="text-xs font-medium text-accent-orange underline">
              Besoin d&apos;ajuster le temps ?
            </button>
            {showAdjust && (
              <div className="mt-2 space-y-2 rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">
                  Tu peux corriger le temps si tu as oublié de mettre le timer en pause, si tu l&apos;as arrêté trop tard ou si une partie du travail n&apos;a pas été
                  enregistrée.
                </p>
                <div>
                  <Label htmlFor="final-minutes" className="text-xs">
                    Temps final retenu (minutes)
                  </Label>
                  <Input id="final-minutes" type="number" min={0} value={finalMinutes} onChange={(e) => setFinalMinutes(e.target.value)} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => setFinalMinutes(String(calculatedMinutes))} className="rounded-full border border-border px-2 py-0.5 text-xs">
                    Temps calculé
                  </button>
                  <button type="button" onClick={() => setFinalMinutes(String(calculatedMinutes + 15))} className="rounded-full border border-border px-2 py-0.5 text-xs">
                    +15 min
                  </button>
                  <button
                    type="button"
                    onClick={() => setFinalMinutes(String(Math.max(0, calculatedMinutes - 15)))}
                    className="rounded-full border border-border px-2 py-0.5 text-xs"
                  >
                    -15 min
                  </button>
                  <button type="button" onClick={() => setFinalMinutes("0")} className="rounded-full border border-border px-2 py-0.5 text-xs">
                    Terminer sans temps
                  </button>
                </div>
                {adjusted && (
                  <div>
                    <Label className="text-xs">Raison de l&apos;ajustement (facultatif)</Label>
                    <select value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                      <option value="">—</option>
                      {ADJUSTMENT_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {hasOpenSubtasks && (
            <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
              {summary.openSubtasksCount} sous-tâche{summary.openSubtasksCount > 1 ? "s" : ""} encore ouverte{summary.openSubtasksCount > 1 ? "s" : ""}. Tu peux
              terminer uniquement la tâche principale ou les clore également.
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Annuler
          </Button>
          {hasOpenSubtasks ? (
            <>
              <Button variant="outline" onClick={() => submit(false)} disabled={isPending}>
                Uniquement cette tâche
              </Button>
              <Button onClick={() => submit(true)} disabled={isPending}>
                Terminer aussi les sous-tâches
              </Button>
            </>
          ) : (
            <Button onClick={() => submit(false)} disabled={isPending}>
              Valider et terminer
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
