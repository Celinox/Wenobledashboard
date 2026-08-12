import type { SupabaseClient } from "@supabase/supabase-js";
import type { ChargeType } from "./types";

function normalizeMatchValue(value: string): string {
  return value.trim().toLowerCase();
}

export type ClassificationSuggestion =
  | { kind: "rule"; categoryId: string | null; chargeType: ChargeType | null; ruleId: string }
  | { kind: "auto"; categoryId: string | null; chargeType: ChargeType | null; confidence: number };

/**
 * Détermine si une transaction correspond à une règle explicite (créée par
 * une validation humaine précédente — appliquée directement) ou seulement à
 * une récurrence dans l'historique du même fournisseur (une simple
 * suggestion, jamais appliquée sans validation). Aucun appel IA — uniquement
 * des règles déterministes (§13 : ne pas déclencher un traitement coûteux si
 * une règle suffit).
 */
export async function suggestClassification(
  supabase: SupabaseClient,
  workspaceId: string,
  counterpartyName: string | null
): Promise<ClassificationSuggestion | null> {
  if (!counterpartyName?.trim()) return null;
  const normalized = normalizeMatchValue(counterpartyName);

  const { data: rule } = await supabase
    .from("finance_classification_rules")
    .select("id, category_id, charge_type")
    .eq("workspace_id", workspaceId)
    .eq("match_field", "counterparty_name")
    .eq("match_value", normalized)
    .maybeSingle();

  if (rule) {
    return { kind: "rule", categoryId: rule.category_id as string | null, chargeType: rule.charge_type as ChargeType | null, ruleId: rule.id as string };
  }

  // Pas de règle explicite — cherche si ce fournisseur a déjà été classé de
  // façon cohérente par le passé (≥2 transactions validées avec la même
  // catégorie ET le même type de charge). Simple récurrence observée, pas
  // une décision : reste une suggestion à valider (§10).
  const { data: history } = await supabase
    .from("finance_transactions")
    .select("category_id, charge_type")
    .eq("workspace_id", workspaceId)
    .eq("needs_review", false)
    .ilike("counterparty_name", counterpartyName.trim())
    .not("category_id", "is", null)
    .order("occurred_at", { ascending: false })
    .limit(10);

  if (!history || history.length < 2) return null;

  const [first, ...rest] = history;
  const consistent = rest.every((h) => h.category_id === first.category_id && h.charge_type === first.charge_type);
  if (!consistent) return null;

  const confidence = Math.min(95, 60 + history.length * 8);
  return { kind: "auto", categoryId: first.category_id as string | null, chargeType: first.charge_type as ChargeType | null, confidence };
}

/**
 * Applique une suggestion à une transaction fraîchement synchronisée —
 * appelé depuis syncQontoForConnection juste après l'upsert. Une règle est
 * appliquée directement (needs_review=false) ; une suggestion faible reste
 * dans suggested_* (needs_review reste true).
 */
export async function applySuggestionToNewTransaction(supabase: SupabaseClient, workspaceId: string, transactionId: string, counterpartyName: string | null) {
  const suggestion = await suggestClassification(supabase, workspaceId, counterpartyName);
  if (!suggestion) return;

  if (suggestion.kind === "rule") {
    await supabase
      .from("finance_transactions")
      .update({ category_id: suggestion.categoryId, charge_type: suggestion.chargeType ?? "to_determine", needs_review: false, classification_source: "rule" })
      .eq("id", transactionId);
    // `times_applied` incrémenté par lecture-écriture (pas d'expression
    // atomique simple via le client JS) — acceptable au vu du faible volume.
    const { data: rule } = await supabase.from("finance_classification_rules").select("times_applied").eq("id", suggestion.ruleId).maybeSingle();
    await supabase
      .from("finance_classification_rules")
      .update({ times_applied: ((rule?.times_applied as number) ?? 0) + 1, last_applied_at: new Date().toISOString() })
      .eq("id", suggestion.ruleId);
  } else {
    await supabase
      .from("finance_transactions")
      .update({ suggested_category_id: suggestion.categoryId, suggested_charge_type: suggestion.chargeType, suggested_confidence: suggestion.confidence })
      .eq("id", transactionId);
  }
}
