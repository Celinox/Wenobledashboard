"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Search, Trash2 } from "lucide-react";
import { moveDealPosition, bulkArchiveDeals, bulkDeleteDeals, bulkUpdateDealsOwner } from "../actions";
import { transferDealToSales } from "@/lib/crm/deal-lifecycle";
import { MarkCrmLostDialog } from "@/components/crm/mark-crm-lost-dialog";
import type { DealWithRelations, ProfileRow } from "@/lib/crm/queries";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { DealCard, type NextTaskInfo } from "./deal-card";
import { KanbanColumn } from "./kanban-column";
import { DealDetailSheet } from "./deal-detail-sheet";
import { useRowSelection } from "@/lib/crm/use-row-selection";
import { BulkActionBar } from "@/components/crm/bulk-action-bar";
import { BulkOwnerButton } from "@/components/crm/bulk-owner-button";
import { Badge } from "@/components/ui/badge";
import { X } from "lucide-react";
import {
  OwnerFilter,
  OWNER_FILTER_ALL,
  matchesOwnerFilter,
} from "@/components/crm/owner-filter";

const statusLabels: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

type Stage = {
  id: string;
  name: string;
  position: number;
  is_locked?: boolean;
  stage_type?: "normal" | "sales_entry" | "lost";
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
  profiles,
  currentProfileId,
  nextTaskByDeal,
  openDealId,
}: {
  stages: Stage[];
  deals: DealWithRelations[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  nextTaskByDeal?: Record<string, NextTaskInfo>;
  openDealId?: string | null;
}) {
  const [columns, setColumns] = useState(() => groupByStage(deals, stages));
  const [selectedDeal, setSelectedDeal] = useState<DealWithRelations | null>(
    () => deals.find((d) => d.id === openDealId) ?? null
  );
  const [activeDeal, setActiveDeal] = useState<DealWithRelations | null>(null);
  const [search, setSearch] = useState("");
  // Le filtre effectif est débounced : sans ça, chaque frappe reconstruit
  // immédiatement le tableau de cartes de toutes les colonnes visibles et
  // re-rend tout le Kanban (lag perceptible dès une centaine d'affaires,
  // faille de performance corrigée, cf. audit). Le champ affiché reste
  // réactif (state `search` non débounced) — seul le filtrage l'est.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timeout);
  }, [search]);
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const router = useRouter();
  const [isBulkPending, startBulkTransition] = useTransition();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [selectionEnabled, setSelectionEnabled] = useState(false);
  const [lostDialogDealId, setLostDialogDealId] = useState<string | null>(null);
  const selection = useRowSelection();

  function handleBulkOwner(ownerId: string) {
    startBulkTransition(async () => {
      const result = await bulkUpdateDealsOwner(selection.selectedArray, ownerId);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Responsable mis à jour pour ${result.updated} affaire${result.updated! > 1 ? "s" : ""}.`);
      selection.clear();
      router.refresh();
    });
  }

  function handleBulkArchive(archived: boolean) {
    startBulkTransition(async () => {
      const result = await bulkArchiveDeals(selection.selectedArray, archived);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(archived ? "Affaires archivées." : "Affaires désarchivées.");
      selection.clear();
      router.refresh();
    });
  }

  function handleBulkDelete() {
    startBulkTransition(async () => {
      const result = await bulkDeleteDeals(selection.selectedArray);
      setConfirmDeleteOpen(false);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (result.skipped! > 0) {
        toast.warning(`${result.deleted} supprimée${result.deleted! > 1 ? "s" : ""}, ${result.skipped} échec(s).`);
      } else {
        toast.success(`${result.deleted} affaire${result.deleted! > 1 ? "s" : ""} supprimée${result.deleted! > 1 ? "s" : ""}.`);
      }
      selection.clear();
      router.refresh();
    });
  }

  const stageOptions = useMemo(
    () => stages.map((s) => ({ id: s.id, name: s.name, is_locked: s.is_locked })),
    [stages]
  );

  // Le Server Component parent ne remonte pas ce board après un router.refresh()
  // (édition/suppression/import d'affaire, etc.) : sans ce resync, le tableau et
  // la fiche ouverte continueraient d'afficher les données d'avant la mutation.
  useEffect(() => {
    setColumns(groupByStage(deals, stages));
  }, [deals, stages]);

  useEffect(() => {
    setSelectedDeal((prev) => (prev ? (deals.find((d) => d.id === prev.id) ?? null) : prev));
  }, [deals]);

  // Navigation directe depuis une autre fiche ("Ouvrir l'affaire") : le
  // composant peut déjà être monté (même route, juste un nouveau ?deal=),
  // donc l'initialiseur de useState seul ne suffit pas à rouvrir la fiche.
  useEffect(() => {
    if (!openDealId) return;
    const match = deals.find((d) => d.id === openDealId);
    if (match) setSelectedDeal(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDealId]);

  // KeyboardSensor : sans lui, ce Kanban n'était déplaçable qu'à la souris
  // (faille d'accessibilité corrigée, cf. audit) — Tab pour focus une carte,
  // Espace pour la saisir, flèches pour la déplacer, Espace pour la déposer.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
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

    // Le type métier de l'étape cible (§6) pilote le comportement du
    // dépôt : jamais basé sur le nom de l'étape. Une étape "sales_entry"
    // déclenche le transfert atomique existant, une étape "lost" ouvre la
    // pop-up de motif obligatoire — dans les deux cas on annule le
    // déplacement optimiste local, l'affaire quitte ce board via le rafraîchissement serveur.
    const targetStage = stages.find((s) => s.id === container);
    if (targetStage?.stage_type === "sales_entry") {
      setColumns(groupByStage(deals, stages));
      transferDealToSales(activeId).then((result) => {
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
        toast.success("Affaire transférée dans Vente.", {
          action: { label: "Ouvrir dans Vente", onClick: () => router.push("/ventes") },
        });
        router.refresh();
      });
      return;
    }
    if (targetStage?.stage_type === "lost") {
      setColumns(groupByStage(deals, stages));
      setLostDialogDealId(activeId);
      return;
    }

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
    if (!matchesOwnerFilter(deal.owner?.id, ownerFilter, currentProfileId)) return false;
    if (statusFilter !== "all" && deal.status !== statusFilter) return false;
    if (debouncedSearch.trim()) {
      const haystack =
        `${deal.name} ${deal.prospect?.first_name ?? ""} ${deal.prospect?.last_name ?? ""} ${deal.prospect?.company ?? ""}`.toLowerCase();
      if (!haystack.includes(debouncedSearch.trim().toLowerCase())) return false;
    }
    return true;
  }

  const visibleDeals = useMemo(
    () => Object.values(columns).flat().filter(matchesFilters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [columns, ownerFilter, statusFilter, debouncedSearch, currentProfileId]
  );
  // Référence de tableau stable par colonne tant que les filtres/colonnes
  // n'ont pas réellement changé — condition nécessaire pour que le memo()
  // de KanbanColumn/SortableDealCard serve à quelque chose (sans ça, un
  // `.filter()` inline dans le JSX recrée un nouveau tableau à chaque render,
  // même sans changement réel, cf. audit).
  const filteredColumns = useMemo(() => {
    const result: Record<string, DealWithRelations[]> = {};
    for (const stage of stages) result[stage.id] = (columns[stage.id] ?? []).filter(matchesFilters);
    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, stages, ownerFilter, statusFilter, debouncedSearch, currentProfileId]);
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
  if (statusFilter !== "all") {
    activeFilterBadges.push({
      key: "status",
      label: statusLabels[statusFilter] ?? statusFilter,
      onRemove: () => setStatusFilter("all"),
    });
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
        <Button
          variant={selectionEnabled ? "secondary" : "outline"}
          size="sm"
          onClick={() => {
            setSelectionEnabled((v) => !v);
            if (selectionEnabled) selection.clear();
          }}
        >
          {selectionEnabled ? "Terminer la sélection" : "Sélectionner"}
        </Button>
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
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="flex flex-1 gap-4 overflow-x-auto">
          {stages.map((stage) => (
            <KanbanColumn
              key={stage.id}
              stageId={stage.id}
              stageName={stage.name}
              deals={filteredColumns[stage.id] ?? []}
              stageOptions={stageOptions}
              profiles={profiles}
              currentProfileId={currentProfileId}
              nextTaskByDeal={nextTaskByDeal}
              onDealClick={setSelectedDeal}
              selectionMode={selectionEnabled}
              isSelected={selection.isSelected}
              onToggleSelect={selection.toggle}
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
        profiles={profiles}
        currentProfileId={currentProfileId}
        stages={stageOptions}
      />

      {lostDialogDealId && (
        <MarkCrmLostDialog
          dealId={lostDialogDealId}
          open={Boolean(lostDialogDealId)}
          onOpenChange={(open) => !open && setLostDialogDealId(null)}
          onDone={() => {
            setLostDialogDealId(null);
            router.refresh();
          }}
        />
      )}

      <BulkActionBar count={selection.selectedArray.length} onClear={selection.clear}>
        <BulkOwnerButton profiles={profiles} onSelect={handleBulkOwner} disabled={isBulkPending} />
        <Button variant="outline" size="sm" onClick={() => handleBulkArchive(true)} disabled={isBulkPending}>
          <Archive className="size-3.5" />
          Archiver
        </Button>
        <Button variant="outline" size="sm" onClick={() => handleBulkArchive(false)} disabled={isBulkPending}>
          <ArchiveRestore className="size-3.5" />
          Désarchiver
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="text-destructive"
          onClick={() => setConfirmDeleteOpen(true)}
          disabled={isBulkPending}
        >
          <Trash2 className="size-3.5" />
          Supprimer
        </Button>
      </BulkActionBar>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer {selection.selectedArray.length} affaire{selection.selectedArray.length > 1 ? "s" : ""} ?
            </AlertDialogTitle>
            <AlertDialogDescription>Cette action est irréversible.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBulkPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDelete} disabled={isBulkPending}>
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
