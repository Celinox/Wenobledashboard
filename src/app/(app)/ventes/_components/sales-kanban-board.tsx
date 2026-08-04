"use client";

import { useEffect, useState } from "react";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { SalesDeal, SalesStage } from "@/lib/sales/queries";
import type { ProfileRow } from "@/lib/crm/queries";
import type { LossReason } from "@/lib/crm/types";
import { moveDealStage } from "@/lib/sales/actions";
import { isSignificantTransition } from "@/lib/sales/significant-transition";
import { SalesStageColumn } from "./sales-stage-column";
import { SalesDealCard } from "./sales-deal-card";
import { StageConfirmDialog, type PendingMove } from "@/components/crm/stage-confirm-dialog";
import {
  SourceRequiredDialog,
  type PendingSourceMove,
} from "@/components/crm/source-required-dialog";
import { DealDetailSheet } from "@/app/(app)/crm/affaires/_components/deal-detail-sheet";
import type { NextTaskInfo } from "@/app/(app)/crm/affaires/_components/deal-card";

type ProspectOption = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};

function groupByStage(deals: SalesDeal[], stages: SalesStage[]) {
  const groups: Record<string, SalesDeal[]> = {};
  for (const stage of stages) groups[stage.id] = [];
  for (const deal of deals) {
    if (groups[deal.stage_id]) groups[deal.stage_id].push(deal);
  }
  return groups;
}

export function SalesKanbanBoard({
  stages,
  deals,
  profiles,
  currentProfileId,
  highlightStageName,
  prospects,
  nextTaskByDeal,
}: {
  stages: SalesStage[];
  deals: SalesDeal[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  highlightStageName?: string;
  prospects: ProspectOption[];
  nextTaskByDeal?: Record<string, NextTaskInfo>;
}) {
  const router = useRouter();
  const [columns, setColumns] = useState(() => groupByStage(deals, stages));
  const [activeDeal, setActiveDeal] = useState<SalesDeal | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<SalesDeal | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [pendingSourceMove, setPendingSourceMove] = useState<PendingSourceMove | null>(null);
  const [prospectsState, setProspectsState] = useState(prospects);

  const stageOptions = stages.map((s) => ({ id: s.id, name: s.name, is_locked: s.is_locked }));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  // Même défaut que le board Affaires : ce composant n'est jamais remonté après un
  // router.refresh() côté serveur, donc sans resync explicite le board et la fiche
  // ouverte restent figés sur les données d'avant la mutation (édition, transfert...).
  useEffect(() => {
    setColumns(groupByStage(deals, stages));
    setProspectsState(prospects);
  }, [deals, stages, prospects]);

  useEffect(() => {
    setSelectedDeal((prev) => (prev ? (deals.find((d) => d.id === prev.id) ?? null) : prev));
  }, [deals]);

  function findContainer(dealId: string) {
    return Object.keys(columns).find((stageId) => columns[stageId].some((d) => d.id === dealId));
  }

  function handleDragStart(event: DragStartEvent) {
    const deal = deals.find((d) => d.id === event.active.id);
    setActiveDeal(deal ?? null);
  }

  async function commitMove(
    dealId: string,
    toStageId: string,
    includeInStats: boolean,
    extra?: { lossReason: LossReason; lossComment: string },
    source?: string,
    sourceId?: string
  ) {
    const result = await moveDealStage({
      dealId,
      toStageId,
      includeInStats,
      lossReason: extra?.lossReason,
      lossComment: extra?.lossComment,
      source,
      sourceId,
    });
    if ("error" in result) {
      toast.error(result.error);
      setColumns(groupByStage(deals, stages));
      return;
    }
    toast.success("Affaire déplacée");
    router.refresh();
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveDeal(null);
    if (!over) return;

    const dealId = String(active.id);
    const toStageId = String(over.id);
    const fromStageId = findContainer(dealId);
    if (!fromStageId || fromStageId === toStageId) return;

    const fromStage = stages.find((s) => s.id === fromStageId);
    const toStage = stages.find((s) => s.id === toStageId);
    const deal = deals.find((d) => d.id === dealId);
    if (!fromStage || !toStage || !deal) return;

    // Mise à jour optimiste locale
    setColumns((prev) => ({
      ...prev,
      [fromStageId]: prev[fromStageId].filter((d) => d.id !== dealId),
      [toStageId]: [...prev[toStageId], { ...deal, stage_id: toStageId }],
    }));

    if (toStage.is_locked && toStage.name === "R1" && !deal.source?.trim()) {
      setPendingSourceMove({ dealId, dealName: deal.name, toStageId });
      return;
    }

    if (isSignificantTransition(fromStage.name, toStage.name, toStage.is_locked)) {
      setPendingMove({
        dealId,
        dealName: deal.name,
        fromStageName: fromStage.name,
        toStageId,
        toStageName: toStage.name,
      });
      return;
    }

    commitMove(dealId, toStageId, true);
  }

  return (
    <div className="flex h-full flex-col gap-4">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 gap-4 overflow-x-auto">
          {stages
            .filter((stage) => !highlightStageName || stage.name === highlightStageName)
            .map((stage) => (
              <SalesStageColumn
                key={stage.id}
                stage={stage}
                deals={columns[stage.id] ?? []}
                onDealClick={setSelectedDeal}
                nextTaskByDeal={nextTaskByDeal}
              />
            ))}
        </div>

        <DragOverlay>{activeDeal && <SalesDealCard deal={activeDeal} onClick={() => {}} />}</DragOverlay>
      </DndContext>

      <StageConfirmDialog
        pendingMove={pendingMove}
        onCancel={() => {
          setColumns(groupByStage(deals, stages));
          setPendingMove(null);
        }}
        onResolve={(includeInStats, extra) => {
          if (!pendingMove) return;
          commitMove(pendingMove.dealId, pendingMove.toStageId, includeInStats, extra);
          setPendingMove(null);
        }}
      />

      <SourceRequiredDialog
        pendingMove={pendingSourceMove}
        onCancel={() => {
          setColumns(groupByStage(deals, stages));
          setPendingSourceMove(null);
        }}
        onConfirm={(source, sourceId) => {
          if (!pendingSourceMove) return;
          commitMove(
            pendingSourceMove.dealId,
            pendingSourceMove.toStageId,
            true,
            undefined,
            source,
            sourceId
          );
          setPendingSourceMove(null);
        }}
      />

      <DealDetailSheet
        deal={selectedDeal}
        open={selectedDeal !== null}
        onOpenChange={(open) => !open && setSelectedDeal(null)}
        prospects={prospectsState}
        onProspectCreated={(p) => setProspectsState((prev) => [...prev, p])}
        profiles={profiles}
        currentProfileId={currentProfileId}
        stages={stageOptions}
      />
    </div>
  );
}
