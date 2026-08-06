"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

// Barre d'actions groupées (§29) : flottante en bas de l'écran, apparaît
// dès qu'au moins une ligne est sélectionnée. Les actions destructives
// doivent gérer leur propre confirmation (AlertDialog) avant d'appeler leur
// Server Action — cette barre ne fait qu'orchestrer l'affichage.
export function BulkActionBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  if (count === 0) return null;

  return (
    <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-lg border border-border bg-popover px-4 py-2.5 shadow-lg">
      <span className="text-sm font-medium">
        {count} sélectionné{count > 1 ? "s" : ""}
      </span>
      <div className="h-4 w-px bg-border" />
      <div className="flex items-center gap-1.5">{children}</div>
      <Button variant="ghost" size="icon" className="size-7" onClick={onClear} title="Désélectionner tout">
        <X className="size-4" />
      </Button>
    </div>
  );
}
