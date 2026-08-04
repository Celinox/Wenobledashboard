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
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { moveDealPosition } from "../actions";
import type { DealWithRelations, ProfileRow } from "@/lib/crm/queries";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DealCard, type NextTaskInfo } from "./deal-card";
import { KanbanColumn } from "./kanban-column";
import { DealDetailSheet } from "./deal-detail-sheet";

const statusLabels: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

type Stage = { id: string; name: string; position: number; is_locked?: boolean };
type ProspectOption = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};

function groupByStage(deals: DealWithRelations[], stages: Stage[]) {
  const groups: Record<string, DealWithRelations[]> = {};
  for (const stage of stages) groups[stage.id] = [];
  for (const deal of deals) {
    if (groups[deal.stage_id]) groups[deal.stage_id].push(deal);
  }
  return groups;
}

export function KanbanBoard({
  stages,
  deals,
  prospects,
  profiles,
  currentProfileId,
  nextTaskByDeal,
}: {
  stages: Stage[];
  deals: DealWithRelations[];
  prospects: ProspectOption[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  nextTaskByDeal?: Record<string, NextTaskInfo>;
}) {
  const [columns, setColumns] = useState(() => groupByStage(deals, stages));
  const [selectedDeal, setSelectedDeal] = useState<DealWithRelations | null>(null);
  const [activeDeal, setActiveDeal] = useState<DealWithRelations | null>(null);
  const [prospectsState, setProspectsState] = useState(prospects);
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const stageOptions = useMemo(
    () => stages.map((s) => ({ id: s.id, name: s.name, is_locked: s.is_locked })),
    [stages]
  );

  // Le Server Component parent ne remonte pas ce board après un router.refresh()
  // (édition/suppression/import d'affaire, etc.) : sans ce resync, le tableau et
  // la fiche ouverte continueraient d'afficher les données d'avant la mutation.
  useEffect(() => {
    setColumns(groupByStage(deals, stages));
    setProspectsState(prospects);
  }, [deals, stages, prospects]);

  useEffect(() => {
    setSelectedDeal((prev) => (prev ? (deals.find((d) => d.id === prev.id) ?? null) : prev));
  }, [deals]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );

  function findContainer(dealId: string) {
    return Object.keys(columns).find((stageId) =>
      columns[stageId].some((d) => d.id === dealId)
    );
  }

  function handleDragStart(event: DragStartEvent) {
    const deal = deals.find((d) => d.id === event.active.id);
    setActiveDeal(deal ?? null);
  }

  function handleDragOver(event: DragOverEvent) {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    const activeContainer = findContainer(activeId);
    const overContainer = columns[overId] ? overId : findContainer(overId);

    if (!activeContainer || !overContainer || activeContainer === overContainer) {
      return;
    }

    setColumns((prev) => {
      const activeItems = prev[activeContainer];
      const overItems = prev[overContainer];
      const activeIndex = activeItems.findIndex((d) => d.id === activeId);
      const overIndex = overItems.findIndex((d) => d.id === overId);

      const movedDeal = { ...activeItems[activeIndex], stage_id: overContainer };
      const newActiveItems = activeItems.filter((d) => d.id !== activeId);
      const insertAt = overIndex >= 0 ? overIndex : overItems.length;
      const newOverItems = [
        ...overItems.slice(0, insertAt),
        movedDeal,
        ...overItems.slice(insertAt),
      ];

      return {
        ...prev,
        [activeContainer]: newActiveItems,
        [overContainer]: newOverItems,
      };
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveDeal(null);
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    const container = columns[overId] ? overId : findContainer(overId);
    if (!container) return;

    const items = columns[container];
    const oldIndex = items.findIndex((d) => d.id === activeId);
    const newIndex = columns[overId]
      ? items.length - 1
      : items.findIndex((d) => d.id === overId);

    let reordered = items;
    if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
      reordered = [...items];
      const [moved] = reordered.splice(oldIndex, 1);
      reordered.splice(newIndex, 0, moved);
      setColumns((prev) => ({ ...prev, [container]: reordered }));
    }

    const finalIndex = reordered.findIndex((d) => d.id === activeId);
    const prevDeal = reordered[finalIndex - 1];
    const nextDeal = reordered[finalIndex + 1];
    const prevPos = prevDeal ? prevDeal.position : 0;
    const nextPos = nextDeal ? nextDeal.position : prevPos + 2;
    const newPosition = finalIndex === 0 ? nextPos - 1 : (prevPos + nextPos) / 2;

    moveDealPosition(activeId, container, newPosition).then((result) => {
      if (result?.error) {
        toast.error("Impossible de déplacer l'affaire : " + result.error);
        setColumns(groupByStage(deals, stages));
      }
    });
  }

  function matchesFilters(deal: DealWithRelations) {
    if (ownerFilter !== "all" && deal.owner?.id !== ownerFilter) return false;
    if (statusFilter !== "all" && deal.status !== statusFilter) return false;
    if (search.trim()) {
      const haystack =
        `${deal.name} ${deal.prospect?.first_name ?? ""} ${deal.prospect?.last_name ?? ""} ${deal.prospect?.company ?? ""}`.toLowerCase();
      if (!haystack.includes(search.trim().toLowerCase())) return false;
    }
    return true;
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
        <Select value={ownerFilter} onValueChange={(v) => setOwnerFilter(v ?? "all")}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Tous les responsables">
              {(value: string | null) => {
                if (!value || value === "all") return "Tous les responsables";
                const profile = profiles.find((p) => p.id === value);
                return profile ? profile.full_name || profile.email : "Tous les responsables";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les responsables</SelectItem>
            {profiles.map((profile) => (
              <SelectItem key={profile.id} value={profile.id}>
                {profile.full_name || profile.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Tous les statuts">
              {(value: string | null) =>
                !value || value === "all" ? "Tous les statuts" : statusLabels[value]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="open">En cours</SelectItem>
            <SelectItem value="won">Gagnée</SelectItem>
            <SelectItem value="lost">Perdue</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 gap-4 overflow-x-auto">
          {stages.map((stage) => (
            <KanbanColumn
              key={stage.id}
              stageId={stage.id}
              stageName={stage.name}
              deals={(columns[stage.id] ?? []).filter(matchesFilters)}
              stageOptions={stageOptions}
              prospects={prospectsState}
              onProspectCreated={(p) => setProspectsState((prev) => [...prev, p])}
              profiles={profiles}
              currentProfileId={currentProfileId}
              nextTaskByDeal={nextTaskByDeal}
              onDealClick={setSelectedDeal}
            />
          ))}
        </div>

        <DragOverlay>
          {activeDeal && <DealCard deal={activeDeal} onClick={() => {}} />}
        </DragOverlay>
      </DndContext>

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
