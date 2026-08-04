"use server";

import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { PaymentMethod } from "./types";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

function revalidateAll() {
  revalidatePath("/admin/paiements");
  revalidatePath("/admin/abonnements");
  revalidatePath("/admin");
}

export type AllocationInput = { installmentId: string; amount: number };

// Enregistre un paiement réellement reçu. Les affectations sont optionnelles :
// sans elles, le paiement reste "à affecter" (aucune ligne payment_allocations)
// — jamais rattaché de force à une échéance devinée automatiquement.
export async function recordPayment(formData: FormData) {
  const planId = String(formData.get("planId") ?? "");
  const amountRaw = String(formData.get("amount") ?? "");
  const receivedAt = String(formData.get("receivedAt") ?? "");
  const method = String(formData.get("method") ?? "transfer") as PaymentMethod;
  const reference = String(formData.get("reference") ?? "").trim() || null;
  const comment = String(formData.get("comment") ?? "").trim() || null;
  const attachmentUrl = String(formData.get("attachmentUrl") ?? "").trim() || null;
  const allocationsRaw = String(formData.get("allocations") ?? "[]");

  if (!planId || !amountRaw || !receivedAt) {
    return { error: "Dossier, montant et date de réception sont requis." };
  }
  const amount = Number(amountRaw);
  if (!(amount > 0)) return { error: "Le montant doit être positif." };

  let allocations: AllocationInput[] = [];
  try {
    allocations = JSON.parse(allocationsRaw);
  } catch {
    return { error: "Répartition invalide." };
  }
  const allocatedTotal = round2(allocations.reduce((sum, a) => sum + a.amount, 0));
  if (allocatedTotal > amount) {
    return { error: "Le total des affectations ne peut pas dépasser le montant du paiement." };
  }

  if (attachmentUrl && !/^https?:\/\//i.test(attachmentUrl)) {
    return { error: "Le lien du justificatif doit commencer par http:// ou https://." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: plan } = await supabase
    .from("payment_plans")
    .select("id, currency")
    .eq("id", planId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!plan) return { error: "Dossier introuvable." };

  // Garde-fou contre un double clic ou une requête rejouée : un paiement
  // identique (même dossier, montant, date, moyen, référence) enregistré
  // dans les 10 dernières secondes est considéré comme une double soumission,
  // pas un second paiement réel.
  const tenSecondsAgo = new Date(Date.now() - 10_000).toISOString();
  const { data: recentDuplicate } = await supabase
    .from("payments")
    .select("id")
    .eq("payment_plan_id", planId)
    .eq("amount", amount)
    .eq("received_at", receivedAt)
    .eq("method", method)
    .eq("is_cancelled", false)
    .gte("created_at", tenSecondsAgo)
    .maybeSingle();
  if (recentDuplicate) {
    return { error: "Un paiement identique vient déjà d'être enregistré — évite de soumettre deux fois." };
  }

  if (allocations.length > 0) {
    const { data: validInstallments } = await supabase
      .from("payment_installments")
      .select("id")
      .eq("payment_plan_id", planId)
      .in("id", allocations.map((a) => a.installmentId));
    if ((validInstallments?.length ?? 0) !== new Set(allocations.map((a) => a.installmentId)).size) {
      return { error: "Une échéance sélectionnée n'appartient pas à ce dossier." };
    }
  }

  const { data: payment, error } = await supabase
    .from("payments")
    .insert({
      payment_plan_id: planId,
      amount,
      currency: plan.currency,
      received_at: receivedAt,
      method,
      reference,
      comment,
      attachment_url: attachmentUrl,
      recorded_by: user.id,
      workspace_id: workspace.id,
    })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Paiements nécessite la migration de base de données 0010." };
    }
    return { error: error.message };
  }

  if (allocations.length > 0) {
    const { error: allocError } = await supabase.from("payment_allocations").insert(
      allocations.map((a) => ({
        payment_id: payment.id,
        installment_id: a.installmentId,
        allocated_amount: a.amount,
        created_by: user.id,
        workspace_id: workspace.id,
      }))
    );
    if (allocError) return { error: allocError.message };
  }

  revalidateAll();

  return {
    success: true,
    paymentId: payment.id as string,
    unallocated: round2(amount - allocatedTotal),
  };
}

// Répartit (ou complète la répartition d')un paiement déjà enregistré sur une
// ou plusieurs échéances — jamais appliqué sans que l'utilisateur ait
// confirmé la proposition (section 12).
export async function allocatePayment(paymentId: string, allocations: AllocationInput[]) {
  if (!paymentId || allocations.length === 0) return { error: "Aucune affectation à enregistrer." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: payment } = await supabase
    .from("payments")
    .select("id, amount, payment_plan_id, is_cancelled")
    .eq("id", paymentId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!payment) return { error: "Paiement introuvable." };
  if (payment.is_cancelled) return { error: "Ce paiement est annulé." };

  const { data: existing } = await supabase
    .from("payment_allocations")
    .select("allocated_amount")
    .eq("payment_id", paymentId);
  const alreadyAllocated = round2((existing ?? []).reduce((sum, a) => sum + a.allocated_amount, 0));
  const newTotal = round2(allocations.reduce((sum, a) => sum + a.amount, 0));

  if (alreadyAllocated + newTotal > payment.amount + 0.01) {
    return { error: "Le total des affectations ne peut pas dépasser le montant du paiement." };
  }

  const { data: validInstallments } = await supabase
    .from("payment_installments")
    .select("id")
    .eq("payment_plan_id", payment.payment_plan_id)
    .in("id", allocations.map((a) => a.installmentId));
  if ((validInstallments?.length ?? 0) !== new Set(allocations.map((a) => a.installmentId)).size) {
    return { error: "Une échéance sélectionnée n'appartient pas à ce dossier." };
  }

  const { error } = await supabase.from("payment_allocations").insert(
    allocations.map((a) => ({
      payment_id: paymentId,
      installment_id: a.installmentId,
      allocated_amount: a.amount,
      created_by: user.id,
      workspace_id: workspace.id,
    }))
  );
  if (error) {
    if (error.code === "23505") {
      return { error: "Ce paiement est déjà affecté à l'une de ces échéances — retire l'affectation existante avant d'en créer une nouvelle." };
    }
    return { error: error.message };
  }

  revalidateAll();
  return { success: true };
}

export async function removeAllocation(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || "Retrait d'affectation";
  if (!id) return { error: "Affectation invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  // Une affectation est retirée (jamais silencieusement) : on trace le
  // montant et l'échéance concernés avant suppression, comme pour toute
  // autre correction financière du module.
  const { data: allocation } = await supabase
    .from("payment_allocations")
    .select("payment_id, installment_id, allocated_amount")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!allocation) return { error: "Affectation introuvable." };

  const { error } = await supabase
    .from("payment_allocations")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await supabase.from("payment_corrections").insert({
    payment_id: allocation.payment_id,
    field: "allocation_removed",
    old_value: `${allocation.installment_id}:${allocation.allocated_amount}`,
    new_value: null,
    reason,
    corrected_by: user.id,
    workspace_id: workspace.id,
  });

  revalidateAll();
  return { success: true };
}

const CORRECTABLE_FIELDS = ["amount", "received_at", "method", "reference"] as const;

// Ne supprime ni ne modifie jamais silencieusement un paiement validé : toute
// correction est tracée (ancienne valeur, nouvelle valeur, raison, auteur).
export async function correctPayment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const field = String(formData.get("field") ?? "");
  const newValue = String(formData.get("newValue") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!id || !CORRECTABLE_FIELDS.includes(field as (typeof CORRECTABLE_FIELDS)[number]) || !newValue || !reason) {
    return { error: "Champ, nouvelle valeur et raison de la correction sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: payment } = await supabase
    .from("payments")
    .select("id, amount")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!payment) return { error: "Paiement introuvable." };

  if (field === "amount") {
    const newAmount = Number(newValue);
    if (!(newAmount > 0)) return { error: "Montant invalide." };

    const { data: allocations } = await supabase
      .from("payment_allocations")
      .select("allocated_amount")
      .eq("payment_id", id);
    const allocated = round2((allocations ?? []).reduce((sum, a) => sum + a.allocated_amount, 0));
    if (newAmount < allocated) {
      return {
        error: `Le nouveau montant (${newAmount}) est inférieur à ce qui est déjà affecté à des échéances (${allocated}). Retire d'abord des affectations.`,
      };
    }
  }

  const oldValue = String((payment as Record<string, unknown>)[field] ?? "");
  const updateField = field === "amount" ? { amount: Number(newValue) } : { [field]: newValue };

  const { error: updateError } = await supabase
    .from("payments")
    .update(updateField)
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (updateError) return { error: updateError.message };

  const { error: correctionError } = await supabase.from("payment_corrections").insert({
    payment_id: id,
    field,
    old_value: oldValue,
    new_value: newValue,
    reason,
    corrected_by: user.id,
    workspace_id: workspace.id,
  });
  if (correctionError) return { error: correctionError.message };

  revalidateAll();
  return { success: true };
}

// N'efface jamais un paiement : il reste dans l'historique, marqué annulé.
// Comme le statut des échéances est toujours recalculé depuis les
// affectations liées à des paiements non annulés, l'annulation retire
// automatiquement ce paiement du calcul sans étape supplémentaire.
export async function cancelPayment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (!id) return { error: "Paiement invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: payment } = await supabase
    .from("payments")
    .select("id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!payment) return { error: "Paiement introuvable." };

  const { error } = await supabase
    .from("payments")
    .update({
      is_cancelled: true,
      cancelled_reason: reason,
      cancelled_at: new Date().toISOString(),
      cancelled_by: user.id,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function disputePayment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const disputed = formData.get("disputed") !== "false";
  if (!id) return { error: "Paiement invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("payments")
    .update({ is_disputed: disputed })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
