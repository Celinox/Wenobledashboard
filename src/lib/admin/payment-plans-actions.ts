"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { DepositType, InstallmentType } from "./types";

function revalidateAll() {
  revalidatePath("/admin/paiements");
  revalidatePath("/admin/abonnements");
  revalidatePath("/admin");
}

async function belongsToWorkspace(
  supabase: SupabaseClient,
  table: "prospects" | "deals" | "subscriptions",
  id: string,
  workspaceId: string
) {
  const { data } = await supabase.from(table).select("id").eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  return Boolean(data);
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function planFieldsFromForm(formData: FormData) {
  return {
    prospect_id: String(formData.get("prospectId") ?? "") || null,
    deal_id: String(formData.get("dealId") ?? "") || null,
    subscription_id: String(formData.get("subscriptionId") ?? "") || null,
    total_amount: round2(Number(String(formData.get("totalAmount") ?? "0"))),
    currency: String(formData.get("currency") ?? "EUR"),
    deposit_type: String(formData.get("depositType") ?? "none") as DepositType,
    deposit_value: round2(Number(String(formData.get("depositValue") ?? "0"))),
    owner_id: String(formData.get("ownerId") ?? "") || null,
    notes: String(formData.get("notes") ?? "").trim() || null,
  };
}

export async function createPaymentPlan(formData: FormData) {
  const fields = planFieldsFromForm(formData);
  if (!fields.prospect_id || !(fields.total_amount > 0)) {
    return { error: "Client et montant total sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (!(await belongsToWorkspace(supabase, "prospects", fields.prospect_id, workspace.id))) {
    return { error: "Client introuvable." };
  }
  if (fields.deal_id && !(await belongsToWorkspace(supabase, "deals", fields.deal_id, workspace.id))) {
    return { error: "Affaire introuvable." };
  }
  if (
    fields.subscription_id &&
    !(await belongsToWorkspace(supabase, "subscriptions", fields.subscription_id, workspace.id))
  ) {
    return { error: "Abonnement introuvable." };
  }

  const { data: plan, error } = await supabase
    .from("payment_plans")
    .insert({ ...fields, created_by: user.id, updated_by: user.id, workspace_id: workspace.id })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Paiements nécessite la migration de base de données 0010." };
    }
    return { error: error.message };
  }

  revalidateAll();
  return { success: true, planId: plan.id as string };
}

export async function updatePaymentPlanNotes(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const notes = String(formData.get("notes") ?? "").trim() || null;
  if (!id) return { error: "Dossier invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("payment_plans")
    .update({ notes, updated_by: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function archivePaymentPlan(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") !== "false";
  if (!id) return { error: "Dossier invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("payment_plans")
    .update({ is_archived: archived })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export type ScheduleRowInput = {
  type: InstallmentType;
  sequence_number: number;
  installment_count: number;
  due_date: string;
  expected_amount: number;
};

// Insère les échéances validées par l'utilisateur (potentiellement modifiées
// depuis l'aperçu généré côté client) — la génération elle-même est une
// fonction pure (buildInstallmentSchedule) appelée côté client pour
// l'aperçu, jamais recalculée en aveugle ici.
export async function createInstallments(planId: string, rows: ScheduleRowInput[]) {
  if (!planId || rows.length === 0) return { error: "Aucune échéance à créer." };

  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: plan } = await supabase
    .from("payment_plans")
    .select("id")
    .eq("id", planId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!plan) return { error: "Dossier introuvable." };

  const { error } = await supabase.from("payment_installments").insert(
    rows.map((r) => ({
      payment_plan_id: planId,
      type: r.type,
      sequence_number: r.sequence_number,
      installment_count: r.installment_count,
      due_date: r.due_date,
      expected_amount: r.expected_amount,
      workspace_id: workspace.id,
    }))
  );
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

async function installmentBelongsToWorkspace(supabase: SupabaseClient, id: string, workspaceId: string) {
  const { data } = await supabase
    .from("payment_installments")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

export async function updateInstallment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dueDate = String(formData.get("dueDate") ?? "");
  const expectedAmount = Number(String(formData.get("expectedAmount") ?? ""));
  const type = String(formData.get("type") ?? "") as InstallmentType;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  if (!id || !dueDate || !(expectedAmount >= 0) || !["deposit", "installment", "balance"].includes(type)) {
    return { error: "Échéance invalide." };
  }

  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: installment } = await supabase
    .from("payment_installments")
    .select("payment_plan_id, expected_amount, status")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!installment) return { error: "Échéance introuvable." };

  // Ne casse jamais l'invariant "somme des échéances actives = montant total
  // contractuel" sans le signaler explicitement (audit sécurité/fiabilité).
  if (installment.status !== "cancelled") {
    const { data: plan } = await supabase
      .from("payment_plans")
      .select("total_amount")
      .eq("id", installment.payment_plan_id)
      .maybeSingle();
    const { data: siblings } = await supabase
      .from("payment_installments")
      .select("id, expected_amount, status")
      .eq("payment_plan_id", installment.payment_plan_id);

    if (plan && siblings) {
      const newSum = siblings
        .filter((s) => s.status !== "cancelled")
        .reduce((sum, s) => sum + (s.id === id ? expectedAmount : s.expected_amount), 0);
      const rounded = Math.round(newSum * 100) / 100;
      if (Math.abs(rounded - plan.total_amount) > 0.01) {
        return {
          error: `Cette modification ferait passer la somme des échéances à ${rounded} au lieu du montant total contractuel (${plan.total_amount}). Ajuste une autre échéance en compensation avant de valider.`,
        };
      }
    }
  }

  const { error } = await supabase
    .from("payment_installments")
    .update({ due_date: dueDate, expected_amount: expectedAmount, type, notes })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

// Report manuel d'une échéance — jamais automatique (section 15).
export async function rescheduleInstallment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dueDate = String(formData.get("dueDate") ?? "");
  if (!id || !dueDate) return { error: "Date invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("payment_installments")
    .update({ due_date: dueDate })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function cancelInstallment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (!id) return { error: "Échéance invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  if (!(await installmentBelongsToWorkspace(supabase, id, workspace.id))) {
    return { error: "Échéance introuvable." };
  }

  const { error } = await supabase
    .from("payment_installments")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_reason: reason })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function disputeInstallment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const disputed = formData.get("disputed") !== "false";
  if (!id) return { error: "Échéance invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("payment_installments")
    .update({ status: disputed ? "disputed" : "upcoming" })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function addReminder(formData: FormData) {
  const planId = String(formData.get("planId") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!planId || !note) return { error: "Note de relance requise." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: plan } = await supabase
    .from("payment_plans")
    .select("id")
    .eq("id", planId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!plan) return { error: "Dossier introuvable." };

  const { error } = await supabase.from("payment_reminders").insert({
    payment_plan_id: planId,
    note,
    created_by: user.id,
    workspace_id: workspace.id,
  });
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
