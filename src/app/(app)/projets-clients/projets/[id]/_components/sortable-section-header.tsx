"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { ProfileRow } from "@/lib/crm/queries";
import type { ClientProjectSection } from "@/lib/client-projects/types";
import { cn } from "@/lib/utils";
import { CreateClientTaskDialog } from "./create-task-dialog";

export function SortableSectionHeader({
  section,
  count,
  blockedCount = 0,
  projectId,
  profiles,
  headerClassName,
}: {
  section: ClientProjectSection;
  count: number;
  blockedCount?: number;
  projectId: string;
  profiles: ProfileRow[];
  headerClassName?: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `section:${section.id}` });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}
      className="flex items-center justify-between"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="flex size-6 items-center justify-center text-muted-foreground hover:text-foreground active:cursor-grabbing cursor-grab touch-none"
          title="Glisser pour réordonner la section"
        >
          <GripVertical className="size-4" />
        </button>
        <div>
          <h2 className={cn("text-sm font-semibold", headerClassName)}>{section.name}</h2>
          <p className="text-xs text-muted-foreground">
            {count} tâche{count !== 1 ? "s" : ""}
            {blockedCount > 0 && <span className="text-destructive"> · {blockedCount} bloquée{blockedCount !== 1 ? "s" : ""}</span>}
          </p>
        </div>
      </div>
      <CreateClientTaskDialog
        projectId={projectId}
        sectionId={section.id}
        profiles={profiles}
        triggerLabel="Ajouter une tâche"
        triggerVariant="ghost"
      />
    </div>
  );
}
