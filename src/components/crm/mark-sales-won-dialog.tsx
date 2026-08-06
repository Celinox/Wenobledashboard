"use client";

import { useState } from "react";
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
import { moveDealStage } from "@/lib/sales/actions";

// Remplace le glisser-déposer vers la colonne Gagné (retirée de la vue
// active du Kanban Vente — Gagné/Perdu ne vivent plus que dans l'Historique)
// : même appel serveur que le drag, déclenché par un bouton dans la fiche.
export function MarkSalesWonDialog({
  dealId,
  dealName,
  wonStageId,
  open,
  onOpenChange,
  onDone,
}: {
  dealId: string;
  dealName: string;
  wonStageId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!wonStageId) {
      toast.error("Étape « Gagné » introuvable dans la pipeline Vente.");
      return;
    }
    setSubmitting(true);
    const result = await moveDealStage({ dealId, toStageId: wonStageId, includeInStats: true });
    setSubmitting(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Affaire marquée comme gagnée.");
    onOpenChange(false);
    onDone();
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Marquer « {dealName} » comme gagnée ?</AlertDialogTitle>
          <AlertDialogDescription>
            L&apos;affaire quittera le pipeline Vente actif et apparaîtra dans l&apos;Historique.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting}>Annuler</AlertDialogCancel>
          <AlertDialogAction onClick={submit} disabled={submitting}>
            Confirmer
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
