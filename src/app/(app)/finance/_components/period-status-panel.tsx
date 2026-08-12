"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { validatePeriod, reopenPeriod } from "@/lib/finance/period-actions";
import { PERIOD_DISPLAY_STATUS_LABELS, type PeriodDisplayStatus } from "@/lib/finance/periods";

const STATUS_STYLES: Record<PeriodDisplayStatus, string> = {
  to_prepare: "border-border text-muted-foreground",
  to_validate: "border-accent-orange/40 bg-accent-orange/10 text-accent-orange",
  validated: "border-success/40 bg-success/10 text-success",
  reopened: "border-warning/40 bg-warning/10 text-warning",
};

// Bandeau de clôture mensuelle — statut dérivé (jamais un simple libellé
// figé), boutons Valider/Réouvrir réservés owner/admin côté serveur
// (requireFinanceAdmin dans period-actions.ts, ce composant se contente de
// ne pas les afficher pour les autres rôles).
export function PeriodStatusPanel({
  month,
  displayStatus,
  canManage,
  needsReviewCount,
}: {
  month: string; // "YYYY-MM"
  displayStatus: PeriodDisplayStatus;
  canManage: boolean;
  needsReviewCount: number;
}) {
  const [validateOpen, setValidateOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function confirmValidate() {
    const fd = new FormData();
    fd.set("month", month);
    startTransition(async () => {
      const result = await validatePeriod(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`${month} clôturé — figures gelées.`);
      setValidateOpen(false);
      router.refresh();
    });
  }

  function confirmReopen() {
    if (!reason.trim()) {
      toast.error("Le motif est obligatoire.");
      return;
    }
    const fd = new FormData();
    fd.set("month", month);
    fd.set("reason", reason);
    startTransition(async () => {
      const result = await reopenPeriod(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`${month} réouvert.`);
      setReopenOpen(false);
      setReason("");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded-full border px-2.5 py-1 text-xs font-medium ${STATUS_STYLES[displayStatus]}`}>{PERIOD_DISPLAY_STATUS_LABELS[displayStatus]}</span>

      {canManage && displayStatus !== "validated" && (
        <Button size="sm" variant="outline" onClick={() => setValidateOpen(true)}>
          Valider ce mois
        </Button>
      )}
      {canManage && displayStatus === "validated" && (
        <Button size="sm" variant="outline" onClick={() => setReopenOpen(true)}>
          Réouvrir
        </Button>
      )}

      <AlertDialog open={validateOpen} onOpenChange={(next) => !isPending && setValidateOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clôturer {month} ?</AlertDialogTitle>
            <AlertDialogDescription>
              {needsReviewCount > 0 ? (
                <span className="text-destructive">{needsReviewCount} transaction(s) de ce mois sont encore à valider — clôture impossible tant qu'elles ne sont pas traitées.</span>
              ) : (
                "Les figures du mois (CA, charges, EBITDA) sont figées définitivement dans un snapshot. Une réouverture ultérieure sera possible mais tracée et motivée."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={isPending || needsReviewCount > 0} onClick={confirmValidate}>
              {isPending ? "Clôture…" : "Clôturer"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={reopenOpen} onOpenChange={(next) => !isPending && setReopenOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Réouvrir {month} ?</AlertDialogTitle>
            <AlertDialogDescription>Motif obligatoire — tracé dans l'audit du module Finance.</AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex. transaction bancaire tardive à intégrer" rows={3} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={isPending || !reason.trim()} onClick={confirmReopen}>
              {isPending ? "Réouverture…" : "Réouvrir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
