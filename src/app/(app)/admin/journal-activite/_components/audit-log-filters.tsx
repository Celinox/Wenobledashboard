"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { moduleLabel } from "@/lib/audit/labels";

// Filtres du §29/30 du brief — recherche, période, utilisateur, module,
// source (humain/automatisation/intégration/système). L'action précise
// (crm.deal.stage_changed, etc.) n'a volontairement pas son propre filtre
// ici : avec seulement 3 actions instrumentées à ce stade, un filtre dédié
// serait vide de sens — à ajouter quand le catalogue d'actions grossira.
export function AuditLogFilters({ actors, modules }: { actors: { id: string; name: string }[]; modules: string[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("search") ?? "");

  function hrefWith(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    params.delete("page"); // tout changement de filtre revient à la page 1
    return `/admin/journal-activite?${params.toString()}`;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        className="relative w-64"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(hrefWith({ search: search.trim() || null }));
        }}
      >
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Rechercher un objet, une action…" className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
      </form>

      <select
        className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("period") ?? ""}
        onChange={(e) => router.push(hrefWith({ period: e.target.value || null }))}
      >
        <option value="">Toute la période</option>
        <option value="today">Aujourd&apos;hui</option>
        <option value="7d">7 derniers jours</option>
        <option value="30d">30 derniers jours</option>
      </select>

      <select
        className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("actor") ?? ""}
        onChange={(e) => router.push(hrefWith({ actor: e.target.value || null }))}
      >
        <option value="">Tous les utilisateurs</option>
        {actors.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>

      <select
        className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("module") ?? ""}
        onChange={(e) => router.push(hrefWith({ module: e.target.value || null }))}
      >
        <option value="">Tous les modules</option>
        {modules.map((m) => (
          <option key={m} value={m}>
            {moduleLabel(m)}
          </option>
        ))}
      </select>

      <select
        className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm text-foreground"
        defaultValue={searchParams.get("source") ?? ""}
        onChange={(e) => router.push(hrefWith({ source: e.target.value || null }))}
      >
        <option value="">Toute source</option>
        <option value="human">Humain</option>
        <option value="automation">Automatisation</option>
        <option value="integration">Intégration</option>
        <option value="system">Système</option>
      </select>
    </div>
  );
}
