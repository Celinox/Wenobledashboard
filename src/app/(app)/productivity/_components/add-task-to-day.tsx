"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { ProductivityCategory } from "@/lib/productivity/types";
import { TaskDialog } from "./task-dialog";

// Remplace l'ancien champ texte inline (contraint à ~120px de large dans la
// grille de Ma semaine, difficile à utiliser — audit UX) par la pop-up de
// tâche complète, pré-remplie avec le jour cliqué.
export function AddTaskToDay({
  boardId,
  plannedDate,
  categories,
}: {
  boardId: string;
  plannedDate: string | null;
  categories: ProductivityCategory[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-1 rounded-lg border border-dashed border-border px-2 py-1.5 text-xs text-muted-foreground hover:border-accent-orange hover:text-accent-orange"
      >
        <Plus className="size-3" /> Ajouter une tâche
      </button>
      {open && (
        <TaskDialog
          mode="create"
          boardId={boardId}
          categories={categories}
          defaultDate={plannedDate}
          open={open}
          onOpenChange={setOpen}
        />
      )}
    </>
  );
}
