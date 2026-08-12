"use server";

import { revalidatePath } from "next/cache";
import { requireFinanceAdmin } from "./permissions";
import { getMonthSummary, toLocalIsoDate } from "./monthly-analytics";

function revalidateFinance() {
  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/historique");
  revalidatePath("/finance/analyse-mensuelle");
}

function parseMonthParam(month: string): Date | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1);
}

/**
 * Valide (clôture) un mois — exige qu'aucune transaction du mois ne soit
 * encore "à valider" (bloque sinon, avec le compte exact), fige un snapshot
 * des figures dans finance_period_snapshots (jamais recalculé ensuite),
 * trace l'action dans finance_period_audit.
 */
export async function validatePeriod(formData: FormData) {
  const month = String(formData.get("month") ?? "");
  const monthStart = parseMonthParam(month);
  if (!monthStart) return { error: "Mois invalide." };

  const { supabase, workspace, user } = await requireFinanceAdmin();
  const monthIso = toLocalIsoDate(monthStart);
  const monthEndIso = toLocalIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1));

  const { count: needsReviewCount } = await supabase
    .from("finance_transactions")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspace.id)
    .eq("needs_review", true)
    .gte("occurred_at", monthIso)
    .lt("occurred_at", monthEndIso);
  if ((needsReviewCount ?? 0) > 0) {
    return { error: `${needsReviewCount} transaction(s) de ce mois sont encore "à valider" — traite-les avant de clôturer.` };
  }

  const summary = await getMonthSummary(supabase, workspace.id, monthStart);
  const { count: transactionCount } = await supabase
    .from("finance_transactions")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspace.id)
    .gte("occurred_at", monthIso)
    .lt("occurred_at", monthEndIso);

  const { data: period, error: periodError } = await supabase
    .from("finance_periods")
    .upsert({ workspace_id: workspace.id, month: monthIso, status: "validated", validated_at: new Date().toISOString(), validated_by_user_id: user.id }, { onConflict: "workspace_id,month" })
    .select("id")
    .single();
  if (periodError) return { error: periodError.message };

  const { error: snapshotError } = await supabase.from("finance_period_snapshots").insert({
    period_id: period.id,
    workspace_id: workspace.id,
    revenue: summary.revenue,
    expenses: summary.expenses,
    fixed_expenses: summary.fixedExpenses,
    variable_expenses: summary.variableExpenses,
    ebitda: summary.ebitda,
    transaction_count: transactionCount ?? 0,
  });
  if (snapshotError) return { error: snapshotError.message };

  await supabase.from("finance_period_audit").insert({ period_id: period.id, workspace_id: workspace.id, action: "validated", performed_by_user_id: user.id });

  revalidateFinance();
  return { success: true };
}

/**
 * Réouvre un mois validé — motif obligatoire, tracé dans
 * finance_period_audit. Le mois redevient éditable (assertPeriodEditable ne
 * bloque que sur status="validated") mais garde la mémoire d'avoir été
 * validé une fois (validated_at/by conservés).
 */
export async function reopenPeriod(formData: FormData) {
  const month = String(formData.get("month") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const monthStart = parseMonthParam(month);
  if (!monthStart) return { error: "Mois invalide." };
  if (!reason) return { error: "Le motif de réouverture est obligatoire." };

  const { supabase, workspace, user } = await requireFinanceAdmin();
  const monthIso = toLocalIsoDate(monthStart);

  const { data: period } = await supabase.from("finance_periods").select("id, status").eq("workspace_id", workspace.id).eq("month", monthIso).maybeSingle();
  if (!period || period.status !== "validated") return { error: "Ce mois n'est pas clôturé." };

  const { error } = await supabase
    .from("finance_periods")
    .update({ status: "reopened", reopened_at: new Date().toISOString(), reopened_by_user_id: user.id, reopen_reason: reason })
    .eq("id", period.id);
  if (error) return { error: error.message };

  await supabase.from("finance_period_audit").insert({ period_id: period.id, workspace_id: workspace.id, action: "reopened", reason, performed_by_user_id: user.id });

  revalidateFinance();
  return { success: true };
}
