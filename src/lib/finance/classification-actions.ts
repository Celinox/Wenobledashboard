"use server";

import { requireActiveWorkspace } from "@/lib/workspace/session";
import { assertPeriodEditable } from "./periods";
import { revalidateFinanceLight as revalidateFinance } from "./finance-engine";
import { logAudit } from "@/lib/audit/service";
import type { ChargeType } from "./types";

function normalizeMatchValue(value: string): string {
  return value.trim().toLowerCase();
}

const ALLOWED_CHARGE_TYPES: ChargeType[] = ["fixed", "variable", "exceptional", "investment", "to_determine"];

type WorkspaceClient = Awaited<ReturnType<typeof requireActiveWorkspace>>["supabase"];

/**
 * Cœur partagé de la validation d'une classification — écrit l'historique,
 * puis mémorise une règle pour ce fournisseur (§12). Utilisé par
 * `validateTransactionClassification` (une transaction) et
 * `bulkValidateTransactions` (plusieurs d'un coup) pour ne jamais dupliquer
 * cette logique.
 */
async function applyClassification(
  supabase: WorkspaceClient,
  workspaceId: string,
  userId: string,
  transactionId: string,
  categoryId: string | null,
  chargeType: ChargeType
): Promise<{ error: string } | { success: true }> {
  const { data: transaction } = await supabase
    .from("finance_transactions")
    .select("id, category_id, charge_type, counterparty_name, occurred_at, label, amount, category:finance_categories!finance_transactions_category_id_fkey(name)")
    .eq("id", transactionId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!transaction) return { error: "Transaction introuvable." };
  try {
    await assertPeriodEditable(supabase, workspaceId, transaction.occurred_at as string);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mois clôturé." };
  }

  const { error } = await supabase
    .from("finance_transactions")
    .update({
      category_id: categoryId,
      charge_type: chargeType,
      needs_review: false,
      classification_source: "manual",
      suggested_category_id: null,
      suggested_charge_type: null,
      suggested_confidence: null,
    })
    .eq("id", transactionId)
    .eq("workspace_id", workspaceId);
  if (error) return { error: error.message };

  // Mutation métier déjà confirmée réussie ci-dessus (error vérifié) — jamais
  // l'inverse (§40 du brief Audit Log). Nom de catégorie "nouvelle" résolu
  // séparément si elle a changé : le `category` joint dans le select
  // ci-dessus reflète l'ancienne valeur (avant l'update).
  let newCategoryName: string | null = null;
  if (categoryId && categoryId !== transaction.category_id) {
    const { data: newCategory } = await supabase.from("finance_categories").select("name").eq("id", categoryId).maybeSingle();
    newCategoryName = newCategory?.name ?? null;
  }
  const oldCategoryRef = transaction.category as { name?: string } | { name?: string }[] | null;
  const oldCategoryName = Array.isArray(oldCategoryRef) ? (oldCategoryRef[0]?.name ?? null) : (oldCategoryRef?.name ?? null);
  await logAudit(supabase, {
    workspaceId,
    actor: { type: "user", userId },
    action: "finance.transaction.classification_changed",
    module: "finance",
    entityType: "finance_transaction",
    entityId: transactionId,
    entityLabel: `${transaction.label ?? "Transaction"} — ${transaction.amount ?? ""} €`.trim(),
    changes: [
      { field: "category", oldValue: oldCategoryName, newValue: categoryId === transaction.category_id ? oldCategoryName : newCategoryName },
      { field: "charge_type", oldValue: transaction.charge_type, newValue: chargeType },
    ],
    source: "web",
  });

  await supabase.from("finance_classification_history").insert({
    transaction_id: transactionId,
    workspace_id: workspaceId,
    old_category_id: transaction.category_id,
    new_category_id: categoryId,
    old_charge_type: transaction.charge_type,
    new_charge_type: chargeType,
    source: "manual",
    changed_by_user_id: userId,
  });

  const counterparty = (transaction.counterparty_name as string | null)?.trim();
  if (counterparty) {
    await supabase.from("finance_classification_rules").upsert(
      {
        workspace_id: workspaceId,
        match_field: "counterparty_name",
        match_value: normalizeMatchValue(counterparty),
        category_id: categoryId,
        charge_type: chargeType === "to_determine" ? null : chargeType,
        created_by_user_id: userId,
        last_applied_at: new Date().toISOString(),
      },
      { onConflict: "workspace_id,match_field,match_value" }
    );
  }

  return { success: true };
}

/**
 * Valide la classification d'une transaction (depuis la liste "À valider"
 * ou directement depuis Transactions).
 */
export async function validateTransactionClassification(formData: FormData): Promise<{ error: string } | { success: true }> {
  const id = String(formData.get("id") ?? "");
  const categoryId = String(formData.get("categoryId") ?? "") || null;
  const chargeType = String(formData.get("chargeType") ?? "to_determine") as ChargeType;
  if (!id) return { error: "Transaction invalide." };
  if (!ALLOWED_CHARGE_TYPES.includes(chargeType)) return { error: "Type de charge invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const result = await applyClassification(supabase, workspace.id, user.id, id, categoryId, chargeType);
  if ("error" in result) return result;

  revalidateFinance();
  return { success: true };
}

/**
 * Valide plusieurs transactions "à valider" d'un coup avec une même
 * catégorie/type de charge — même logique que la validation individuelle,
 * appliquée en boucle contrôlée (pas de requête batch SQL séparée à
 * maintenir). Continue sur les erreurs individuelles et les rapporte toutes
 * plutôt que de s'arrêter à la première (un mois clôturé au milieu du lot
 * ne doit pas silencieusement perdre les autres validations).
 */
export async function bulkValidateTransactions(
  formData: FormData
): Promise<{ error: string } | { partial: true; successCount: number; errors: string[] } | { success: true; successCount: number }> {
  const ids = formData.getAll("ids").map(String).filter(Boolean);
  const categoryId = String(formData.get("categoryId") ?? "") || null;
  const chargeType = String(formData.get("chargeType") ?? "to_determine") as ChargeType;
  if (ids.length === 0) return { error: "Aucune transaction sélectionnée." };
  if (!ALLOWED_CHARGE_TYPES.includes(chargeType)) return { error: "Type de charge invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const errors: string[] = [];
  let successCount = 0;
  for (const id of ids) {
    const result = await applyClassification(supabase, workspace.id, user.id, id, categoryId, chargeType);
    if ("error" in result) errors.push(result.error);
    else successCount += 1;
  }

  revalidateFinance();
  if (errors.length > 0) return { partial: true, successCount, errors };
  return { success: true, successCount };
}

/** "Ignorer" une suggestion — efface la proposition sans la valider, la transaction reste "à déterminer". */
export async function ignoreTransactionSuggestion(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Transaction invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: tx } = await supabase.from("finance_transactions").select("occurred_at").eq("id", id).eq("workspace_id", workspace.id).maybeSingle();
  if (!tx) return { error: "Transaction introuvable." };
  try {
    await assertPeriodEditable(supabase, workspace.id, tx.occurred_at as string);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Mois clôturé." };
  }

  const { error } = await supabase
    .from("finance_transactions")
    .update({ suggested_category_id: null, suggested_charge_type: null, suggested_confidence: null })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

export async function updateClassificationRule(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const categoryId = String(formData.get("categoryId") ?? "") || null;
  const chargeType = (String(formData.get("chargeType") ?? "") || null) as ChargeType | null;
  if (!id) return { error: "Règle invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("finance_classification_rules")
    .update({ category_id: categoryId, charge_type: chargeType })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}

export async function deleteClassificationRule(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Règle invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase.from("finance_classification_rules").delete().eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateFinance();
  return { success: true };
}
