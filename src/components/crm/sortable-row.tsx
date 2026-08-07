"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";

// Poignée de glisser-déposer réutilisable pour les listes verticales de
// configuration (pipelines, étapes) — même dépendance (@dnd-kit) que le
// Kanban, pas de nouvelle lib.
export function SortableRow({
  id,
  disabled,
  className,
  children,
}: {
  id: string;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-1.5 ${isDragging ? "z-10 opacity-70" : ""} ${className ?? ""}`}
    >
      <button
        type="button"
        {...(disabled ? {} : { ...attributes, ...listeners })}
        className={`shrink-0 text-muted-foreground ${disabled ? "cursor-not-allowed opacity-20" : "cursor-grab touch-none hover:text-foreground active:cursor-grabbing"}`}
        aria-label="Réordonner"
        disabled={disabled}
      >
        <GripVertical className="size-4" />
      </button>
      {children}
    </div>
  );
}
