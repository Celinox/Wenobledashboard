"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  SEARCH_ENTITY_LABELS,
  SEARCH_MODULE_LABELS,
  type SearchModule,
  type SearchResultItem,
} from "@/lib/search/types";
import { SEARCH_ENTITY_ICONS } from "@/components/search/entity-icon";

type SortMode = "relevance" | "recent" | "oldest" | "alpha";

const MODULE_FILTERS: Array<{ key: SearchModule | "all"; label: string }> = [
  { key: "all", label: "Tout" },
  { key: "crm", label: SEARCH_MODULE_LABELS.crm },
  { key: "projets_clients", label: SEARCH_MODULE_LABELS.projets_clients },
  { key: "projets_internes", label: SEARCH_MODULE_LABELS.projets_internes },
  { key: "admin", label: SEARCH_MODULE_LABELS.admin },
  { key: "parametres", label: SEARCH_MODULE_LABELS.parametres },
];

const PAGE_SIZE = 30;

function sortResults(items: SearchResultItem[], mode: SortMode): SearchResultItem[] {
  const copy = [...items];
  switch (mode) {
    case "recent":
      return copy.sort((a, b) => (b.updated_at ?? "").localeCompare(a.updated_at ?? ""));
    case "oldest":
      return copy.sort((a, b) => (a.updated_at ?? "").localeCompare(b.updated_at ?? ""));
    case "alpha":
      return copy.sort((a, b) => a.title.localeCompare(b.title));
    default:
      return copy.sort((a, b) => b.relevance_score - a.relevance_score);
  }
}

export function SearchResultsView({ query, initialResults }: { query: string; initialResults: SearchResultItem[] }) {
  const router = useRouter();
  const [inputValue, setInputValue] = useState(query);
  const [module, setModule] = useState<SearchModule | "all">("all");
  const [sort, setSort] = useState<SortMode>("relevance");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filtered = useMemo(() => {
    const byModule = module === "all" ? initialResults : initialResults.filter((r) => r.module === module);
    return sortResults(byModule, sort);
  }, [initialResults, module, sort]);

  const grouped = useMemo(() => {
    const groups = new Map<string, SearchResultItem[]>();
    for (const item of filtered.slice(0, visibleCount)) {
      const key = SEARCH_ENTITY_LABELS[item.entity_type];
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return Array.from(groups.entries());
  }, [filtered, visibleCount]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = inputValue.trim();
    if (q.length < 2) return;
    router.push(`/recherche?q=${encodeURIComponent(q)}`);
  }

  return (
    <div className="mx-auto max-w-4xl px-6 py-8">
      <form onSubmit={handleSubmit} className="mb-6 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="Rechercher dans Wenoble…"
            className="pl-9"
          />
        </div>
        <Button type="submit">Rechercher</Button>
      </form>

      {query.trim().length < 2 ? (
        <p className="text-sm text-muted-foreground">Saisis au moins deux caractères pour lancer une recherche.</p>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-heading text-lg font-semibold text-foreground">
                Résultats pour « {query} »
              </h1>
              <p className="text-sm text-muted-foreground">
                {filtered.length} résultat{filtered.length > 1 ? "s" : ""}
              </p>
            </div>
            <Select value={sort} onValueChange={(v) => v && setSort(v as SortMode)}>
              <SelectTrigger className="w-44">
                <SelectValue placeholder="Pertinence">
                  {(v: string | null) =>
                    ({ relevance: "Pertinence", recent: "Plus récent", oldest: "Plus ancien", alpha: "Alphabétique" }[v ?? "relevance"])
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="relevance">Pertinence</SelectItem>
                <SelectItem value="recent">Plus récent</SelectItem>
                <SelectItem value="oldest">Plus ancien</SelectItem>
                <SelectItem value="alpha">Alphabétique</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="mb-6 flex flex-wrap gap-2">
            {MODULE_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => {
                  setModule(f.key);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  module === f.key
                    ? "border-accent-orange bg-accent-orange text-white"
                    : "border-border bg-transparent text-muted-foreground hover:bg-muted"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <p className="font-medium text-foreground">Aucun résultat pour « {query} »</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Vérifie l&apos;orthographe, retire un filtre, ou essaie une autre requête.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {grouped.map(([groupLabel, items]) => (
                <div key={groupLabel}>
                  <h2 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {groupLabel} · {items.length}
                  </h2>
                  <div className="space-y-1.5">
                    {items.map((item) => {
                      const Icon = SEARCH_ENTITY_ICONS[item.entity_type];
                      return (
                        <Link
                          key={`${item.entity_type}:${item.id}`}
                          href={item.url}
                          className="flex items-start gap-3 rounded-lg border border-border p-3 transition-colors hover:bg-muted"
                        >
                          <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-medium text-foreground">{item.title}</span>
                              {item.status && (
                                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                                  {item.status}
                                </span>
                              )}
                            </div>
                            {item.subtitle && <p className="truncate text-sm text-muted-foreground">{item.subtitle}</p>}
                            {item.snippet && <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.snippet}</p>}
                            {item.metadata.responsible && (
                              <p className="mt-0.5 text-xs text-muted-foreground">Responsable : {item.metadata.responsible}</p>
                            )}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              {visibleCount < filtered.length && (
                <div className="flex justify-center pt-2">
                  <Button variant="outline" onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}>
                    Afficher plus ({filtered.length - visibleCount} restants)
                  </Button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
