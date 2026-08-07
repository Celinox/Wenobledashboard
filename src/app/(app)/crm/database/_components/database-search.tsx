"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Loader2, Building2, User } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  searchCommercialDatabase,
  type DatabasePersonResult,
  type DatabaseCompanyResult,
} from "@/lib/crm/database-search";

const DEAL_STATUS_LABEL: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

function dealBadgeLabel(deal: DatabasePersonResult["deals"][number]) {
  if (deal.current_phase === "sales") return "Vente";
  if (deal.current_phase === "closed") return "Historique";
  return DEAL_STATUS_LABEL[deal.status] ?? deal.status;
}

export function DatabaseSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [persons, setPersons] = useState<DatabasePersonResult[]>([]);
  const [companies, setCompanies] = useState<DatabaseCompanyResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      setPersons([]);
      setCompanies([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const requestId = ++requestIdRef.current;
    debounceRef.current = setTimeout(async () => {
      const result = await searchCommercialDatabase(query);
      if (requestId !== requestIdRef.current) return; // requête obsolète (saisie déjà changée)
      setIsSearching(false);
      if ("error" in result) return;
      setPersons(result.persons);
      setCompanies(result.companies);
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query]);

  function openDeal(deal: { id: string; current_phase: "crm" | "sales" | "closed" }) {
    router.push(deal.current_phase === "crm" ? `/crm/affaires?deal=${deal.id}` : `/ventes?deal=${deal.id}`);
  }

  const hasQuery = query.trim().length > 0;
  const hasResults = persons.length > 0 || companies.length > 0;

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nom, e-mail, téléphone ou entreprise…"
          className="pl-9"
          autoFocus
        />
        {isSearching && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      </div>

      {!hasQuery && <p className="text-sm text-muted-foreground">Tape pour rechercher une personne ou une entreprise.</p>}
      {hasQuery && !isSearching && !hasResults && <p className="text-sm text-muted-foreground">Aucun résultat.</p>}

      {companies.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Entreprises</p>
          {companies.map((company) => (
            <div key={company.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
              <span className="flex items-center gap-2">
                <Building2 className="size-4 text-muted-foreground" />
                {company.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {company.prospectCount} contact{company.prospectCount !== 1 ? "s" : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      {persons.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Personnes</p>
          {persons.map((person) => {
            const activeDeals = person.deals.filter((d) => d.status === "open");
            const historicalDeals = person.deals.filter((d) => d.status !== "open");
            return (
              <div key={person.id} className="space-y-2 rounded-md border border-border p-3">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    className="flex items-center gap-2 text-left text-sm font-medium hover:underline"
                    onClick={() => router.push(`/crm/prospects?prospect=${person.id}`)}
                  >
                    <User className="size-4 text-muted-foreground" />
                    {person.firstName} {person.lastName}
                  </button>
                  {person.company && <span className="text-xs text-muted-foreground">{person.company}</span>}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {person.email && <span>{person.email}</span>}
                  {person.phone && <span>{person.phone}</span>}
                </div>
                {person.deals.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeDeals.map((deal) => (
                      <button key={deal.id} type="button" onClick={() => openDeal(deal)}>
                        <Badge variant="secondary">
                          {deal.name} · {dealBadgeLabel(deal)}
                        </Badge>
                      </button>
                    ))}
                    {historicalDeals.length > 0 && (
                      <Badge variant="outline">
                        {historicalDeals.length} affaire{historicalDeals.length !== 1 ? "s" : ""} historique
                        {historicalDeals.length !== 1 ? "s" : ""}
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
