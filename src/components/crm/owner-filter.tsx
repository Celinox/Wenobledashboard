"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProfileRow } from "@/lib/crm/queries";

export const OWNER_FILTER_ME = "__me__";
export const OWNER_FILTER_UNASSIGNED = "__unassigned__";
export const OWNER_FILTER_ALL = "all";

// Filtre Responsable unifié (§6/§29 de l'audit) : même composant partagé
// entre le Kanban CRM et le Pipeline Vente, qui avaient chacun leur propre
// implémentation légèrement différente. "Moi" et "Sans responsable" sont
// résolus ici en id réel (ou en marqueur spécial) pour que l'appelant n'ait
// qu'un seul filtre `owner_id === x` à appliquer.
export function OwnerFilter({
  value,
  onChange,
  profiles,
  currentProfileId,
}: {
  value: string;
  onChange: (value: string) => void;
  profiles: ProfileRow[];
  currentProfileId: string | null;
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v ?? OWNER_FILTER_ALL)}>
      <SelectTrigger className="w-52">
        <SelectValue placeholder="Tout le monde">
          {(v: string | null) => {
            if (!v || v === OWNER_FILTER_ALL) return "Tout le monde";
            if (v === OWNER_FILTER_ME) return "Moi";
            if (v === OWNER_FILTER_UNASSIGNED) return "Sans responsable";
            const profile = profiles.find((p) => p.id === v);
            return profile ? profile.full_name || profile.email : "Tout le monde";
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={OWNER_FILTER_ALL}>Tout le monde</SelectItem>
        {currentProfileId && <SelectItem value={OWNER_FILTER_ME}>Moi</SelectItem>}
        <SelectItem value={OWNER_FILTER_UNASSIGNED}>Sans responsable</SelectItem>
        {profiles.map((profile) => (
          <SelectItem key={profile.id} value={profile.id}>
            {profile.full_name || profile.email}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// Résout la valeur du filtre en un prédicat applicable à n'importe quelle
// affaire ayant un `owner?.id` — partagé pour que CRM et Vente comparent
// toujours de la même façon.
export function matchesOwnerFilter(
  ownerId: string | null | undefined,
  filterValue: string,
  currentProfileId: string | null
) {
  if (filterValue === OWNER_FILTER_ALL) return true;
  if (filterValue === OWNER_FILTER_UNASSIGNED) return !ownerId;
  if (filterValue === OWNER_FILTER_ME) return ownerId === currentProfileId;
  return ownerId === filterValue;
}
