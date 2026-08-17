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
 * Un mois clôturé (finance_periods.status = "validated") a ses figures
 * gelées dans finance_period_snapshots au moment de la validation — jamais
 * recalculées après coup (c'est la définition même d'un mois clôturé, cf.
 * migration 0049). Retourne null si le mois n'est pas validé ou n'a pas de
 * snapshot, auquel cas l'appelant retombe sur le calcul live habituel.
 */
async function getSnapshotSummary(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<MonthlySummary | null> {
  const monthIso = toLocalIsoDate(monthStart);
  const { data: period } = await supabase.from("finance_periods").select("id, status").eq("workspace_id", workspaceId).eq("month", monthIso).maybeSingle();
  if (!period || period.status !== "validated") return null;

  const { data: snapshot } = await supabase
    .from("finance_period_snapshots")
    .select("revenue, expenses, fixed_expenses, variable_expenses, ebitda")
    .eq("period_id", period.id)
    .order("computed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!snapshot) return null;

  return {
    month: monthIso,
    revenue: Number(snapshot.revenue),
    expenses: Number(snapshot.expenses),
    fixedExpenses: Number(snapshot.fixed_expenses),
    variableExpenses: Number(snapshot.variable_expenses),
    ebitda: Number(snapshot.ebitda),
    toReviewCount: 0, // un mois validé n'a plus de transaction "à valider" — garanti par validatePeriod
  };
}

/** Snapshots des mois validés dans [from, to) — un seul aller-retour pour toute une série, plutôt qu'un appel par mois. */
async function getSnapshotSummariesInRange(supabase: SupabaseClient, workspaceId: string, fromIso: string, toIso: string): Promise<Map<string, MonthlySummary>> {
  const { data: periods } = await supabase
    .from("finance_periods")
    .select("id, month")
    .eq("workspace_id", workspaceId)
    .eq("status", "validated")
    .gte("month", fromIso)
    .lt("month", toIso);
  if (!periods || periods.length === 0) return new Map();

  const { data: snapshots } = await supabase
    .from("finance_period_snapshots")
    .select("period_id, revenue, expenses, fixed_expenses, variable_expenses, ebitda")
    .in("period_id", periods.map((p) => p.id))
    .order("computed_at", { ascending: false });

  const latestByPeriod = new Map<string, Record<string, unknown>>();
  for (const s of snapshots ?? []) {
    if (!latestByPeriod.has(s.period_id as string)) latestByPeriod.set(s.period_id as string, s);
  }

  const result = new Map<string, MonthlySummary>();
  for (const p of periods) {
    const snap = latestByPeriod.get(p.id as string);
    if (!snap) continue;
    result.set(p.month as string, {
      month: p.month as string,
      revenue: Number(snap.revenue),
      expenses: Number(snap.expenses),
      fixedExpenses: Number(snap.fixed_expenses),
      variableExpenses: Number(snap.variable_expenses),
      ebitda: Number(snap.ebitda),
      toReviewCount: 0,
    });
  }
  return result;
}

/**
 * Série mensuelle calculée côté serveur (RPC `finance_monthly_summary`) —
 * ne reflète que les transactions réellement synchronisées. Les mois
 * validés sont remplacés par leur snapshot figé (jamais recalculés live).
 */
export async function getMonthlySeries(supabase: SupabaseClient, workspaceId: string, monthsBack = 12): Promise<MonthlySummary[]> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - (monthsBack - 1), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const fromIso = toLocalIsoDate(from);
  const toIso = toLocalIsoDate(to);

  const [{ data, error }, snapshots] = await Promise.all([
    supabase.rpc("finance_monthly_summary", { p_workspace_id: workspaceId, p_from: fromIso, p_to: toIso }),
    getSnapshotSummariesInRange(supabase, workspaceId, fromIso, toIso),
  ]);
  if (error) return [];

  return ((data ?? []) as Array<Record<string, unknown>>).map((r) => {
    const month = r.month as string;
    const snapshot = snapshots.get(month);
    if (snapshot) return snapshot;
    return {
      month,
      revenue: Number(r.revenue),
      expenses: Number(r.expenses),
      fixedExpenses: Number(r.fixed_expenses),
      variableExpenses: Number(r.variable_expenses),
      ebitda: Number(r.ebitda),
      toReviewCount: Number(r.to_review_count),
    };
  });
}

export async function getMonthSummary(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<MonthlySummary> {
  const snapshot = await getSnapshotSummary(supabase, workspaceId, monthStart);
  if (snapshot) return snapshot;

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
