"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { finalizeSourceTask, type ProductivitySourceType } from "@/lib/productivity/links";

export type PendingSourceConfirm = {
  linkedEntityType: ProductivitySourceType;
  linkedEntityId: string;
};

/**
 * Rendu au niveau du board (pas dans TaskRow) : closeTask() revalide la liste
 * des tâches dès qu'il résout, ce qui démonte la ligne — et donc tout dialogue
 * qu'elle contiendrait — avant que l'utilisateur ait pu répondre. En le
 * gardant hors de la ligne, la confirmation Oui/Non/Plus tard survit à ce
 * démontage.
 */
export function SourceConfirmDialog({ pending, onDone }: { pending: PendingSourceConfirm | null; onDone: () => void }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  if (!pending) return null;

  function finalize(shouldFinalize: boolean) {
    if (!shouldFinalize) {
      onDone();
      return;
    }
    const fd = new FormData();
    fd.set("sourceType", pending!.linkedEntityType);
    fd.set("sourceId", pending!.linkedEntityId);
    startTransition(async () => {
      const result = await finalizeSourceTask(fd);
      if (result?.error) toast.error(result.error);
      else toast.success("Tâche source marquée comme terminée.");
      router.refresh();
      onDone();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onDone()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Souhaites-tu également marquer la tâche projet comme terminée ?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Cette entrée Productivity est liée à une tâche projet. La terminer ici ne ferme pas automatiquement la tâche source.</p>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => finalize(false)} disabled={isPending}>
            Plus tard
          </Button>
          <Button variant="outline" onClick={() => finalize(false)} disabled={isPending}>
            Non
          </Button>
          <Button onClick={() => finalize(true)} disabled={isPending}>
            Oui
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
