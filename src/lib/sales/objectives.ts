"use server";

import { revalidatePath } from "next/cache";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";

export type ObjectivePeriodType = "monthly" | "quarterly" | "annual" | "custom";
export type ObjectiveRevenueType = "one_shot" | "recurring_annual" | "recurring_monthly" | "total";

export type RevenueObjective = {
  id: string;
  label: string;
  amount: number;
  period_type: ObjectivePeriodType;
  period_start: string;
  period_end: string;
  revenue_type: ObjectiveRevenueType;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export async function getActiveObjective(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<RevenueObjective | null> {
  const { data, error } = await supabase
    .from("revenue_objectives")
    .select("*")
    .eq("is_active", true)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    // Table pas encore créée (migration 0006 non appliquée) : pas d'objectif.
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return (data as RevenueObjective | null) ?? null;
}

export async function setRevenueObjective(formData: FormData) {
  const label = String(formData.get("label") ?? "").trim() || "Objectif de chiffre d'affaires";
  const amount = Number(formData.get("amount"));
  const periodType = String(formData.get("periodType") ?? "annual") as ObjectivePeriodType;
  const periodStart = String(formData.get("periodStart") ?? "");
  const periodEnd = String(formData.get("periodEnd") ?? "");
  const revenueType = String(formData.get("revenueType") ?? "total") as ObjectiveRevenueType;

  if (!amount || amount <= 0) return { error: "Le montant de l'objectif doit être positif." };
  if (!periodStart || !periodEnd) return { error: "La période de l'objectif est requise." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  // Un seul objectif global actif à la fois pour cette première version — le
  // précédent est désactivé (pas supprimé, pour garder une trace de l'historique).
  await supabase
    .from("revenue_objectives")
    .update({ is_active: false })
    .eq("is_active", true)
    .eq("workspace_id", workspace.id);

  const { error } = await supabase.from("revenue_objectives").insert({
    label,
    amount,
    period_type: periodType,
    period_start: periodStart,
    period_end: periodEnd,
    revenue_type: revenueType,
    is_active: true,
    created_by: user.id,
    workspace_id: workspace.id,
  });

  if (error) {
    if (isMissingTableError(error.code)) {
      return {
        error: "L'objectif de CA nécessite la migration de base de données 0006, pas encore appliquée.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/");
  return { success: true };
}
