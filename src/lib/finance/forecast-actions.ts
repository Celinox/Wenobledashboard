"use server";

import { revalidatePath } from "next/cache";
import { requireFinanceAdmin } from "./permissions";

export async function updateForecastAssumptions(formData: FormData) {
  const expectedMonthlyRecurringRevenue = Number(formData.get("expectedMonthlyRecurringRevenue") ?? 0);
  const expectedOneShotRevenueNextMonth = Number(formData.get("expectedOneShotRevenueNextMonth") ?? 0);
  const growthRatePct = Number(formData.get("growthRatePct") ?? 0);
  if (![expectedMonthlyRecurringRevenue, expectedOneShotRevenueNextMonth, growthRatePct].every(Number.isFinite)) {
    return { error: "Valeurs invalides." };
  }

  const { supabase, workspace, user } = await requireFinanceAdmin();
  const { error } = await supabase.from("finance_forecast_assumptions").upsert(
    {
      workspace_id: workspace.id,
      expected_monthly_recurring_revenue: expectedMonthlyRecurringRevenue,
      expected_one_shot_revenue_next_month: expectedOneShotRevenueNextMonth,
      growth_rate_pct: growthRatePct,
      updated_by_user_id: user.id,
    },
    { onConflict: "workspace_id" }
  );
  if (error) return { error: error.message };

  revalidatePath("/finance/previsionnel");
  return { success: true };
}
