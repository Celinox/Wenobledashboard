"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LOSS_REASON_LABELS, type LossReason } from "@/lib/crm/types";

export type PendingMove = {
  dealId: string;
  dealName: string;
  fromStageName: string;
  toStageId: string;
  toStageName: string;
};

export function StageConfirmDialog({
  pendingMove,
  onCancel,
  onResolve,
}: {
  pendingMove: PendingMove | null;
  onCancel: () => void;
  onResolve: (includeInStats: boolean, extra?: { lossReason: LossReason; lossComment: string }) => void;
}) {
  const [lossReason, setLossReason] = useState<LossReason | "">("");
  const [lossComment, setLossComment] = useState("");

  if (!pendingMove) return null;
  const isLoss = pendingMove.toStageName === "Perdu";
  const canProceed = !isLoss || lossReason !== "";

  function reset() {
    setLossReason("");
    setLossComment("");
  }

  function handleResolve(includeInStats: boolean) {
    if (isLoss && lossReason === "") return;
    onResolve(
      includeInStats,
      isLoss ? { lossReason: lossReason as LossReason, lossComment } : undefined
    );
    reset();
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          reset();
          onCancel();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Déplacer « {pendingMove.dealName} » vers {pendingMove.toStageName} ?
          </DialogTitle>
          <DialogDescription>
            {pendingMove.fromStageName} → {pendingMove.toStageName} est une transition
            statistiquement significative. Choisis comment ce déplacement doit être comptabilisé.
          </DialogDescription>
        </DialogHeader>

        {isLoss && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Motif de perte</Label>
              <Select
                value={lossReason || undefined}
                onValueChange={(v) => setLossReason((v as LossReason) ?? "")}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choisir un motif">
                    {(value: string | null) =>
                      value ? LOSS_REASON_LABELS[value as LossReason] : "Choisir un motif"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(LOSS_REASON_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Commentaire (optionnel)</Label>
              <Textarea
                value={lossComment}
                onChange={(e) => setLossComment(e.target.value)}
                rows={2}
                placeholder="Précisions sur la perte..."
              />
            </div>
          </div>
        )}

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button className="w-full" disabled={!canProceed} onClick={() => handleResolve(true)}>
            Confirmer et intégrer aux statistiques
          </Button>
          <Button
            className="w-full"
            variant="outline"
            disabled={!canProceed}
            onClick={() => handleResolve(false)}
          >
            Déplacer sans intégrer aux statistiques
          </Button>
          <Button
            className="w-full"
            variant="ghost"
            onClick={() => {
              reset();
              onCancel();
            }}
          >
            Annuler
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
