"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
import type { ProfileRow, ProspectRow } from "@/lib/crm/queries";
import { ProspectDetailSheet } from "./prospect-detail-sheet";

type DealSummary = { id: string; name: string; status: string };

export function ProspectsTable({
  prospects,
  profiles,
  currentProfileId,
  dealsByProspect,
}: {
  prospects: ProspectRow[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
  dealsByProspect: Record<string, DealSummary[]>;
}) {
  const [search, setSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [selected, setSelected] = useState<ProspectRow | null>(null);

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

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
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
            <TableHead>Nom</TableHead>
            <TableHead>Entreprise</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Téléphone</TableHead>
            <TableHead>Responsable</TableHead>
            <TableHead>Affaires</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.map((prospect) => {
            const owner = profiles.find((p) => p.id === prospect.owner_id);
            const linkedDeals = dealsByProspect[prospect.id] ?? [];
            return (
              <TableRow
                key={prospect.id}
                className={`cursor-pointer ${prospect.is_archived ? "opacity-60" : ""}`}
                onClick={() => setSelected(prospect)}
              >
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

      <ProspectDetailSheet
        prospect={selected}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        profiles={profiles}
        currentProfileId={currentProfileId}
        linkedDeals={selected ? dealsByProspect[selected.id] ?? [] : []}
      />
    </div>
  );
}
