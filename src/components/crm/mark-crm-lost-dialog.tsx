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
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LOSS_REASON_LABELS, type LossReason } from "@/lib/crm/types";
import { markCrmDealLost } from "@/lib/crm/deal-lifecycle";

// Pop-up obligatoire au passage d'une affaire CRM à Perdu (§8) : le
// commentaire devient obligatoire quand le motif est "Autre", la relance
// future est optionnelle avec sa propre date.
export function MarkCrmLostDialog({
  dealId,
  open,
  onOpenChange,
  onDone,
}: {
  dealId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<LossReason | "">("");
  const [comment, setComment] = useState("");
  const [competitor, setCompetitor] = useState("");
  const [canReopen, setCanReopen] = useState(false);
  const [reopenAt, setReopenAt] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const commentRequired = reason === "other";

  function reset() {
    setReason("");
    setComment("");
    setCompetitor("");
    setCanReopen(false);
    setReopenAt("");
  }

  async function submit() {
    if (!reason) {
      toast.error("Sélectionne un motif de perte.");
      return;
    }
    if (commentRequired && !comment.trim()) {
      toast.error("Un commentaire est obligatoire lorsque le motif est « Autre ».");
      return;
    }
    setSubmitting(true);
    const result = await markCrmDealLost({
      dealId,
      reason,
      comment,
      competitor: competitor || undefined,
      canReopen,
      reopenAt: canReopen ? reopenAt || undefined : undefined,
    });
    setSubmitting(false);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Affaire marquée comme perdue dans le CRM.");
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
            L&apos;affaire quittera le pipeline CRM actif et apparaîtra dans l&apos;Historique. Rien
            n&apos;est supprimé : réunions, e-mails et tâches restent liés.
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

          <div className="space-y-1.5">
            <Label>Concurrent éventuel</Label>
            <Input value={competitor} onChange={(e) => setCompetitor(e.target.value)} placeholder="Nom du concurrent" />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4"
              checked={canReopen}
              onChange={(e) => setCanReopen(e.target.checked)}
            />
            Relance future possible
          </label>

          {canReopen && (
            <div className="space-y-1.5">
              <Label>Date de relance</Label>
              <Input type="date" value={reopenAt} onChange={(e) => setReopenAt(e.target.value)} />
            </div>
          )}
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
