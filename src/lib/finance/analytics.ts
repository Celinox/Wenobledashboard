// Analytics étendues (Phase B3 du chantier V3) — étend monthly-analytics.ts
// sans dupliquer sa logique (réutilise le RPC finance_monthly_summary et
// toLocalIsoDate/monthKey). Toute figure "trésorerie" reconstruite ici est
// une approximation ancrée sur le solde bancaire réel actuel — jamais
// présentée comme un relevé bancaire historique réel (le module ne stocke
// pas de solde quotidien), toujours étiquetée "Calculé" dans l'UI.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMonthlySeries, getMonthSummary, toLocalIsoDate, type MonthlySummary } from "./monthly-analytics";
import { EBITDA_INCLUDED_TREATMENT } from "./finance-engine";

export type RangePreset = "3M" | "6M" | "12M" | "24M" | "YTD" | "ALL";

export function monthsBackForRange(range: RangePreset): number {
  const now = new Date();
  switch (range) {
    case "3M":
      return 3;
    case "6M":
      return 6;
    case "12M":
      return 12;
    case "24M":
      return 24;
    case "YTD":
      return now.getMonth() + 1;
    case "ALL":
      return 60; // plafond raisonnable (5 ans) plutôt qu'une requête non bornée
  }
}

export async function getExtendedSeries(supabase: SupabaseClient, workspaceId: string, range: RangePreset): Promise<MonthlySummary[]> {
  return getMonthlySeries(supabase, workspaceId, monthsBackForRange(range));
}

export type MovingAveragePoint = { month: string; value: number | null };

/** Moyenne mobile sur `window` points — utilitaire pur, pas de requête. Les premiers points (fenêtre incomplète) sont `null`, jamais une moyenne partielle silencieusement présentée comme complète. */
export function getMovingAverage(series: MonthlySummary[], field: keyof Pick<MonthlySummary, "revenue" | "expenses" | "ebitda">, window = 3): MovingAveragePoint[] {
  return series.map((point, i) => {
    if (i < window - 1) return { month: point.month, value: null };
    const slice = series.slice(i - window + 1, i + 1);
    const avg = slice.reduce((s, p) => s + p[field], 0) / window;
    return { month: point.month, value: avg };
  });
}

export type YoYComparison = { revenuePctYoY: number | null; expensesPctYoY: number | null; ebitdaPctYoY: number | null };

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

/** Comparaison au même mois de l'année précédente (N-1), en plus du M/M-1 déjà couvert par getMonthlyComparison. */
export async function getYoYComparison(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<YoYComparison> {
  const sameMonthLastYear = new Date(monthStart.getFullYear() - 1, monthStart.getMonth(), 1);
  const [current, lastYear] = await Promise.all([getMonthSummary(supabase, workspaceId, monthStart), getMonthSummary(supabase, workspaceId, sameMonthLastYear)]);
  return {
    revenuePctYoY: pctChange(current.revenue, lastYear.revenue),
    expensesPctYoY: pctChange(current.expenses, lastYear.expenses),
    ebitdaPctYoY: pctChange(current.ebitda, lastYear.ebitda),
  };
}

export type BalanceTrajectoryPoint = { month: string; startBalance: number; endBalance: number };

/**
 * Trajectoire de trésorerie reconstruite : ancrée sur le solde bancaire réel
 * actuel (somme des comptes actifs), puis remontée mois par mois en
 * soustrayant le flux net (revenue - expenses) de chaque mois. Seul le point
 * le plus récent est un solde réel — tous les autres sont "Calculé"
 * (provenance à afficher explicitement côté UI, cf. DataProvenanceBadge).
 */
export async function getCashTrajectory(supabase: SupabaseClient, workspaceId: string, range: RangePreset): Promise<BalanceTrajectoryPoint[]> {
  const [series, { data: accounts }] = await Promise.all([
    getExtendedSeries(supabase, workspaceId, range),
    supabase.from("finance_bank_accounts").select("current_balance").eq("workspace_id", workspaceId).eq("is_active", true),
  ]);
  const currentRealBalance = (accounts ?? []).reduce((s, a) => s + Number(a.current_balance ?? 0), 0);

  const points: BalanceTrajectoryPoint[] = [];
  let endBalance = currentRealBalance;
  for (let i = series.length - 1; i >= 0; i--) {
    const m = series[i];
    const netFlow = m.revenue - m.expenses;
    const startBalance = endBalance - netFlow;
    points.unshift({ month: m.month, startBalance, endBalance });
    endBalance = startBalance;
  }
  return points;
}

export type CashBridge = { month: string; startBalance: number; cashIn: number; fixedOut: number; variableOut: number; endBalance: number };

export async function getCashBridge(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<CashBridge> {
  const monthIso = toLocalIsoDate(monthStart);
  const [trajectory, summary] = await Promise.all([getCashTrajectory(supabase, workspaceId, "24M"), getMonthSummary(supabase, workspaceId, monthStart)]);
  const point = trajectory.find((p) => p.month === monthIso) ?? { startBalance: 0, endBalance: 0 };
  return {
    month: monthIso,
    startBalance: point.startBalance,
    cashIn: summary.revenue,
    fixedOut: summary.fixedExpenses,
    variableOut: summary.variableExpenses,
    endBalance: point.endBalance,
  };
}

export type CategoryEvolutionSeries = { categoryName: string; values: number[] };

/** Évolution des principales catégories de charges sur la plage — une requête par mois (volume de mois raisonnable, jamais > 60). */
export async function getCategoryEvolution(supabase: SupabaseClient, workspaceId: string, range: RangePreset, topN = 6): Promise<{ months: string[]; series: CategoryEvolutionSeries[] }> {
  const series = await getExtendedSeries(supabase, workspaceId, range);
  const months = series.map((m) => m.month);

  const byMonth = await Promise.all(
    months.map(async (monthIso) => {
      const [y, mo] = monthIso.split("-").map(Number);
      const monthStart = new Date(y, mo - 1, 1);
      const monthEnd = new Date(y, mo, 1);
      const { data } = await supabase
        .from("finance_transactions")
        .select("amount, category:finance_categories(name)")
        .eq("workspace_id", workspaceId)
        .eq("direction", "debit")
        .gte("occurred_at", monthIso)
        .lt("occurred_at", toLocalIsoDate(monthEnd));
      const byCategory = new Map<string, number>();
      for (const row of data ?? []) {
        const category = Array.isArray(row.category) ? row.category[0] : row.category;
        const name = category?.name ?? "Sans catégorie";
        byCategory.set(name, (byCategory.get(name) ?? 0) + Number(row.amount));
      }
      void monthStart;
      return byCategory;
    })
  );

  const totals = new Map<string, number>();
  for (const byCategory of byMonth) for (const [name, amount] of byCategory) totals.set(name, (totals.get(name) ?? 0) + amount);
  const topCategories = Array.from(totals.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([name]) => name);

  return {
    months,
    series: topCategories.map((categoryName) => ({ categoryName, values: byMonth.map((m) => m.get(categoryName) ?? 0) })),
  };
}

export type TopVendor = { name: string; total: number; transactionCount: number };

export async function getTopVendors(supabase: SupabaseClient, workspaceId: string, range: RangePreset, limit = 10): Promise<TopVendor[]> {
  const monthsBack = monthsBackForRange(range);
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - (monthsBack - 1), 1);

  const { data } = await supabase
    .from("finance_transactions")
    .select("amount, counterparty_name")
    .eq("workspace_id", workspaceId)
    .eq("direction", "debit")
    .gte("occurred_at", toLocalIsoDate(from));

  const byVendor = new Map<string, TopVendor>();
  for (const row of data ?? []) {
    const name = (row.counterparty_name as string | null)?.trim() || "Contrepartie inconnue";
    const existing = byVendor.get(name);
    if (existing) {
      existing.total += Number(row.amount);
      existing.transactionCount += 1;
    } else {
      byVendor.set(name, { name, total: Number(row.amount), transactionCount: 1 });
    }
  }
  return Array.from(byVendor.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

export type KpiDrilldownTransaction = { id: string; date: string; label: string; amount: number };

/** Transactions qui composent un KPI donné pour un mois — alimente le panneau de drill-down (B6 "Voir le calcul" le réutilisera). */
export async function getKpiTransactions(
  supabase: SupabaseClient,
  workspaceId: string,
  monthStart: Date,
  kpi: "cashIn" | "cashOut" | "ebitda"
): Promise<KpiDrilldownTransaction[]> {
  const monthIso = toLocalIsoDate(monthStart);
  const monthEndIso = toLocalIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1));

  let query = supabase
    .from("finance_transactions")
    .select("id, occurred_at, counterparty_name, label, amount, direction, category:finance_categories(ebitda_treatment)")
    .eq("workspace_id", workspaceId)
    .gte("occurred_at", monthIso)
    .lt("occurred_at", monthEndIso);

  if (kpi === "cashIn") query = query.eq("direction", "credit");
  else query = query.eq("direction", "debit");

  const { data } = await query.order("amount", { ascending: false }).limit(20);
  const rows = data ?? [];
  const filtered =
    kpi === "ebitda"
      ? rows.filter((r) => {
          const category = Array.isArray(r.category) ? r.category[0] : r.category;
          return category?.ebitda_treatment === EBITDA_INCLUDED_TREATMENT;
        })
      : rows;

  return filtered.map((r) => ({
    id: r.id as string,
    date: r.occurred_at as string,
    label: (r.counterparty_name as string | null) || (r.label as string | null) || "—",
    amount: Number(r.amount),
  }));
}
