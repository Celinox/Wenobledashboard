// Réconciliation automatique Prévu → Réel (Phase C2) — quand une
// transaction bancaire réelle arrive, si elle correspond à une échéance
// attendue (finance_expenses) non encore rapprochée, on les lie plutôt que
// de laisser les deux compter indépendamment (l'échéance ne doit jamais
// être comptée en plus de la transaction réelle dans le prévisionnel).
import type { SupabaseClient } from "@supabase/supabase-js";

const AMOUNT_TOLERANCE = 0.1; // ±10%
const DATE_WINDOW_DAYS = 10;

function normalizeSupplierName(name: string): string {
  return name.trim().toLowerCase();
}

/** true si deux libellés semblent désigner le même fournisseur — comparaison simple par inclusion, jamais une fusion automatique sur un rapprochement trop incertain (montant/date doivent aussi correspondre). */
function suppliersLikelyMatch(a: string, b: string): boolean {
  const na = normalizeSupplierName(a);
  const nb = normalizeSupplierName(b);
  if (!na || !nb) return false;
  return na.includes(nb) || nb.includes(na);
}

/**
 * Tente de rapprocher une transaction bancaire nouvellement synchronisée
 * avec une échéance attendue non réconciliée. Ne fait rien si aucune
 * correspondance suffisamment probable n'est trouvée (fournisseur proche +
 * montant ±10% + échéance à ±10 jours) — jamais un rapprochement forcé.
 */
export async function reconcileExpenseWithTransaction(
  supabase: SupabaseClient,
  workspaceId: string,
  transaction: { id: string; counterpartyName: string; amount: number; occurredAtIso: string }
): Promise<void> {
  if (!transaction.counterpartyName) return;

  const occurredAt = new Date(transaction.occurredAtIso);
  const windowStart = new Date(occurredAt);
  windowStart.setDate(windowStart.getDate() - DATE_WINDOW_DAYS);
  const windowEnd = new Date(occurredAt);
  windowEnd.setDate(windowEnd.getDate() + DATE_WINDOW_DAYS);
  const toIsoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const { data: candidates } = await supabase
    .from("finance_expenses")
    .select("id, supplier_name, amount_including_tax, due_date")
    .eq("workspace_id", workspaceId)
    .is("reconciled_at", null)
    .gte("due_date", toIsoDate(windowStart))
    .lte("due_date", toIsoDate(windowEnd));

  const match = (candidates ?? []).find((c) => {
    if (!c.supplier_name || !suppliersLikelyMatch(c.supplier_name as string, transaction.counterpartyName)) return false;
    const expected = Number(c.amount_including_tax);
    if (expected <= 0) return false;
    return Math.abs(transaction.amount - expected) / expected <= AMOUNT_TOLERANCE;
  });
  if (!match) return;

  await supabase
    .from("finance_expenses")
    .update({ transaction_id: transaction.id, reconciled_at: new Date().toISOString(), status: "paid" })
    .eq("id", match.id);
}
