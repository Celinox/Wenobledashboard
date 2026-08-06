"use client";

import { useEffect, useMemo, useState } from "react";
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
import { Search, X } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  OwnerFilter,
  OWNER_FILTER_ALL,
  matchesOwnerFilter,
} from "@/components/crm/owner-filter";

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
  openDealId,
}: {
  stages: SalesStage[];
  deals: SalesDeal[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  highlightStageName?: string;
  prospects: ProspectOption[];
  nextTaskByDeal?: Record<string, NextTaskInfo>;
  openDealId?: string | null;
}) {
  const router = useRouter();
  const [columns, setColumns] = useState(() => groupByStage(deals, stages));
  const [activeDeal, setActiveDeal] = useState<SalesDeal | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<SalesDeal | null>(
    () => deals.find((d) => d.id === openDealId) ?? null
  );
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [pendingSourceMove, setPendingSourceMove] = useState<PendingSourceMove | null>(null);
  const [prospectsState, setProspectsState] = useState(prospects);
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState(OWNER_FILTER_ALL);

  const stageOptions = stages.map((s) => ({ id: s.id, name: s.name, is_locked: s.is_locked }));

  function matchesFilters(deal: SalesDeal) {
    if (!matchesOwnerFilter(deal.owner?.id, ownerFilter, currentProfileId)) return false;
    if (search.trim()) {
      const haystack =
        `${deal.name} ${deal.prospect?.first_name ?? ""} ${deal.prospect?.last_name ?? ""} ${deal.prospect?.company ?? ""}`.toLowerCase();
      if (!haystack.includes(search.trim().toLowerCase())) return false;
    }
    return true;
  }

  const visibleDeals = useMemo(
    () => Object.values(columns).flat().filter(matchesFilters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, ownerFilter, search, currentProfileId]
  );
  const visibleTotal = visibleDeals.reduce((sum, d) => sum + (d.amount ?? 0), 0);
  const activeFilterBadges: { key: string; label: string; onRemove: () => void }[] = [];
  if (search.trim()) {
    activeFilterBadges.push({ key: "search", label: `« ${search.trim()} »`, onRemove: () => setSearch("") });
  }
  if (ownerFilter !== OWNER_FILTER_ALL) {
    const label =
      ownerFilter === "__me__"
        ? "Moi"
        : ownerFilter === "__unassigned__"
          ? "Sans responsable"
          : profiles.find((p) => p.id === ownerFilter)?.full_name || "Responsable";
    activeFilterBadges.push({ key: "owner", label, onRemove: () => setOwnerFilter(OWNER_FILTER_ALL) });
  }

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

  useEffect(() => {
    if (!openDealId) return;
    const match = deals.find((d) => d.id === openDealId);
    if (match) setSelectedDeal(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDealId]);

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
      <div className="flex items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Rechercher une affaire..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <OwnerFilter
          value={ownerFilter}
          onChange={setOwnerFilter}
          profiles={profiles}
          currentProfileId={currentProfileId}
        />
        <span className="ml-auto whitespace-nowrap text-sm text-muted-foreground">
          {visibleDeals.length} affaire{visibleDeals.length > 1 ? "s" : ""}
          {visibleTotal > 0 &&
            ` · ${new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(visibleTotal)}`}
        </span>
      </div>

      {activeFilterBadges.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeFilterBadges.map((f) => (
            <Badge key={f.key} variant="secondary" className="gap-1 pr-1">
              {f.label}
              <button
                type="button"
                onClick={f.onRemove}
                className="rounded-full p-0.5 hover:bg-foreground/10"
                title="Retirer ce filtre"
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 gap-4 overflow-x-auto">
          {stages
            // Gagné/Perdu ne sont plus des colonnes du board actif : une
            // affaire se clôture désormais via les boutons dédiés de la
            // fiche (MarkSalesWonDialog/MarkSalesLostDialog), plus par
            // glisser-déposer — ces deux étapes ne vivent que dans
            // l'Historique Vente.
            .filter((stage) => !(stage.is_locked && (stage.key === "won" || stage.key === "lost")))
            .filter((stage) => !highlightStageName || stage.name === highlightStageName)
            .map((stage) => (
              <SalesStageColumn
                key={stage.id}
                stage={stage}
                deals={(columns[stage.id] ?? []).filter(matchesFilters)}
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
