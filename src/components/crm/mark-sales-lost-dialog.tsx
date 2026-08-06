"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LOSS_REASON_LABELS, type LossReason } from "@/lib/crm/types";
import { moveDealStage } from "@/lib/sales/actions";

// Remplace le glisser-déposer vers la colonne Perdu (retirée de la vue
// active du Kanban Vente) : même appel serveur que le drag (motif de perte
// obligatoire), déclenché par un bouton dans la fiche.
export function MarkSalesLostDialog({
  dealId,
  lostStageId,
  open,
  onOpenChange,
  onDone,
}: {
  dealId: string;
  lostStageId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<LossReason | "">("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const commentRequired = reason === "other";

  function reset() {
    setReason("");
    setComment("");
  }

  async function submit() {
    if (!lostStageId) {
      toast.error("Étape « Perdu » introuvable dans la pipeline Vente.");
      return;
    }
    if (!reason) {
      toast.error("Sélectionne un motif de perte.");
      return;
    }
    if (commentRequired && !comment.trim()) {
      toast.error("Un commentaire est obligatoire lorsque le motif est « Autre ».");
      return;
    }
    setSubmitting(true);
    const result = await moveDealStage({
      dealId,
      toStageId: lostStageId,
      includeInStats: true,
      lossReason: reason,
      lossComment: comment,
    });
    setSubmitting(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Affaire marquée comme perdue.");
    reset();
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Marquer cette affaire comme perdue</DialogTitle>
          <DialogDescription>
            L&apos;affaire quittera le pipeline Vente actif et apparaîtra dans l&apos;Historique.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Raison de perte</Label>
            <Select value={reason || undefined} onValueChange={(v) => setReason(v as LossReason)}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir un motif">
                  {(value: string | null) =>
                    (value && LOSS_REASON_LABELS[value as LossReason]) || "Choisir un motif"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(LOSS_REASON_LABELS) as [LossReason, string][]).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>
              Commentaire {commentRequired && <span className="text-destructive">(obligatoire)</span>}
            </Label>
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Détails sur la perte…"
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={submitting || !reason}>
            Marquer comme perdue
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
