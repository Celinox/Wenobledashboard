"use server";

import { requireActiveWorkspace } from "@/lib/workspace/session";
import { assertPeriodEditable } from "./periods";
import { revalidateAllFinancePaths as revalidateFinance } from "./finance-engine";
import type { AttachmentStatus, EbitdaTreatment, FinanceCategoryType, RecurrenceType } from "./types";

export async function createFinanceCategory(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const categoryType = String(formData.get("categoryType") ?? "") as FinanceCategoryType;
  if (!name) return { error: "Le nom est requis." };
  if (categoryType !== "revenue" && categoryType !== "expense") return { error: "Type de catégorie invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase.from("finance_categories").insert({
    workspace_id: workspace.id,
    name,
    category_type: categoryType,
    ebitda_treatment: "to_review",
  });
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

const ALLOWED_EBITDA_TREATMENTS: EbitdaTreatment[] = ["included", "excluded", "to_review"];

export async function setCategoryEbitdaTreatment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const treatment = String(formData.get("treatment") ?? "") as EbitdaTreatment;
  if (!id || !ALLOWED_EBITDA_TREATMENTS.includes(treatment)) return { error: "Requête invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase.from("finance_categories").update({ ebitda_treatment: treatment }).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

export async function categorizeTransaction(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const categoryId = String(formData.get("categoryId") ?? "") || null;
  if (!id) return { error: "Transaction invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: tx } = await supabase.from("finance_transactions").select("occurred_at").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (!tx) return { error: "Transaction introuvable." };
  try {
    await assertPeriodEditable(supabase, workspace.id, tx.occurred_at as string);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mois clôturé." };
  }

  const { error } = await supabase.from("finance_transactions").update({ category_id: categoryId }).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

const ALLOWED_ATTACHMENT_STATUSES: AttachmentStatus[] = ["missing", "present", "illegible", "incomplete", "not_applicable"];

export async function setTransactionAttachmentStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as AttachmentStatus;
  if (!id || !ALLOWED_ATTACHMENT_STATUSES.includes(status)) return { error: "Requête invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: tx } = await supabase.from("finance_transactions").select("occurred_at").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (!tx) return { error: "Transaction introuvable." };
  try {
    await assertPeriodEditable(supabase, workspace.id, tx.occurred_at as string);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mois clôturé." };
  }

  const { error } = await supabase.from("finance_transactions").update({ attachment_status: status }).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

export async function toggleTransactionVerified(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const verified = formData.get("verified") === "true";
  if (!id) return { error: "Transaction invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: tx } = await supabase.from("finance_transactions").select("occurred_at").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (!tx) return { error: "Transaction introuvable." };
  try {
    await assertPeriodEditable(supabase, workspace.id, tx.occurred_at as string);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mois clôturé." };
  }

  const { error } = await supabase.from("finance_transactions").update({ is_verified: verified }).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

export async function createManualTransaction(formData: FormData) {
  const label = String(formData.get("label") ?? "").trim();
  const direction = String(formData.get("direction") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const occurredAt = String(formData.get("occurredAt") ?? "");
  if (!label || (direction !== "credit" && direction !== "debit") || !(amount > 0) || !occurredAt) {
    return { error: "Champs requis manquants." };
  }

  const { supabase, workspace } = await requireActiveWorkspace();
  try {
    await assertPeriodEditable(supabase, workspace.id, occurredAt);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mois clôturé." };
  }

  // Anti-double-submit : un double-clic réseau sur "Ajouter" ne doit pas créer
  // deux transactions manuelles identiques (impact direct sur les chiffres).
  const tenSecondsAgo = new Date(Date.now() - 10_000).toISOString();
  const { data: recentDuplicate } = await supabase
    .from("finance_transactions")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("source", "manual")
    .eq("direction", direction)
    .eq("amount", amount)
    .eq("occurred_at", occurredAt)
    .eq("label", label)
    .gte("created_at", tenSecondsAgo)
    .maybeSingle();
  if (recentDuplicate) {
    revalidateFinance();
    return { success: true };
  }

  const { error } = await supabase.from("finance_transactions").insert({
    workspace_id: workspace.id,
    source: "manual",
    direction,
    amount,
    occurred_at: occurredAt,
    label,
    attachment_status: "not_applicable",
  });
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

const ALLOWED_RECURRENCE: RecurrenceType[] = ["none", "monthly", "quarterly", "yearly"];

export async function createExpense(formData: FormData) {
  const supplierName = String(formData.get("supplierName") ?? "").trim();
  const amountExcludingTax = Number(formData.get("amountExcludingTax") ?? 0);
  const vatAmount = Number(formData.get("vatAmount") ?? 0);
  const categoryId = String(formData.get("categoryId") ?? "") || null;
  const invoiceDate = String(formData.get("invoiceDate") ?? "") || null;
  const recurrenceType = (String(formData.get("recurrenceType") ?? "none") || "none") as RecurrenceType;
  if (!supplierName || !(amountExcludingTax >= 0)) return { error: "Champs requis manquants." };
  if (!ALLOWED_RECURRENCE.includes(recurrenceType)) return { error: "Périodicité invalide." };

  const { supabase, workspace, user } = await requireActiveWorkspace();

  if (invoiceDate) {
    try {
      await assertPeriodEditable(supabase, workspace.id, invoiceDate);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Mois clôturé." };
    }
  }

  // Anti-double-submit : cf. createManualTransaction.
  const tenSecondsAgo = new Date(Date.now() - 10_000).toISOString();
  const { data: recentDuplicate } = await supabase
    .from("finance_expenses")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("supplier_name", supplierName)
    .eq("amount_excluding_tax", amountExcludingTax)
    .eq("vat_amount", vatAmount)
    .eq("invoice_date", invoiceDate)
    .gte("created_at", tenSecondsAgo)
    .maybeSingle();
  if (recentDuplicate) {
    revalidateFinance();
    return { success: true };
  }

  const { error } = await supabase.from("finance_expenses").insert({
    workspace_id: workspace.id,
    supplier_name: supplierName,
    category_id: categoryId,
    amount_excluding_tax: amountExcludingTax,
    vat_amount: vatAmount,
    amount_including_tax: amountExcludingTax + vatAmount,
    invoice_date: invoiceDate,
    recurrence_type: recurrenceType,
    created_by_user_id: user.id,
  });
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}
