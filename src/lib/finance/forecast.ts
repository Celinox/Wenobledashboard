// Prévisionnel (Phase B5) — 3 scénarios bâtis sur des hypothèses éditables
// par l'utilisateur (jamais inventées), des charges fixes réellement
// détectées (recurring.ts) et une moyenne réelle des charges variables
// récentes. Chaque valeur produite ici doit être étiquetée "Prévisionnel"
// ou "Calculé" côté UI (DataProvenanceBadge), jamais confondue avec du réel.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMonthlySeries, toLocalIsoDate } from "./monthly-analytics";
import { getCategoryEvolution } from "./analytics";
import { detectRecurringCharges } from "./recurring";

export type ForecastAssumptions = {
  expectedMonthlyRecurringRevenue: number;
  expectedOneShotRevenueNextMonth: number;
  growthRatePct: number;
};

const DEFAULT_ASSUMPTIONS: ForecastAssumptions = { expectedMonthlyRecurringRevenue: 0, expectedOneShotRevenueNextMonth: 0, growthRatePct: 0 };

export async function getForecastAssumptions(supabase: SupabaseClient, workspaceId: string): Promise<ForecastAssumptions> {
  const { data } = await supabase
    .from("finance_forecast_assumptions")
    .select("expected_monthly_recurring_revenue, expected_one_shot_revenue_next_month, growth_rate_pct")
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return DEFAULT_ASSUMPTIONS;
  return {
    expectedMonthlyRecurringRevenue: Number(data.expected_monthly_recurring_revenue),
    expectedOneShotRevenueNextMonth: Number(data.expected_one_shot_revenue_next_month),
    growthRatePct: Number(data.growth_rate_pct),
  };
}

export type ForecastScenarioKey = "prudent" | "central" | "optimiste";
export type ForecastMonthPoint = { month: string; recurringRevenue: number; oneShotRevenue: number; fixedExpenses: number; variableExpenses: number; ebitda: number };
export type ForecastResult = Record<ForecastScenarioKey, ForecastMonthPoint[]>;

// Facteur explicite de prudence/optimisme appliqué au seul CA (les charges
// connues ne varient pas selon le scénario — hypothèse conservatrice
// documentée, pas une extrapolation cachée).
const SCENARIO_FACTORS: Record<ForecastScenarioKey, number> = { prudent: 0.9, central: 1.0, optimiste: 1.1 };
const SCENARIOS: ForecastScenarioKey[] = ["prudent", "central", "optimiste"];

export async function computeForecast(supabase: SupabaseClient, workspaceId: string, monthsAhead = 6): Promise<ForecastResult> {
  const [assumptions, recurringCharges, recentSeries] = await Promise.all([
    getForecastAssumptions(supabase, workspaceId),
    detectRecurringCharges(supabase, workspaceId),
    getMonthlySeries(supabase, workspaceId, 3),
  ]);
  const fixedExpenses = recurringCharges.reduce((s, c) => s + c.monthlyRunRate, 0);
  const avgVariableExpenses = recentSeries.length > 0 ? recentSeries.reduce((s, m) => s + m.variableExpenses, 0) / recentSeries.length : 0;

  const now = new Date();
  const result = {} as ForecastResult;
  for (const scenario of SCENARIOS) {
    const factor = SCENARIO_FACTORS[scenario];
    const points: ForecastMonthPoint[] = [];
    for (let i = 1; i <= monthsAhead; i++) {
      const monthStart = new Date(now.getFullYear(), now.getMonth() + i, 1);
      const growthAdjustment = Math.pow(1 + assumptions.growthRatePct / 100, i / 12);
      const recurringRevenue = assumptions.expectedMonthlyRecurringRevenue * factor * growthAdjustment;
      const oneShotRevenue = i === 1 ? assumptions.expectedOneShotRevenueNextMonth * factor : 0;
      const ebitda = recurringRevenue + oneShotRevenue - fixedExpenses - avgVariableExpenses;
      points.push({ month: toLocalIsoDate(monthStart), recurringRevenue, oneShotRevenue, fixedExpenses, variableExpenses: avgVariableExpenses, ebitda });
    }
    result[scenario] = points;
  }
  return result;
}

export type WeeklyCashPoint = { weekStart: string; balance: number };

/**
 * Trésorerie à 13 semaines — ancrée sur le solde bancaire réel actuel,
 * projetée semaine par semaine en retirant le run-rate récurrent (réparti
 * sur 4,33 semaines/mois) et les charges à échéance connue
 * (finance_expenses.due_date, statut "pending"). Granularité hebdomadaire
 * assumée — jamais un chiffre par jour, la précision réelle des données ne
 * le justifie pas.
 */
export async function getCashForecast13Weeks(supabase: SupabaseClient, workspaceId: string): Promise<WeeklyCashPoint[]> {
  const [{ data: accounts }, recurringCharges, { data: expenses }] = await Promise.all([
    supabase.from("finance_bank_accounts").select("current_balance").eq("workspace_id", workspaceId).eq("is_active", true),
    detectRecurringCharges(supabase, workspaceId),
    supabase.from("finance_expenses").select("amount_including_tax, due_date").eq("workspace_id", workspaceId).eq("status", "pending"),
  ]);
  let balance = (accounts ?? []).reduce((s, a) => s + Number(a.current_balance ?? 0), 0);
  const weeklyRecurringOut = recurringCharges.reduce((s, c) => s + c.monthlyRunRate, 0) / 4.33;

  const now = new Date();
  const weekStart0 = new Date(now);
  weekStart0.setDate(now.getDate() - now.getDay());

  const points: WeeklyCashPoint[] = [];
  for (let w = 0; w < 13; w++) {
    const weekStart = new Date(weekStart0);
    weekStart.setDate(weekStart0.getDate() + w * 7);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 7);
    const dueThisWeek = (expenses ?? [])
      .filter((e) => {
        if (!e.due_date) return false;
        const d = new Date(e.due_date as string);
        return d >= weekStart && d < weekEnd;
      })
      .reduce((s, e) => s + Number(e.amount_including_tax), 0);
    balance = balance - weeklyRecurringOut - dueThisWeek;
    points.push({ weekStart: toLocalIsoDate(weekStart), balance });
  }
  return points;
}

export type Runway = { months: number };

/** Runway — uniquement calculé si le cash-flow net moyen des 3 derniers mois est négatif ; sinon null (jamais affiché de façon alarmiste sans raison). */
export async function getRunway(supabase: SupabaseClient, workspaceId: string): Promise<Runway | null> {
  const series = await getMonthlySeries(supabase, workspaceId, 3);
  if (series.length === 0) return null;
  const avgNet = series.reduce((s, m) => s + (m.revenue - m.expenses), 0) / series.length;
  if (avgNet >= 0) return null;

  const { data: accounts } = await supabase.from("finance_bank_accounts").select("current_balance").eq("workspace_id", workspaceId).eq("is_active", true);
  const balance = (accounts ?? []).reduce((s, a) => s + Number(a.current_balance ?? 0), 0);
  return { months: balance / Math.abs(avgNet) };
}

export type BreakEvenPoint = { month: string; realizedRevenue: number; breakEvenRevenue: number | null };

/** Point mort dynamique = charges fixes moyennes / taux de marge sur coûts variables moyen (12 derniers mois). */
export async function getBreakEvenPoint(supabase: SupabaseClient, workspaceId: string, monthsBack = 12): Promise<BreakEvenPoint[]> {
  const series = await getMonthlySeries(supabase, workspaceId, monthsBack);
  if (series.length === 0) return [];
  const avgFixed = series.reduce((s, m) => s + m.fixedExpenses, 0) / series.length;
  const avgRevenue = series.reduce((s, m) => s + m.revenue, 0) / series.length;
  const avgVariable = series.reduce((s, m) => s + m.variableExpenses, 0) / series.length;
  const contributionMarginRatio = avgRevenue > 0 ? 1 - avgVariable / avgRevenue : 0;
  const breakEvenRevenue = contributionMarginRatio > 0 ? avgFixed / contributionMarginRatio : null;
  return series.map((m) => ({ month: m.month, realizedRevenue: m.revenue, breakEvenRevenue }));
}

export type CostStructureItem = { label: string; amount: number; pctOfRevenue: number | null };

export async function getCostStructure(supabase: SupabaseClient, workspaceId: string, monthsBack = 6): Promise<CostStructureItem[]> {
  const series = await getMonthlySeries(supabase, workspaceId, monthsBack);
  const totalRevenue = series.reduce((s, m) => s + m.revenue, 0);
  const totalFixed = series.reduce((s, m) => s + m.fixedExpenses, 0);
  const totalVariable = series.reduce((s, m) => s + m.variableExpenses, 0);
  const pct = (amount: number) => (totalRevenue > 0 ? (amount / totalRevenue) * 100 : null);
  return [
    { label: "Charges fixes", amount: totalFixed, pctOfRevenue: pct(totalFixed) },
    { label: "Charges variables", amount: totalVariable, pctOfRevenue: pct(totalVariable) },
  ];
}

export type CostDriftAlert = { categoryName: string; currentAmount: number; historicalAverage: number; driftPct: number };

const COST_DRIFT_THRESHOLD_PCT = 20; // seuil codé en dur, documenté ici plutôt qu'une UI de configuration séparée (hors scope de ce premier jet)

/** Alerte si une catégorie de charge dépasse sa moyenne historique (5 mois précédents) de plus de COST_DRIFT_THRESHOLD_PCT sur le mois courant. */
export async function getCostDriftAlerts(supabase: SupabaseClient, workspaceId: string): Promise<CostDriftAlert[]> {
  const { months, series } = await getCategoryEvolution(supabase, workspaceId, "6M", 10);
  if (months.length < 2) return [];

  const alerts: CostDriftAlert[] = [];
  for (const s of series) {
    const current = s.values[s.values.length - 1];
    const historical = s.values.slice(0, -1);
    if (historical.length === 0) continue;
    const historicalAverage = historical.reduce((sum, v) => sum + v, 0) / historical.length;
    if (historicalAverage <= 0) continue;
    const driftPct = ((current - historicalAverage) / historicalAverage) * 100;
    if (driftPct >= COST_DRIFT_THRESHOLD_PCT) {
      alerts.push({ categoryName: s.categoryName, currentAmount: current, historicalAverage, driftPct });
    }
  }
  return alerts.sort((a, b) => b.driftPct - a.driftPct);
}
