"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { isMissingTableError } from "@/lib/supabase/errors";
import { todayIso } from "./dates";
import type { SubscriptionFrequency, SubscriptionStatus } from "./types";

// Un prospect_id/deal_id fourni par le formulaire n'est jamais pris pour
// argent comptant tant qu'il n'est pas revérifié comme appartenant au
// workspace actif (audit sécurité).
async function belongsToWorkspace(
  supabase: SupabaseClient,
  table: "prospects" | "deals",
  id: string,
  workspaceId: string
) {
  const { data } = await supabase.from(table).select("id").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  return Boolean(data);
}

function subscriptionFieldsFromForm(formData: FormData) {
  const commitmentRaw = String(formData.get("commitmentMonths") ?? "").trim();
  const customIntervalRaw = String(formData.get("customIntervalMonths") ?? "").trim();
  const endDate = String(formData.get("endDate") ?? "").trim();
  const noticeDate = String(formData.get("noticeDate") ?? "").trim();

  return {
    prospect_id: String(formData.get("prospectId") ?? "") || null,
    deal_id: String(formData.get("dealId") ?? "") || null,
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    start_date: String(formData.get("startDate") ?? ""),
    end_date: endDate || null,
    commitment_months: commitmentRaw ? Number(commitmentRaw) : null,
    frequency: String(formData.get("frequency") ?? "monthly") as SubscriptionFrequency,
    custom_interval_months: customIntervalRaw ? Number(customIntervalRaw) : null,
    amount: Number(String(formData.get("amount") ?? "0")),
    currency: String(formData.get("currency") ?? "EUR"),
    renewal_mode: String(formData.get("renewalMode") ?? "manual"),
    owner_id: String(formData.get("ownerId") ?? "") || null,
    notice_date: noticeDate || null,
    pause_keeps_mrr: formData.get("pauseKeepsMrr") !== "false",
    notes: String(formData.get("notes") ?? "").trim() || null,
  };
}

export async function createSubscription(formData: FormData) {
  const fields = subscriptionFieldsFromForm(formData);
  if (!fields.prospect_id || !fields.name || !fields.start_date || !(fields.amount >= 0)) {
    return { error: "Client, nom, date de début et montant sont requis." };
  }
  if (fields.frequency === "custom" && !fields.custom_interval_months) {
    return { error: "Précise l'intervalle en mois pour une fréquence personnalisée." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (!(await belongsToWorkspace(supabase, "prospects", fields.prospect_id, workspace.id))) {
    return { error: "Client introuvable." };
  }
  if (fields.deal_id && !(await belongsToWorkspace(supabase, "deals", fields.deal_id, workspace.id))) {
    return { error: "Affaire introuvable." };
  }

  const today = todayIso();
  const status: SubscriptionStatus = fields.start_date > today ? "upcoming" : "active";

  const { data: sub, error } = await supabase
    .from("subscriptions")
    .insert({
      ...fields,
      status,
      next_due_date: fields.start_date,
      created_by: user.id,
      updated_by: user.id,
      workspace_id: workspace.id,
    })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module ADMIN nécessite la migration de base de données 0008." };
    }
    return { error: error.message };
  }

  revalidatePath("/admin/abonnements");
  revalidatePath("/admin");
  return { success: true, subscriptionId: sub.id as string };
}

export async function updateSubscription(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = subscriptionFieldsFromForm(formData);
  if (!id || !fields.prospect_id || !fields.name || !fields.start_date || !(fields.amount >= 0)) {
    return { error: "Client, nom, date de début et montant sont requis." };
  }

  const effectiveDate = String(formData.get("amountEffectiveDate") ?? "").trim() || todayIso();
  const reason = String(formData.get("amountChangeReason") ?? "").trim() || null;

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("subscriptions")
    .select("amount")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();
  if (!before) return { error: "Abonnement introuvable." };

  if (!(await belongsToWorkspace(supabase, "prospects", fields.prospect_id, workspace.id))) {
    return { error: "Client introuvable." };
  }
  if (fields.deal_id && !(await belongsToWorkspace(supabase, "deals", fields.deal_id, workspace.id))) {
    return { error: "Affaire introuvable." };
  }

  const { error } = await supabase
    .from("subscriptions")
    .update({ ...fields, updated_by: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  // Ne jamais remplacer silencieusement un montant : on trace le changement
  // avec sa date d'effet, pour un MRR historique fiable (section 8).
  if (before.amount !== fields.amount) {
    await supabase.from("subscription_amount_history").insert({
      subscription_id: id,
      old_amount: before.amount,
      new_amount: fields.amount,
      effective_date: effectiveDate,
      reason,
      changed_by: user.id,
    });
  }

  revalidatePath("/admin/abonnements");
  revalidatePath("/admin");
  return { success: true };
}

const ALLOWED_STATUSES: SubscriptionStatus[] = [
  "draft",
  "upcoming",
  "active",
  "paused",
  "late",
  "notice",
  "completed",
  "terminated",
  "cancelled",
];

export async function setSubscriptionStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as SubscriptionStatus;
  if (!id || !ALLOWED_STATUSES.includes(status)) return { error: "Statut invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { error } = await supabase
    .from("subscriptions")
    .update({ status, updated_by: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/admin/abonnements");
  revalidatePath("/admin");
  return { success: true };
}

export async function archiveSubscription(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") !== "false";
  if (!id) return { error: "Abonnement invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("subscriptions")
    .update({ is_archived: archived })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/admin/abonnements");
  return { success: true };
}

export async function duplicateSubscription(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Abonnement invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: original, error: fetchError } = await supabase
    .from("subscriptions")
    .select(
      "prospect_id, deal_id, name, description, start_date, end_date, commitment_months, frequency, custom_interval_months, amount, currency, renewal_mode, owner_id, notice_date, pause_keeps_mrr, notes"
    )
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();
  if (fetchError || !original) return { error: "Abonnement introuvable." };

  const { data: copy, error } = await supabase
    .from("subscriptions")
    .insert({
      ...original,
      name: `${original.name} (copie)`,
      status: "draft",
      next_due_date: original.start_date,
      created_by: user.id,
      updated_by: user.id,
      workspace_id: workspace.id,
    })
    .select("id")
    .single();
  if (error || !copy) return { error: error?.message ?? "Erreur inconnue." };

  revalidatePath("/admin/abonnements");
  return { success: true, subscriptionId: copy.id as string };
}
