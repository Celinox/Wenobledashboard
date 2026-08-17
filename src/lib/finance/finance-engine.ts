// Moteur de calcul central — seule source de vérité pour les métriques
// financières mensuelles (encaissements/décaissements/CA/charges/EBITDA).
// Toute page qui a besoin d'un total mensuel doit passer par
// getMonthSummary/getMonthlySeries (monthly-analytics.ts, qui lit ce
// module) plutôt que de recalculer indépendamment sur finance_transactions
// — avant cette correction, le Dashboard recalculait l'EBITDA en JS
// (computePeriodTotals) séparément du RPC utilisé par Analyse
// mensuelle/Historique/Tendances : même règle, deux implémentations qui
// pouvaient diverger. Il n'y en a plus qu'une.
import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { getMonthSummary } from "./monthly-analytics";

/** Seule définition du traitement EBITDA "inclus" — jamais un littéral "included" recopié ailleurs. */
export const EBITDA_INCLUDED_TREATMENT = "included" as const;

export type PeriodTotals = { cashIn: number; cashOut: number; ebitdaIncluded: number; toReviewCount: number };

/**
 * Remplace l'ancien `computePeriodTotals` (boucle JS indépendante) —
 * délègue entièrement à `getMonthSummary`, qui lit le snapshot figé si le
 * mois est validé, sinon le RPC `finance_monthly_summary` (même chemin que
 * Analyse mensuelle/Historique/Tendances). Conserve la forme `PeriodTotals`
 * pour ne pas casser les appelants existants (Dashboard).
 */
export async function getPeriodTotals(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<PeriodTotals> {
  const summary = await getMonthSummary(supabase, workspaceId, monthStart);
  return { cashIn: summary.revenue, cashOut: summary.expenses, ebitdaIncluded: summary.ebitda, toReviewCount: summary.toReviewCount };
}

/** Liste exhaustive des routes Finance à revalider après toute écriture sur finance_transactions/finance_expenses/finance_periods — remplace les listes partielles dupliquées (revalidateFinance()) qui manquaient tendances/prévisionnel/charges-récurrentes. */
export const ALL_FINANCE_PATHS = [
  "/finance",
  "/finance/transactions",
  "/finance/charges",
  "/finance/charges-recurrentes",
  "/finance/analyse-mensuelle",
  "/finance/historique",
  "/finance/tendances",
  "/finance/previsionnel",
  "/finance/parametres",
] as const;

export type ChargeTypeBreakdown = { fixed: number; variable: number; exceptional: number; investment: number; toDetermine: number };

/**
 * Répartition des débits du mois par type de charge — utilisée par la page
 * Charges (Vue d'ensemble). Le RPC `finance_monthly_summary` ne calcule que
 * fixed/variable ; exceptionnel/investissement sont nécessaires ici en plus,
 * donc une requête dédiée plutôt qu'une modification du RPC partagé.
 */
export async function getChargeTypeBreakdown(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<ChargeTypeBreakdown> {
  const monthIso = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}-${String(monthStart.getDate()).padStart(2, "0")}`;
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
  const monthEndIso = `${monthEnd.getFullYear()}-${String(monthEnd.getMonth() + 1).padStart(2, "0")}-${String(monthEnd.getDate()).padStart(2, "0")}`;

  const { data } = await supabase
    .from("finance_transactions")
    .select("amount, charge_type")
    .eq("workspace_id", workspaceId)
    .eq("direction", "debit")
    .gte("occurred_at", monthIso)
    .lt("occurred_at", monthEndIso);

  const breakdown: ChargeTypeBreakdown = { fixed: 0, variable: 0, exceptional: 0, investment: 0, toDetermine: 0 };
  for (const row of data ?? []) {
    const amount = Number(row.amount);
    switch (row.charge_type) {
      case "fixed":
        breakdown.fixed += amount;
        break;
      case "variable":
        breakdown.variable += amount;
        break;
      case "exceptional":
        breakdown.exceptional += amount;
        break;
      case "investment":
        breakdown.investment += amount;
        break;
      default:
        breakdown.toDetermine += amount;
    }
  }
  return breakdown;
}

/** Revalide TOUTES les pages Finance — à appeler après toute écriture sur finance_transactions/finance_expenses/finance_periods, quelle que soit l'action d'origine (classification, resynchro Qonto, clôture...). */
export function revalidateAllFinancePaths(): void {
  for (const path of ALL_FINANCE_PATHS) revalidatePath(path);
}

// Routes dont les agrégations sont coûteuses à reconstruire (plusieurs
// passes sur l'historique complet — cf. src/lib/finance/analytics.ts) et
// dont la fraîcheur immédiate importe moins qu'une réponse rapide (faille
// de performance corrigée, cf. audit) : un simple changement de catégorie
// sur une transaction n'a pas besoin de les recalculer à chaque clic.
const HEAVY_FINANCE_PATHS = ["/finance/tendances", "/finance/previsionnel", "/finance/historique"] as const;
const LIGHT_FINANCE_PATHS = ALL_FINANCE_PATHS.filter((p) => !(HEAVY_FINANCE_PATHS as readonly string[]).includes(p));

/**
 * Revalidation "légère" — pour les écritures unitaires qui ne changent que
 * la classification/le rapprochement d'une transaction déjà existante
 * (validation, ignorer une suggestion, règle de classification). Ne touche
 * pas les pages d'agrégation lourdes ; ces dernières restent fraîches au
 * prochain `revalidateAllFinancePaths()` (webhook Qonto, clôture de
 * période, resynchro complète).
 */
export function revalidateFinanceLight(): void {
  for (const path of LIGHT_FINANCE_PATHS) revalidatePath(path);
}
