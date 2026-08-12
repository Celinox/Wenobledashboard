"use client";

import { useEffect, useState, useTransition } from "react";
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
import { Input } from "@/components/ui/input";
import { getResetPreview, resetSyncedTransactions, type ResetPreview } from "@/lib/finance/reset-actions";

const CONFIRMATION_PHRASE = "RÉINITIALISER";

// Action destructive réservée owner/admin (requireFinanceAdmin côté
// serveur) — supprime UNIQUEMENT les transactions synchronisées depuis
// Qonto (jamais manuelles), jamais les règles ni les catégories, puis
// relance une synchronisation propre. Rien n'est jamais supprimé côté
// Qonto lui-même.
export function ResetTransactionsPanel() {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<ResetPreview | null>(null);
  const [confirmationText, setConfirmationText] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    getResetPreview().then(setPreview);
  }, [open]);

  function confirm() {
    if (confirmationText !== CONFIRMATION_PHRASE) {
      toast.error(`Tape exactement « ${CONFIRMATION_PHRASE} » pour confirmer.`);
      return;
    }
    const fd = new FormData();
    fd.set("confirmation", confirmationText);
    startTransition(async () => {
      const result = await resetSyncedTransactions(fd);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.deletedCount} transaction(s) Qonto réinitialisée(s) et resynchronisée(s).`);
      setOpen(false);
      setConfirmationText("");
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
      <h2 className="font-medium text-destructive">Zone dangereuse</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Réinitialise uniquement les transactions synchronisées depuis Qonto (données locales réimportables) — jamais rien côté Qonto, jamais les transactions
        manuelles, jamais les règles de classification.
      </p>
      <Button variant="destructive" size="sm" className="mt-3" onClick={() => setOpen(true)}>
        Réinitialiser les transactions synchronisées
      </Button>

      <AlertDialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Réinitialiser les transactions synchronisées ?</AlertDialogTitle>
            <AlertDialogDescription>
              {preview ? (
                <>
                  <span className="block">{preview.qontoCount} transaction(s) Qonto seront supprimées puis resynchronisées.</span>
                  <span className="block">{preview.manualCount} transaction(s) manuelle(s) seront conservées.</span>
                  {preview.closedMonthsAffected > 0 && (
                    <span className="mt-1 block text-warning">{preview.closedMonthsAffected} mois clôturé(s) pourraient être affectés.</span>
                  )}
                  <span className="mt-2 block text-xs">
                    Les pièces jointes et l&apos;historique de classification liés à ces transactions Qonto seront perdus (ils seront recréés à l&apos;identique par
                    la resynchronisation). Les règles de classification et les catégories sont conservées.
                  </span>
                </>
              ) : (
                "Calcul du récapitulatif…"
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-1.5">
            <label className="text-xs text-muted-foreground">
              Tape <span className="font-mono font-semibold">{CONFIRMATION_PHRASE}</span> pour confirmer
            </label>
            <Input value={confirmationText} onChange={(e) => setConfirmationText(e.target.value)} autoComplete="off" />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={isPending || confirmationText !== CONFIRMATION_PHRASE} onClick={confirm}>
              {isPending ? "Réinitialisation…" : "Réinitialiser"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
