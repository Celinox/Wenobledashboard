"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Clock, X, ArrowRight } from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { runGlobalSearch } from "@/lib/search/actions";
import { SEARCH_ENTITY_LABELS, SEARCH_MODULE_LABELS, type SearchResultItem } from "@/lib/search/types";
import { SEARCH_ENTITY_ICONS } from "./entity-icon";
import { useRecentSearches } from "./use-recent-searches";

const QUICK_ACTIONS = [
  { label: "Ouvrir Mon travail commercial", url: "/mon-travail/commercial" },
  { label: "Ouvrir Mon travail interne", url: "/mon-travail/interne" },
  { label: "Ouvrir Mon travail client", url: "/mon-travail/client" },
  { label: "Voir tous les projets clients", url: "/projets-clients/projets" },
  { label: "Voir les projets internes", url: "/projets-internes/projets" },
  { label: "Gérer les sources", url: "/ventes/sources" },
  { label: "Paramètres > Connexions", url: "/parametres/connexions" },
];

const MAX_PER_GROUP = 5;

function groupResults(items: SearchResultItem[]) {
  const groups = new Map<string, SearchResultItem[]>();
  for (const item of items) {
    const key = SEARCH_ENTITY_LABELS[item.entity_type];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return Array.from(groups.entries());
}

export function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [errored, setErrored] = useState(false);
  const requestId = useRef(0);
  const { recent, push, remove, clear } = useRecentSearches();

  useEffect(() => {
    function onKeydown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeydown);
    return () => window.removeEventListener("keydown", onKeydown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      setErrored(false);
      return;
    }
    const id = ++requestId.current;
    setLoading(true);
    setErrored(false);
    const timer = setTimeout(() => {
      runGlobalSearch(trimmed, 8)
        .then((items) => {
          if (id !== requestId.current) return;
          setResults(items);
        })
        .catch(() => {
          if (id !== requestId.current) return;
          setErrored(true);
        })
        .finally(() => {
          if (id !== requestId.current) return;
          setLoading(false);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [query, open]);

  const grouped = useMemo(() => groupResults(results), [results]);

  const handleSelect = useCallback(
    (item: SearchResultItem) => {
      push(query);
      setOpen(false);
      setQuery("");
      router.push(item.url);
    },
    [push, query, router]
  );

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) setQuery("");
  }

  function seeAllResults() {
    const q = query.trim();
    if (q.length < 2) return;
    push(q);
    setOpen(false);
    setQuery("");
    router.push(`/recherche?q=${encodeURIComponent(q)}`);
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-8 w-full max-w-xs justify-between gap-2 rounded-lg border-input/40 bg-input/20 px-2.5 text-sm font-normal text-muted-foreground shadow-none hover:bg-input/30"
      >
        <span className="flex items-center gap-2">
          <Search className="size-4" />
          Rechercher dans Wenoble…
        </span>
        <kbd className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {typeof navigator !== "undefined" && navigator.platform?.toLowerCase().includes("mac") ? "⌘K" : "Ctrl K"}
        </kbd>
      </Button>

      <CommandDialog open={open} onOpenChange={handleOpenChange} title="Recherche Wenoble" description="Rechercher dans tout Wenoble" className="sm:max-w-xl">
        <Command shouldFilter={false}>
        <CommandInput
          value={query}
          onValueChange={setQuery}
          placeholder="Rechercher dans Wenoble… (type:tâche, client:…, responsable:…, statut:…)"
        />
        <CommandList>
          {query.trim().length < 2 ? (
            <>
              {recent.length > 0 && (
                <CommandGroup heading="Recherches récentes">
                  {recent.map((r) => (
                    <CommandItem key={r.query} onSelect={() => setQuery(r.query)} className="justify-between">
                      <span className="flex items-center gap-2">
                        <Clock className="size-3.5 text-muted-foreground" />
                        {r.query}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(r.query);
                        }}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="size-3.5" />
                      </button>
                    </CommandItem>
                  ))}
                  <CommandItem onSelect={clear} className="text-muted-foreground">
                    Effacer l&apos;historique
                  </CommandItem>
                </CommandGroup>
              )}
              <CommandSeparator />
              <CommandGroup heading="Actions rapides">
                {QUICK_ACTIONS.map((action) => (
                  <CommandItem
                    key={action.url}
                    onSelect={() => {
                      setOpen(false);
                      router.push(action.url);
                    }}
                  >
                    <ArrowRight className="size-3.5 text-muted-foreground" />
                    {action.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : loading ? (
            <div className="py-6 text-center text-sm text-muted-foreground">Recherche en cours…</div>
          ) : errored ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              La recherche n&apos;a pas pu être effectuée. Réessaie.
            </div>
          ) : results.length === 0 ? (
            <CommandEmpty>Aucun résultat pour « {query.trim()} ».</CommandEmpty>
          ) : (
            <>
              {grouped.map(([groupLabel, items]) => (
                <CommandGroup key={groupLabel} heading={`${groupLabel} — ${items.length} résultat${items.length > 1 ? "s" : ""}`}>
                  {items.slice(0, MAX_PER_GROUP).map((item) => {
                    const Icon = SEARCH_ENTITY_ICONS[item.entity_type];
                    return (
                      <CommandItem key={`${item.entity_type}:${item.id}`} value={`${item.entity_type}-${item.id}`} onSelect={() => handleSelect(item)}>
                        <Icon className="size-4 shrink-0 text-muted-foreground" />
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate font-medium text-foreground">{item.title}</span>
                          {item.subtitle && <span className="truncate text-xs text-muted-foreground">{item.subtitle}</span>}
                        </div>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
              <CommandSeparator />
              <CommandGroup>
                <CommandItem onSelect={seeAllResults} className="justify-center text-sm font-medium text-primary">
                  Voir tous les résultats ({results.length}+)
                </CommandItem>
              </CommandGroup>
            </>
          )}
        </CommandList>
        <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
          {SEARCH_MODULE_LABELS.crm} · {SEARCH_MODULE_LABELS.projets_clients} · {SEARCH_MODULE_LABELS.projets_internes} · {SEARCH_MODULE_LABELS.admin}
        </div>
        </Command>
      </CommandDialog>
    </>
  );
}
