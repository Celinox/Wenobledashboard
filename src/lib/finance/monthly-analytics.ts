import type { SupabaseClient } from "@supabase/supabase-js";

export type MonthlySummary = {
  month: string; // "YYYY-MM-DD" (premier du mois)
  revenue: number;
  expenses: number;
  fixedExpenses: number;
  variableExpenses: number;
  ebitda: number;
  toReviewCount: number;
};

/** Formate une date LOCALE en "YYYY-MM-DD" — jamais toISOString() (décale d'un jour selon le fuseau). */
export function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Série mensuelle calculée côté serveur (RPC `finance_monthly_summary`) —
 * ne reflète que les transactions réellement synchronisées (la synchro
 * Qonto actuelle ne récupère que les 100 dernières transactions par compte,
 * sans pagination — un mois ancien peut donc être incomplet si le compte a
 * beaucoup de mouvements ; ce n'est jamais présenté comme un historique
 * garanti complet).
 */
export async function getMonthlySeries(supabase: SupabaseClient, workspaceId: string, monthsBack = 12): Promise<MonthlySummary[]> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - (monthsBack - 1), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const { data, error } = await supabase.rpc("finance_monthly_summary", {
    p_workspace_id: workspaceId,
    p_from: toLocalIsoDate(from),
    p_to: toLocalIsoDate(to),
  });
  if (error) return [];

  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    month: r.month as string,
    revenue: Number(r.revenue),
    expenses: Number(r.expenses),
    fixedExpenses: Number(r.fixed_expenses),
    variableExpenses: Number(r.variable_expenses),
    ebitda: Number(r.ebitda),
    toReviewCount: Number(r.to_review_count),
  }));
}

export async function getMonthSummary(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<MonthlySummary> {
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
  const { data, error } = await supabase.rpc("finance_monthly_summary", {
    p_workspace_id: workspaceId,
    p_from: toLocalIsoDate(monthStart),
    p_to: toLocalIsoDate(monthEnd),
  });
  const row = !error && data && data.length > 0 ? data[0] : null;
  return {
    month: toLocalIsoDate(monthStart),
    revenue: row ? Number(row.revenue) : 0,
    expenses: row ? Number(row.expenses) : 0,
    fixedExpenses: row ? Number(row.fixed_expenses) : 0,
    variableExpenses: row ? Number(row.variable_expenses) : 0,
    ebitda: row ? Number(row.ebitda) : 0,
    toReviewCount: row ? Number(row.to_review_count) : 0,
  };
}

export type CategoryBreakdownItem = { categoryId: string | null; categoryName: string; amount: number };

/** Répartition des charges (débit) du mois par catégorie — volume raisonnable, calcul en mémoire plutôt qu'un second RPC. */
export async function getCategoryBreakdown(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<CategoryBreakdownItem[]> {
  const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
  const { data } = await supabase
    .from("finance_transactions")
    .select("amount, category:finance_categories(id, name)")
    .eq("workspace_id", workspaceId)
    .eq("direction", "debit")
    .gte("occurred_at", toLocalIsoDate(monthStart))
    .lt("occurred_at", toLocalIsoDate(monthEnd));

  const byCategory = new Map<string, CategoryBreakdownItem>();
  for (const row of data ?? []) {
    const category = Array.isArray(row.category) ? row.category[0] : row.category;
    const key = category?.id ?? "none";
    const existing = byCategory.get(key);
    if (existing) existing.amount += Number(row.amount);
    else byCategory.set(key, { categoryId: category?.id ?? null, categoryName: category?.name ?? "Sans catégorie", amount: Number(row.amount) });
  }
  return Array.from(byCategory.values()).sort((a, b) => b.amount - a.amount);
}

export type MonthlyComparison = { revenuePct: number | null; expensesPct: number | null; ebitdaPct: number | null };

function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function getMonthlyComparison(current: MonthlySummary, previous: MonthlySummary | null): MonthlyComparison {
  if (!previous) return { revenuePct: null, expensesPct: null, ebitdaPct: null };
  return {
    revenuePct: pctChange(current.revenue, previous.revenue),
    expensesPct: pctChange(current.expenses, previous.expenses),
    ebitdaPct: pctChange(current.ebitda, previous.ebitda),
  };
}
