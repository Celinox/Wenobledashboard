"use server";

import { revalidatePath } from "next/cache";
import { requireFinanceAdmin } from "./permissions";
import { hasAnyValidatedPeriod } from "./periods";
import { getQontoConnection } from "@/lib/qonto/actions";
import { syncQontoForConnection } from "@/lib/qonto/sync";

export type ResetPreview = {
  qontoCount: number;
  manualCount: number;
  closedMonthsAffected: number;
  closedMonths: string[];
};

export async function getResetPreview(): Promise<ResetPreview> {
  const { supabase, workspace } = await requireFinanceAdmin();

  const [{ count: qontoCount }, { count: manualCount }, validated] = await Promise.all([
    supabase.from("finance_transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).eq("source", "qonto"),
    supabase.from("finance_transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspace.id).in("source", ["manual", "import"]),
    hasAnyValidatedPeriod(supabase, workspace.id),
  ]);

  return { qontoCount: qontoCount ?? 0, manualCount: manualCount ?? 0, closedMonthsAffected: validated.months.length, closedMonths: validated.months };
}

const CONFIRMATION_PHRASE = "RÉINITIALISER";

/**
 * Supprime UNIQUEMENT les transactions synchronisées depuis Qonto
 * (`source = 'qonto'`) — jamais les transactions manuelles/import, jamais
 * les catégories, jamais les règles de classification (elles sont indexées
 * par fournisseur, pas par transaction, donc elles survivent et
 * s'appliqueront immédiatement à la resynchronisation). Les pièces jointes
 * et l'historique de classification liés à ces transactions Qonto sont
 * supprimés en cascade (FK) — attendu, puisque les transactions seront
 * recréées à l'identique par la resynchronisation qui suit. Rien n'est
 * jamais supprimé côté Qonto lui-même : uniquement les données locales
 * réimportables.
 */
export async function resetSyncedTransactions(formData: FormData) {
  const confirmation = String(formData.get("confirmation") ?? "");
  if (confirmation !== CONFIRMATION_PHRASE) {
    return { error: `Tape exactement « ${CONFIRMATION_PHRASE} » pour confirmer.` };
  }

  const { supabase, workspace } = await requireFinanceAdmin();

  const validated = await hasAnyValidatedPeriod(supabase, workspace.id);
  if (validated.any) {
    return { error: `Des mois sont clôturés (${validated.months.join(", ")}) — réouvre-les depuis Analyse mensuelle avant de réinitialiser, sinon leurs figures validées seraient perdues.` };
  }

  const { error: deleteError, count } = await supabase
    .from("finance_transactions")
    .delete({ count: "exact" })
    .eq("workspace_id", workspace.id)
    .eq("source", "qonto");
  if (deleteError) return { error: deleteError.message };

  const connection = await getQontoConnection(supabase, workspace.id);
  let syncSummary: { fetched: number; created: number; known: number } | { error: string } | null = null;
  if (connection) {
    const result = await syncQontoForConnection(supabase, workspace.id, connection.id as string);
    syncSummary = "error" in result ? { error: result.error } : { fetched: result.fetched, created: result.created, known: result.known };
  }

  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/historique");
  revalidatePath("/finance/analyse-mensuelle");
  revalidatePath("/finance/parametres");

  return { success: true, deletedCount: count ?? 0, syncSummary };
}
