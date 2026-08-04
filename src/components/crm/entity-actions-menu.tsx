"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { MoreHorizontal, Archive, ArchiveRestore, Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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

type ActionResult = { error?: string } | void;

// Menu d'actions secondaires (archiver / dupliquer / supprimer), volontairement
// tenu à l'écart des actions fréquentes (fermeture, retour, enregistrement) pour
// éviter toute suppression accidentelle.
export function EntityActionsMenu({
  deleteTitle,
  deleteDescription = "Cette action est irréversible et peut affecter les affaires, tâches, notes ou activités associées.",
  isArchived = false,
  archiveLabel,
  unarchiveLabel,
  duplicateLabel,
  onArchive,
  onDuplicate,
  onDelete,
  deleteDisabledReason,
}: {
  deleteTitle: string;
  deleteDescription?: string;
  isArchived?: boolean;
  archiveLabel?: string;
  unarchiveLabel?: string;
  duplicateLabel?: string;
  onArchive?: (archived: boolean) => Promise<ActionResult>;
  onDuplicate?: () => Promise<ActionResult>;
  onDelete: () => Promise<ActionResult>;
  deleteDisabledReason?: string;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleArchive() {
    if (!onArchive) return;
    startTransition(async () => {
      const result = await onArchive(!isArchived);
      if (result?.error) toast.error(result.error);
      else toast.success(isArchived ? "Désarchivé" : "Archivé");
    });
  }

  function handleDuplicate() {
    if (!onDuplicate) return;
    startTransition(async () => {
      const result = await onDuplicate();
      if (result?.error) toast.error(result.error);
      else toast.success("Dupliqué");
    });
  }

  function handleDelete() {
    startTransition(async () => {
      const result = await onDelete();
      if (result?.error) {
        toast.error(result.error);
        setConfirmOpen(false);
        return;
      }
      setConfirmOpen(false);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" title="Plus d'actions">
              <MoreHorizontal className="size-4" />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="w-56">
          {onArchive && (
            <DropdownMenuItem onClick={handleArchive} disabled={isPending}>
              {isArchived ? (
                <ArchiveRestore className="size-4" />
              ) : (
                <Archive className="size-4" />
              )}
              {isArchived ? unarchiveLabel : archiveLabel}
            </DropdownMenuItem>
          )}
          {onDuplicate && (
            <DropdownMenuItem onClick={handleDuplicate} disabled={isPending}>
              <Copy className="size-4" />
              {duplicateLabel}
            </DropdownMenuItem>
          )}
          {(onArchive || onDuplicate) && <DropdownMenuSeparator />}
          <DropdownMenuItem
            variant="destructive"
            disabled={Boolean(deleteDisabledReason)}
            title={deleteDisabledReason}
            onClick={() => !deleteDisabledReason && setConfirmOpen(true)}
          >
            <Trash2 className="size-4" />
            Supprimer
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{deleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>{deleteDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={isPending}>
              Supprimer définitivement
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
