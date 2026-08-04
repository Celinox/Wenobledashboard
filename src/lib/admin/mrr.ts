// Moteur de calcul MRR/ARR centralisé — la même logique doit être utilisée
// partout (vue d'ensemble, abonnements, fiches clients, exports, statistiques).
// Ne jamais recalculer différemment le MRR ailleurs dans l'application.
import type { Subscription, SubscriptionAmountHistoryEntry, SubscriptionFrequency } from "./types";

export function monthsForFrequency(
  frequency: SubscriptionFrequency,
  customIntervalMonths: number | null
): number {
  switch (frequency) {
    case "monthly":
      return 1;
    case "quarterly":
      return 3;
    case "biannual":
      return 6;
    case "annual":
      return 12;
    case "custom":
      return customIntervalMonths && customIntervalMonths > 0 ? customIntervalMonths : 1;
    default:
      return 1;
  }
}

export function monthlyEquivalentAmount(
  amount: number,
  frequency: SubscriptionFrequency,
  customIntervalMonths: number | null
): number {
  const months = monthsForFrequency(frequency, customIntervalMonths);
  return months > 0 ? amount / months : amount;
}

// Montant en vigueur à une date donnée, en tenant compte de l'historique des
// changements de montant (jamais uniquement le montant courant) — section 8.
export function amountAtDate(
  subscription: Pick<Subscription, "id" | "amount">,
  history: SubscriptionAmountHistoryEntry[],
  atDate: string
): number {
  const relevant = history
    .filter((h) => h.subscription_id === subscription.id)
    .sort((a, b) => (a.effective_date < b.effective_date ? -1 : 1));

  if (relevant.length === 0) return subscription.amount;

  let amount = relevant[0].old_amount;
  for (const entry of relevant) {
    if (entry.effective_date <= atDate) {
      amount = entry.new_amount;
    } else {
      break;
    }
  }
  return amount;
}

// Un abonnement suspendu conserve son MRR contractuel par défaut
// (pause_keeps_mrr = true) ; sinon il est temporairement retiré. Cette règle
// n'est appliquée qu'à la date du jour : nous ne conservons pas d'historique de
// statut (seulement des dates de début/fin + historique de montant), donc le
// calcul historique des pauses passées n'est qu'une approximation — voir le
// compte rendu pour cette limite assumée.
export function isIncludedInMrrAtDate(
  subscription: Pick<
    Subscription,
    "status" | "is_archived" | "start_date" | "end_date" | "pause_keeps_mrr"
  >,
  atDate: string
): boolean {
  if (subscription.is_archived) return false;
  if (subscription.status === "draft" || subscription.status === "cancelled") return false;
  if (subscription.start_date > atDate) return false;
  if (subscription.end_date && subscription.end_date < atDate) return false;
  if (subscription.status === "paused" && !subscription.pause_keeps_mrr) return false;
  return true;
}

export function computeMrrAtDate(
  subscriptions: Subscription[],
  history: SubscriptionAmountHistoryEntry[],
  atDate: string
): number {
  let mrr = 0;
  for (const sub of subscriptions) {
    if (!isIncludedInMrrAtDate(sub, atDate)) continue;
    const amount = amountAtDate(sub, history, atDate);
    mrr += monthlyEquivalentAmount(amount, sub.frequency, sub.custom_interval_months);
  }
  return Math.round(mrr * 100) / 100;
}

export type MrrMovements = {
  newMrr: number;
  expansion: number;
  contraction: number;
  churned: number;
  netNew: number;
};

// Nouveau MRR / expansion / contraction / MRR perdu entre deux dates —
// section 7. netNew = newMrr + expansion - contraction - churned.
export function computeMrrMovements(
  subscriptions: Subscription[],
  history: SubscriptionAmountHistoryEntry[],
  periodStart: string,
  periodEnd: string
): MrrMovements {
  let newMrr = 0;
  let expansion = 0;
  let contraction = 0;
  let churned = 0;

  for (const sub of subscriptions) {
    const includedAtStart = isIncludedInMrrAtDate(sub, periodStart);
    const includedAtEnd = isIncludedInMrrAtDate(sub, periodEnd);
    const amountStart = includedAtStart
      ? monthlyEquivalentAmount(amountAtDate(sub, history, periodStart), sub.frequency, sub.custom_interval_months)
      : 0;
    const amountEnd = includedAtEnd
      ? monthlyEquivalentAmount(amountAtDate(sub, history, periodEnd), sub.frequency, sub.custom_interval_months)
      : 0;

    if (!includedAtStart && includedAtEnd) {
      newMrr += amountEnd;
    } else if (includedAtStart && !includedAtEnd) {
      churned += amountStart;
    } else if (includedAtStart && includedAtEnd) {
      if (amountEnd > amountStart) expansion += amountEnd - amountStart;
      else if (amountEnd < amountStart) contraction += amountStart - amountEnd;
    }
  }

  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    newMrr: round(newMrr),
    expansion: round(expansion),
    contraction: round(contraction),
    churned: round(churned),
    netNew: round(newMrr + expansion - contraction - churned),
  };
}

export function computeArr(mrr: number): number {
  return Math.round(mrr * 12 * 100) / 100;
}

export function countActiveSubscriptionsAtDate(subscriptions: Subscription[], atDate: string): number {
  return subscriptions.filter((s) => isIncludedInMrrAtDate(s, atDate)).length;
}

export function averageRecurringBasket(subscriptions: Subscription[], atDate: string): number {
  const active = subscriptions.filter((s) => isIncludedInMrrAtDate(s, atDate));
  if (active.length === 0) return 0;
  const total = active.reduce(
    (sum, s) => sum + monthlyEquivalentAmount(s.amount, s.frequency, s.custom_interval_months),
    0
  );
  return Math.round((total / active.length) * 100) / 100;
}
