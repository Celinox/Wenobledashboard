// Règles de calcul centralisées — réutilisées par l'accueil, les statistiques,
// les pipelines et les fiches, pour qu'un même chiffre ne diffère jamais d'une
// page à l'autre selon des définitions différentes.
import type { SalesDeal, SalesStage } from "@/lib/sales/queries";

type DealLike = {
  status: string;
  is_archived?: boolean | null;
};

export function isArchived(deal: { is_archived?: boolean | null }) {
  return Boolean(deal.is_archived);
}

// Une affaire est "en cours" si elle est dans son statut ouvert et non archivée.
export function isOpenDeal(deal: DealLike) {
  return deal.status === "open" && !isArchived(deal);
}

export function isWonDeal(deal: DealLike) {
  return deal.status === "won";
}

export function isLostDeal(deal: DealLike) {
  return deal.status === "lost";
}

export function isOneShotRevenue(deal: { revenue_type?: string | null }) {
  return (deal.revenue_type ?? "one_shot") === "one_shot";
}

export function isRecurringRevenue(deal: { revenue_type?: string | null }) {
  return deal.revenue_type === "recurring";
}

export function findStageId(stages: SalesStage[], name: string) {
  return stages.find((s) => s.name === name)?.id ?? null;
}

export function countOpenInStage(deals: { stage_id: string; status: string; is_archived?: boolean | null }[], stageId: string | null) {
  if (!stageId) return 0;
  return deals.filter((d) => d.stage_id === stageId && isOpenDeal(d)).length;
}

// CA signé (réalisé) : affaires gagnées, montant valide, revenu ponctuel, dont la
// date de signature (won_at) tombe dans l'année demandée. Les affaires encore en
// cours ne sont jamais incluses dans le chiffre "réalisé".
export function signedOneShotRevenueForYear(
  deals: {
    status: string;
    amount: number | null;
    revenue_type?: string | null;
    won_at: string | null;
  }[],
  year: number
) {
  return deals
    .filter(
      (d) =>
        isWonDeal(d) &&
        isOneShotRevenue(d) &&
        d.amount != null &&
        d.won_at &&
        new Date(d.won_at).getFullYear() === year
    )
    .reduce((sum, d) => sum + (d.amount ?? 0), 0);
}

// Prévision : montant des affaires encore en cours (non archivées). Ne doit
// jamais être mélangé au chiffre d'affaires réellement signé.
export function forecastRevenue(deals: { status: string; amount: number | null; is_archived?: boolean | null }[]) {
  return deals.filter((d) => isOpenDeal(d)).reduce((sum, d) => sum + (d.amount ?? 0), 0);
}

// Variantes "période libre" (utilisées par les objectifs de CA, qui peuvent
// porter sur un mois/trimestre/plage personnalisée plutôt que l'année civile).
// Une borne "fin" issue d'un simple champ date (ex. period_end, un input <input
// type="date">) n'a pas d'heure : la traiter comme minuit exclurait presque
// toute la dernière journée de la période. On l'étend donc à 23:59:59.999.
function endOfDayTime(dateLike: string) {
  const iso = dateLike.includes("T") ? dateLike : `${dateLike}T23:59:59.999`;
  return new Date(iso).getTime();
}

export function signedOneShotRevenueForRange(
  deals: {
    status: string;
    amount: number | null;
    revenue_type?: string | null;
    won_at: string | null;
    is_archived?: boolean | null;
  }[],
  start: string,
  end: string
) {
  const startTime = new Date(start).getTime();
  const endTime = endOfDayTime(end);
  return deals
    .filter((d) => isWonDeal(d) && isOneShotRevenue(d) && d.amount != null && d.won_at)
    .filter((d) => {
      const t = new Date(d.won_at as string).getTime();
      return t >= startTime && t <= endTime;
    })
    .reduce((sum, d) => sum + (d.amount ?? 0), 0);
}

export function forecastRevenueForRange(
  deals: {
    status: string;
    amount: number | null;
    is_archived?: boolean | null;
    estimated_close_date: string | null;
  }[],
  start: string,
  end: string
) {
  const startTime = new Date(start).getTime();
  const endTime = endOfDayTime(end);
  return deals
    .filter((d) => isOpenDeal(d) && d.amount != null && d.estimated_close_date)
    .filter((d) => {
      const t = new Date(d.estimated_close_date as string).getTime();
      return t >= startTime && t <= endTime;
    })
    .reduce((sum, d) => sum + (d.amount ?? 0), 0);
}

export function recurringTotals(
  deals: {
    revenue_type?: string | null;
    recurring_amount: number | null;
    recurring_frequency: "monthly" | "annual" | null;
    recurring_status?: string | null;
    is_archived?: boolean | null;
  }[]
) {
  const active = deals.filter(
    (d) => isRecurringRevenue(d) && d.recurring_status !== "inactive" && !isArchived(d)
  );
  const monthly = active
    .filter((d) => d.recurring_frequency === "monthly")
    .reduce((sum, d) => sum + (d.recurring_amount ?? 0), 0);
  const annual = active
    .filter((d) => d.recurring_frequency === "annual")
    .reduce((sum, d) => sum + (d.recurring_amount ?? 0), 0);
  return { monthly, annual };
}

type DealForObjective = {
  status: string;
  amount: number | null;
  revenue_type?: string | null;
  won_at: string | null;
  estimated_close_date: string | null;
  is_archived?: boolean | null;
  recurring_amount: number | null;
  recurring_frequency: "monthly" | "annual" | null;
  recurring_status?: string | null;
};

// Calcul du réalisé/prévisionnel pour un objectif de CA, selon le type de revenu
// suivi. Le réalisé ne mélange jamais ponctuel signé et récurrent sous un même
// total, sauf pour le type "total" qui les additionne explicitement par choix
// de l'utilisateur (ce n'est alors pas un mélange accidentel).
export function computeObjectiveProgress(
  objective: { revenue_type: string; period_start: string; period_end: string; amount: number },
  deals: DealForObjective[]
) {
  const { period_start, period_end, revenue_type, amount } = objective;
  let realized = 0;
  let forecast: number | null = null;

  if (revenue_type === "one_shot") {
    realized = signedOneShotRevenueForRange(deals, period_start, period_end);
    forecast = forecastRevenueForRange(deals, period_start, period_end);
  } else if (revenue_type === "recurring_annual") {
    realized = recurringTotals(deals).annual;
  } else if (revenue_type === "recurring_monthly") {
    realized = recurringTotals(deals).monthly;
  } else {
    const oneShot = signedOneShotRevenueForRange(deals, period_start, period_end);
    const recurring = recurringTotals(deals);
    realized = oneShot + recurring.annual + recurring.monthly * 12;
    forecast = forecastRevenueForRange(deals, period_start, period_end);
  }

  const percent = amount > 0 ? (realized / amount) * 100 : 0;
  const remaining = Math.max(0, amount - realized);
  return { realized, forecast, percent, remaining };
}

// Taux de closing : les affaires encore en cours ne sont jamais dans le dénominateur.
export function closingRate(wonCount: number, lostCount: number) {
  const total = wonCount + lostCount;
  return total > 0 ? (wonCount / total) * 100 : null;
}

export type { SalesDeal };
