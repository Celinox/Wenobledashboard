"use client";

import { memo } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { DealWithRelations, ProfileRow } from "@/lib/crm/queries";
import { SortableDealCard } from "./sortable-deal-card";
import type { NextTaskInfo } from "./deal-card";
import { CreateDealDialog } from "./create-deal-dialog";

type StageOption = { id: string; name: string };

export const KanbanColumn = memo(function KanbanColumn({
  stageId,
  stageName,
  deals,
  stageOptions,
  profiles,
  currentProfileId,
  onDealClick,
  nextTaskByDeal,
  selectionMode,
  isSelected,
  onToggleSelect,
}: {
  stageId: string;
  stageName: string;
  deals: DealWithRelations[];
  stageOptions: StageOption[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  onDealClick: (deal: DealWithRelations) => void;
  nextTaskByDeal?: Record<string, NextTaskInfo>;
  selectionMode?: boolean;
  isSelected?: (id: string) => boolean;
  onToggleSelect?: (id: string) => void;
}) {
  const { setNodeRef } = useDroppable({ id: stageId });

  return (
    <div className="flex w-72 shrink-0 flex-col rounded-lg bg-surface-subtle">
      <div className="flex items-center justify-between px-3 py-2.5">
        <span className="text-sm font-semibold">{stageName}</span>
        <span className="text-xs text-muted-foreground">{deals.length}</span>
      </div>

      <SortableContext
        items={deals.map((d) => d.id)}
        strategy={verticalListSortingStrategy}
      >
        <div
          ref={setNodeRef}
          className="flex-1 space-y-2 overflow-y-auto px-2 pb-2"
        >
          {deals.length === 0 ? (
            <p className="px-1 py-4 text-center text-xs text-muted-foreground">
              Aucune affaire
            </p>
          ) : (
            deals.map((deal) => (
              <SortableDealCard
                key={deal.id}
                deal={deal}
                onClick={() => onDealClick(deal)}
                nextTask={nextTaskByDeal?.[deal.id]}
                selectionMode={selectionMode}
                selected={isSelected?.(deal.id)}
                onToggleSelect={() => onToggleSelect?.(deal.id)}
              />
            ))
          )}
        </div>
      </SortableContext>

      <div className="px-2 pb-2">
        <CreateDealDialog
          stageId={stageId}
          stages={stageOptions}
          profiles={profiles}
          currentProfileId={currentProfileId}
        />
      </div>
    </div>
  );
});
