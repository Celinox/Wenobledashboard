"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, Search, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import type { ProfileRow, ProspectRow } from "@/lib/crm/queries";
import { ProspectDetailSheet } from "./prospect-detail-sheet";
import { useRowSelection } from "@/lib/crm/use-row-selection";
import { BulkActionBar } from "@/components/crm/bulk-action-bar";
import { BulkOwnerButton } from "@/components/crm/bulk-owner-button";
import {
  bulkArchiveProspects,
  bulkDeleteProspects,
  bulkUpdateProspectsOwner,
} from "../actions";

type DealSummary = { id: string; name: string; status: string; current_phase: "crm" | "sales" | "closed" };

const PAGE_SIZE = 100;

export function ProspectsTable({
  prospects,
  profiles,
  currentProfileId,
  dealsByProspect,
  openProspectId,
}: {
  prospects: ProspectRow[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  dealsByProspect: Record<string, DealSummary[]>;
  openProspectId?: string | null;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [selected, setSelected] = useState<ProspectRow | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [page, setPage] = useState(0);
  const selection = useRowSelection();

  // Ouverture directe depuis une navigation cliente venant de la fiche
  // affaire ("Ouvrir le prospect") — /crm/prospects?prospect=<id>.
  useEffect(() => {
    if (!openProspectId) return;
    const match = prospects.find((p) => p.id === openProspectId);
    if (match) setSelected(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openProspectId]);

  // Après un router.refresh() (édition depuis la fiche, import CSV, etc.), le prop
  // `prospects` est à jour mais la fiche ouverte garde l'ancien objet tant qu'on ne
  // la resynchronise pas explicitement — même défaut que sur le board Affaires.
  useEffect(() => {
    setSelected((prev) => (prev ? (prospects.find((p) => p.id === prev.id) ?? null) : prev));
  }, [prospects]);

  const filtered = useMemo(() => {
    return prospects.filter((prospect) => {
      if (ownerFilter !== "all" && prospect.owner_id !== ownerFilter) return false;
      if (!search.trim()) return true;
      const haystack =
        `${prospect.first_name} ${prospect.last_name} ${prospect.company ?? ""} ${prospect.email ?? ""}`.toLowerCase();
      return haystack.includes(search.trim().toLowerCase());
    });
  }, [prospects, search, ownerFilter]);

  // Une recherche/filtre change peut réduire le nombre de pages disponibles —
  // sans ce reset, `page` pourrait pointer au-delà de la dernière page et
  // afficher un tableau vide sans explication.
  useEffect(() => {
    setPage(0);
  }, [search, ownerFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(currentPage * PAGE_SIZE, currentPage * PAGE_SIZE + PAGE_SIZE);

  const allPageSelected = pageItems.length > 0 && pageItems.every((p) => selection.isSelected(p.id));
  const allFilteredSelected =
    filtered.length > 0 && selection.selectedArray.length === filtered.length && filtered.every((p) => selection.isSelected(p.id));

  function toggleSelectPage() {
    if (allPageSelected) {
      const pageIds = new Set(pageItems.map((p) => p.id));
      selection.selectAll(selection.selectedArray.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set([...selection.selectedArray, ...pageItems.map((p) => p.id)]);
      selection.selectAll(Array.from(merged));
    }
  }

  function selectAllFiltered() {
    selection.selectAll(filtered.map((p) => p.id));
  }

  function handleBulkOwner(ownerId: string) {
    startTransition(async () => {
      const result = await bulkUpdateProspectsOwner(selection.selectedArray, ownerId);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Responsable mis à jour pour ${result.updated} prospect${result.updated! > 1 ? "s" : ""}.`);
      selection.clear();
      router.refresh();
    });
  }

  function handleBulkArchive(archived: boolean) {
    startTransition(async () => {
      const result = await bulkArchiveProspects(selection.selectedArray, archived);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(archived ? "Prospects archivés." : "Prospects désarchivés.");
      selection.clear();
      router.refresh();
    });
  }

  function handleBulkDelete() {
    startTransition(async () => {
      const result = await bulkDeleteProspects(selection.selectedArray);
      setConfirmDeleteOpen(false);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (result.skipped! > 0) {
        toast.warning(
          `${result.deleted} supprimé${result.deleted! > 1 ? "s" : ""}, ${result.skipped} ignoré${result.skipped! > 1 ? "s" : ""} (affaires liées).`
        );
      } else {
        toast.success(`${result.deleted} prospect${result.deleted! > 1 ? "s" : ""} supprimé${result.deleted! > 1 ? "s" : ""}.`);
      }
      selection.clear();
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 pb-16">
      <div className="flex items-center gap-2">
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          Total prospects : <span className="font-medium text-foreground">{prospects.length}</span>
          {filtered.length !== prospects.length && ` (${filtered.length} affichés)`}
        </span>
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Rechercher un prospect..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select
          value={ownerFilter}
          onValueChange={(value) => setOwnerFilter(value ?? "all")}
        >
          <SelectTrigger className="w-56">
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
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-9">
              <Checkbox
                checked={allPageSelected}
                onCheckedChange={toggleSelectPage}
                aria-label="Sélectionner cette page"
              />
            </TableHead>
            <TableHead>Nom</TableHead>
            <TableHead>Entreprise</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Téléphone</TableHead>
            <TableHead>Responsable</TableHead>
            <TableHead>Affaires</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pageItems.map((prospect) => {
            const owner = profiles.find((p) => p.id === prospect.owner_id);
            const linkedDeals = dealsByProspect[prospect.id] ?? [];
            return (
              <TableRow
                key={prospect.id}
                className={`cursor-pointer ${prospect.is_archived ? "opacity-60" : ""}`}
                onClick={() => setSelected(prospect)}
              >
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <Checkbox
                    checked={selection.isSelected(prospect.id)}
                    onCheckedChange={() => selection.toggle(prospect.id)}
                    aria-label={`Sélectionner ${prospect.first_name} ${prospect.last_name}`}
                  />
                </TableCell>
                <TableCell className="font-medium">
                  {prospect.first_name} {prospect.last_name}
                  {prospect.is_archived && (
                    <Badge variant="outline" className="ml-2 text-[10px]">
                      Archivé
                    </Badge>
                  )}
                </TableCell>
                <TableCell>{prospect.company || "—"}</TableCell>
                <TableCell>{prospect.email || "—"}</TableCell>
                <TableCell>{prospect.phone || "—"}</TableCell>
                <TableCell>{owner?.full_name || owner?.email || "—"}</TableCell>
                <TableCell>
                  {linkedDeals.length > 0 ? (
                    <Badge variant="secondary">{linkedDeals.length}</Badge>
                  ) : (
                    "—"
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {allPageSelected && !allFilteredSelected && filtered.length > pageItems.length && (
        <div className="flex items-center justify-center gap-2 rounded-md bg-surface-subtle py-2 text-sm">
          <span>
            Les {pageItems.length} prospects de cette page sont sélectionnés.
          </span>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={selectAllFiltered}>
            Sélectionner les {filtered.length} prospects correspondant aux filtres
          </Button>
        </div>
      )}

      {pageCount > 1 && (
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>
            Page {currentPage + 1} sur {pageCount} · {filtered.length} prospects
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={currentPage === 0}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              disabled={currentPage >= pageCount - 1}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      <ProspectDetailSheet
        prospect={selected}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        profiles={profiles}
        currentProfileId={currentProfileId}
        linkedDeals={selected ? dealsByProspect[selected.id] ?? [] : []}
      />

      <BulkActionBar count={selection.selectedArray.length} onClear={selection.clear}>
        <BulkOwnerButton profiles={profiles} onSelect={handleBulkOwner} disabled={isPending} />
        <Button variant="outline" size="sm" onClick={() => handleBulkArchive(true)} disabled={isPending}>
          <Archive className="size-3.5" />
          Archiver
        </Button>
        <Button variant="outline" size="sm" onClick={() => handleBulkArchive(false)} disabled={isPending}>
          <ArchiveRestore className="size-3.5" />
          Désarchiver
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="text-destructive"
          onClick={() => setConfirmDeleteOpen(true)}
          disabled={isPending}
        >
          <Trash2 className="size-3.5" />
          Supprimer
        </Button>
      </BulkActionBar>

      <AlertDialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Supprimer {selection.selectedArray.length} prospect{selection.selectedArray.length > 1 ? "s" : ""} ?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Les prospects ayant encore des affaires liées ne seront pas supprimés — un résumé
              s&apos;affichera après l&apos;opération.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDelete} disabled={isPending}>
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
