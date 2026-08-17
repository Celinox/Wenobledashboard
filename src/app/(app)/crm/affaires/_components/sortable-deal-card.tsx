"use client";

import { memo } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { DealWithRelations } from "@/lib/crm/queries";
import { DealCard, type NextTaskInfo } from "./deal-card";

export const SortableDealCard = memo(function SortableDealCard({
  deal,
  onClick,
  nextTask,
  selectionMode,
  selected,
  onToggleSelect,
}: {
  deal: DealWithRelations;
  onClick: () => void;
  nextTask?: NextTaskInfo | null;
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: deal.id });

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
      }}
      {...attributes}
      {...listeners}
    >
      <DealCard
        deal={deal}
        onClick={onClick}
        nextTask={nextTask}
        selectionMode={selectionMode}
        selected={selected}
        onToggleSelect={onToggleSelect}
      />
    </div>
  );
});
