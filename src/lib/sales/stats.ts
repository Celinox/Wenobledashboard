import type { DealStageTransition, LossReason } from "@/lib/crm/types";
import type { SalesDeal, SalesStage } from "@/lib/sales/queries";
import { isOneShotRevenue } from "@/lib/sales/definitions";

export type SalesStatsFilters = {
  ownerId?: string;
  source?: string;
  sinceDate?: string; // ISO date, filtre sur created_at
  untilDate?: string;
  status?: "open" | "won" | "lost";
  revenueType?: "one_shot" | "recurring";
};

export function applySalesFilters(
  deals: SalesDeal[],
  filters: SalesStatsFilters
): SalesDeal[] {
  return deals.filter((deal) => {
    if (filters.ownerId && deal.owner?.id !== filters.ownerId) return false;
    if (filters.source && (deal.source ?? "") !== filters.source) return false;
    if (filters.sinceDate && deal.created_at < filters.sinceDate) return false;
    if (filters.untilDate && deal.created_at > filters.untilDate) return false;
    if (filters.status && deal.status !== filters.status) return false;
    if (filters.revenueType && (deal.revenue_type ?? "one_shot") !== filters.revenueType)
      return false;
    return true;
  });
}

// Traduit un préréglage de période en bornes ISO, pour un filtre catégoriel
// (aujourd'hui/semaine/mois/trimestre/année) plutôt qu'un simple "N derniers jours".
export function periodToRange(
  period: string,
  now: Date,
  custom?: { from?: string; to?: string }
): { sinceDate?: string; untilDate?: string } {
  const start = new Date(now);
  switch (period) {
    case "today":
      start.setHours(0, 0, 0, 0);
      return { sinceDate: start.toISOString() };
    case "week": {
      const day = start.getDay() || 7;
      start.setDate(start.getDate() - day + 1);
      start.setHours(0, 0, 0, 0);
      return { sinceDate: start.toISOString() };
    }
    case "month":
      return { sinceDate: new Date(now.getFullYear(), now.getMonth(), 1).toISOString() };
    case "quarter": {
      const quarter = Math.floor(now.getMonth() / 3);
      return { sinceDate: new Date(now.getFullYear(), quarter * 3, 1).toISOString() };
    }
    case "year":
      return { sinceDate: new Date(now.getFullYear(), 0, 1).toISOString() };
    case "custom":
      return {
        sinceDate: custom?.from ? new Date(custom.from).toISOString() : undefined,
        // Borne de fin incluse jusqu'à la fin de la journée, sinon minuit exclut
        // quasiment toute la dernière journée sélectionnée.
        untilDate: custom?.to ? new Date(`${custom.to}T23:59:59.999`).toISOString() : undefined,
      };
    default:
      return {};
  }
}

function daysBetween(a: string, b: string) {
  return Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);
}

export type SalesStats = {
  stageCounts: Record<string, number>;
  totalOpen: number;
  wonCount: number;
  lostCount: number;
  montantSigne: number;
  panierMoyen: number;
  tauxClosingGlobal: number | null;
  dureeMoyenneCycleJours: number | null;
  passage: {
    r1ToR2: { fromCount: number; toCount: number; rate: number | null };
    r2ToR3: { fromCount: number; toCount: number; rate: number | null };
    r2ToGagne: { fromCount: number; toCount: number; rate: number | null };
    r3ToGagne: { fromCount: number; toCount: number; rate: number | null };
  };
  pertes: { reason: LossReason; label: string; count: number; percent: number }[];
  parcours: {
    avecR3: { count: number; dureeMoyenneJours: number | null };
    sansR3: { count: number; dureeMoyenneJours: number | null };
  };
  sourceBreakdown: SourceStat[];
};

// "Non calculable" (pas de valeur numérique trompeuse) quand aucune affaire n'est
// encore clôturée pour cette source — distinct de "0 %", qui laisserait croire à
// un vrai échec de conversion.
export type SourceStat = {
  source: string;
  r1: number;
  r2: number;
  r3: number;
  won: number;
  lost: number;
  open: number;
  closingRate: number | null;
  montantSigne: number;
  panierMoyen: number;
  percentOfR1: number;
};

const LOSS_REASON_LABELS: Record<LossReason, string> = {
  budget_insufficient: "Budget insuffisant",
  priority_postponed: "Priorité reportée",
  no_response: "Absence de réponse",
  competition: "Concurrence",
  offer_not_suited: "Offre non adaptée",
  timeline_too_long: "Délai trop long",
  internal_decision: "Décision interne",
  duplicate: "Doublon",
  other: "Autre",
};

export function computeSalesStats(
  deals: SalesDeal[],
  transitions: DealStageTransition[],
  stages: SalesStage[]
): SalesStats {
  const stageNameById = new Map(stages.map((s) => [s.id, s.name]));

  // Une affaire archivée ne compte dans aucune étape — même définition que sur
  // l'accueil (countOpenInStage), pour que le chiffre ne diverge jamais entre les pages.
  const stageCounts: Record<string, number> = {};
  for (const stage of stages) stageCounts[stage.name] = 0;
  for (const deal of deals) {
    if (deal.is_archived) continue;
    const name = stageNameById.get(deal.stage_id);
    if (name) stageCounts[name] = (stageCounts[name] ?? 0) + 1;
  }

  const dealIds = new Set(deals.map((d) => d.id));
  const relevantTransitions = transitions.filter((t) => dealIds.has(t.deal_id));

  // Ensemble des étapes atteintes par chaque affaire (via transitions comptabilisées
  // ou via sa position actuelle, pour couvrir les affaires créées directement dans une étape).
  const reachedStages = new Map<string, Set<string>>();
  function markReached(dealId: string, stageName: string) {
    if (!reachedStages.has(dealId)) reachedStages.set(dealId, new Set());
    reachedStages.get(dealId)!.add(stageName);
  }
  for (const deal of deals) {
    const name = stageNameById.get(deal.stage_id);
    if (name) markReached(deal.id, name);
  }
  for (const t of relevantTransitions) {
    if (!t.included_in_stats) continue;
    if (t.to_stage) markReached(t.deal_id, t.to_stage.name);
  }

  function countReached(stageName: string) {
    let count = 0;
    for (const stagesReached of reachedStages.values()) {
      if (stagesReached.has(stageName)) count++;
    }
    return count;
  }

  function countReachedAndWon(stageName: string) {
    let count = 0;
    for (const deal of deals) {
      if (deal.sales_status === "won" && reachedStages.get(deal.id)?.has(stageName)) count++;
    }
    return count;
  }

  const rate = (numerator: number, denominator: number) =>
    denominator > 0 ? numerator / denominator : null;

  const r1Count = countReached("R1");
  const r2Count = countReached("R2");
  const r3Count = countReached("R3");

  // sales_status est la seule source de vérité pour gagné/perdu côté Vente
  // (cf. queries.ts) — jamais le champ legacy deal.status.
  const wonDeals = deals.filter((d) => d.sales_status === "won");
  const lostDeals = deals.filter((d) => d.sales_status === "lost");

  // Le CA signé n'inclut que le revenu ponctuel — jamais mélangé au récurrent,
  // même règle que sur l'accueil (signedOneShotRevenueForYear).
  const wonOneShotDeals = wonDeals.filter((d) => isOneShotRevenue(d));
  const montantSigne = wonOneShotDeals.reduce((sum, d) => sum + (d.amount ?? 0), 0);
  const panierMoyen = wonOneShotDeals.length > 0 ? montantSigne / wonOneShotDeals.length : 0;

  const closingDenominator = wonDeals.length + lostDeals.length;
  const tauxClosingGlobal = rate(wonDeals.length, closingDenominator);

  const cycleDurations = wonDeals
    .filter((d) => d.won_at)
    .map((d) => daysBetween(d.created_at, d.won_at!));
  const dureeMoyenneCycleJours =
    cycleDurations.length > 0
      ? cycleDurations.reduce((a, b) => a + b, 0) / cycleDurations.length
      : null;

  const pertesByReason = new Map<LossReason, number>();
  for (const deal of lostDeals) {
    const reason = deal.loss_reason ?? "other";
    pertesByReason.set(reason, (pertesByReason.get(reason) ?? 0) + 1);
  }
  const pertes = Array.from(pertesByReason.entries())
    .map(([reason, count]) => ({
      reason,
      label: LOSS_REASON_LABELS[reason],
      count,
      percent: lostDeals.length > 0 ? (count / lostDeals.length) * 100 : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const wonWithR3 = wonDeals.filter((d) => reachedStages.get(d.id)?.has("R3"));
  const wonWithoutR3 = wonDeals.filter((d) => !reachedStages.get(d.id)?.has("R3"));

  function avgCycle(list: SalesDeal[]) {
    const durations = list.filter((d) => d.won_at).map((d) => daysBetween(d.created_at, d.won_at!));
    return durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : null;
  }

  // "Source non renseignée" est un regroupement explicite et distinct de "Autre"
  // (qui reste un choix possible dans la liste des sources elle-même).
  function sourceKey(deal: SalesDeal) {
    return deal.source?.trim() || "Non renseignée";
  }

  const dealsBySource = new Map<string, SalesDeal[]>();
  for (const deal of deals) {
    const key = sourceKey(deal);
    if (!dealsBySource.has(key)) dealsBySource.set(key, []);
    dealsBySource.get(key)!.push(deal);
  }

  const sourceBreakdown: SourceStat[] = Array.from(dealsBySource.entries())
    .map(([source, sourceDeals]) => {
      const sourceR1 = sourceDeals.filter((d) => reachedStages.get(d.id)?.has("R1")).length;
      const sourceR2 = sourceDeals.filter((d) => reachedStages.get(d.id)?.has("R2")).length;
      const sourceR3 = sourceDeals.filter((d) => reachedStages.get(d.id)?.has("R3")).length;
      const sourceWon = sourceDeals.filter((d) => d.sales_status === "won");
      const sourceLost = sourceDeals.filter((d) => d.sales_status === "lost");
      const sourceOpen = sourceDeals.filter((d) => d.status === "open" && !d.is_archived).length;
      const sourceWonOneShot = sourceWon.filter((d) => isOneShotRevenue(d));
      const sourceMontantSigne = sourceWonOneShot.reduce((sum, d) => sum + (d.amount ?? 0), 0);

      return {
        source,
        r1: sourceR1,
        r2: sourceR2,
        r3: sourceR3,
        won: sourceWon.length,
        lost: sourceLost.length,
        open: sourceOpen,
        closingRate: rate(sourceWon.length, sourceWon.length + sourceLost.length),
        montantSigne: sourceMontantSigne,
        panierMoyen: sourceWonOneShot.length > 0 ? sourceMontantSigne / sourceWonOneShot.length : 0,
        percentOfR1: r1Count > 0 ? (sourceR1 / r1Count) * 100 : 0,
      };
    })
    .sort((a, b) => b.r1 - a.r1);

  const r2WonCount = countReachedAndWon("R2");
  const r3WonCount = countReachedAndWon("R3");

  return {
    stageCounts,
    totalOpen: deals.filter((d) => d.status === "open" && !d.is_archived).length,
    wonCount: wonDeals.length,
    lostCount: lostDeals.length,
    montantSigne,
    panierMoyen,
    tauxClosingGlobal,
    dureeMoyenneCycleJours,
    passage: {
      r1ToR2: { fromCount: r1Count, toCount: r2Count, rate: rate(r2Count, r1Count) },
      r2ToR3: { fromCount: r2Count, toCount: r3Count, rate: rate(r3Count, r2Count) },
      r2ToGagne: { fromCount: r2Count, toCount: r2WonCount, rate: rate(r2WonCount, r2Count) },
      r3ToGagne: { fromCount: r3Count, toCount: r3WonCount, rate: rate(r3WonCount, r3Count) },
    },
    pertes,
    parcours: {
      avecR3: { count: wonWithR3.length, dureeMoyenneJours: avgCycle(wonWithR3) },
      sansR3: { count: wonWithoutR3.length, dureeMoyenneJours: avgCycle(wonWithoutR3) },
    },
    sourceBreakdown,
  };
}
