// Périodes financières (mois) — sélecteur global, statut de clôture,
// protection des mois validés. Pas de "use server" ici : ce module est
// utilisé aussi bien par des Server Components (lecture) que par des Server
// Actions d'autres fichiers (categorizeTransaction, etc.) — même raison que
// src/lib/qonto/sync.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { toLocalIsoDate } from "./monthly-analytics";

export type PeriodStatus = "open" | "to_validate" | "validated" | "reopened";
export type SyncStatus = "partial" | "syncing" | "complete" | "error";

export type FinancePeriod = {
  id: string;
  workspace_id: string;
  month: string; // "YYYY-MM-DD", 1er du mois
  status: PeriodStatus;
  validated_at: string | null;
  validated_by_user_id: string | null;
  reopened_at: string | null;
  reopened_by_user_id: string | null;
  reopen_reason: string | null;
  sync_status: SyncStatus;
  first_transaction_fetched_at: string | null;
  last_transaction_fetched_at: string | null;
  data_quality_score: number | null;
};

/** Affichage dérivé — jamais stocké : "À préparer" (mois en cours/futur) vs "À valider" (mois passé, pas encore validé) se déduisent de la date, pas d'un statut DB séparé. */
export type PeriodDisplayStatus = "to_prepare" | "to_validate" | "validated" | "reopened";

export function derivePeriodDisplayStatus(period: FinancePeriod | null, monthStart: Date): PeriodDisplayStatus {
  if (period?.status === "validated") return "validated";
  if (period?.status === "reopened") return "reopened";
  const now = new Date();
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  return monthStart.getTime() >= currentMonthStart.getTime() ? "to_prepare" : "to_validate";
}

export const PERIOD_DISPLAY_STATUS_LABELS: Record<PeriodDisplayStatus, string> = {
  to_prepare: "À préparer",
  to_validate: "À valider",
  validated: "Validé",
  reopened: "Réouvert",
};

export function monthStartOf(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** Récupère la période, ou la crée en statut "open" si elle n'existe pas encore (premier accès à ce mois). */
export async function getOrCreatePeriod(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<FinancePeriod> {
  const monthIso = toLocalIsoDate(monthStartOf(monthStart));
  const { data: existing } = await supabase.from("finance_periods").select("*").eq("workspace_id", workspaceId).eq("month", monthIso).maybeSingle();
  if (existing) return existing as FinancePeriod;

  const { data: created, error } = await supabase.from("finance_periods").insert({ workspace_id: workspaceId, month: monthIso }).select("*").single();
  if (error) {
    // Course possible (deux requêtes concurrentes créent le même mois) — la contrainte unique fait échouer l'une des deux, on relit simplement.
    const { data: refetched } = await supabase.from("finance_periods").select("*").eq("workspace_id", workspaceId).eq("month", monthIso).maybeSingle();
    if (refetched) return refetched as FinancePeriod;
    throw new Error(error.message);
  }
  return created as FinancePeriod;
}

export async function getPeriodStatus(supabase: SupabaseClient, workspaceId: string, monthStart: Date): Promise<FinancePeriod> {
  return getOrCreatePeriod(supabase, workspaceId, monthStart);
}

export async function listPeriods(supabase: SupabaseClient, workspaceId: string, limit = 24): Promise<FinancePeriod[]> {
  const { data } = await supabase.from("finance_periods").select("*").eq("workspace_id", workspaceId).order("month", { ascending: false }).limit(limit);
  return (data ?? []) as FinancePeriod[];
}

/** true si au moins un mois de ce workspace est actuellement validé (utilisé pour bloquer une réinitialisation globale par prudence). */
export async function hasAnyValidatedPeriod(supabase: SupabaseClient, workspaceId: string): Promise<{ any: boolean; months: string[] }> {
  const { data } = await supabase.from("finance_periods").select("month").eq("workspace_id", workspaceId).eq("status", "validated");
  const months = (data ?? []).map((r) => (r.month as string).slice(0, 7));
  return { any: months.length > 0, months };
}

/**
 * Bloque toute modification touchant une transaction d'un mois déjà validé
 * — lève une erreur explicite plutôt que d'échouer silencieusement ou de
 * laisser un mois clôturé changer de figures sans qu'on le sache. Seule une
 * réouverture explicite (reopenPeriod, owner/admin, motif obligatoire)
 * repasse le mois en éditable.
 */
/**
 * Stratégie de cache HTTP pour un mois donné — un mois validé est par
 * définition immuable (snapshot figé), un long cache public est donc sûr ;
 * le mois courant (ou tout mois non validé) doit rester à jour à chaque
 * requête. Utilisé par les endpoints d'agrégation (B6) via l'en-tête
 * Cache-Control — le champ statique `export const revalidate` d'une route
 * ne peut pas varier par requête, contrairement à un en-tête de réponse.
 */
export function getCacheStrategyForMonth(status: PeriodStatus): string {
  return status === "validated" ? "public, max-age=3600, immutable" : "no-store";
}

export async function assertPeriodEditable(supabase: SupabaseClient, workspaceId: string, occurredAtIso: string): Promise<void> {
  const d = new Date(occurredAtIso);
  if (Number.isNaN(d.getTime())) return;
  const monthIso = toLocalIsoDate(monthStartOf(d));
  const { data: period } = await supabase.from("finance_periods").select("status").eq("workspace_id", workspaceId).eq("month", monthIso).maybeSingle();
  if (period?.status === "validated") {
    throw new Error(`Le mois ${monthIso.slice(0, 7)} est clôturé — réouvre-le depuis Analyse mensuelle avant de le modifier.`);
  }
}

/**
 * Politique de date d'un mois financier : un mois est déterminé par
 * `settled_at` (date de règlement bancaire réelle communiquée par Qonto),
 * jamais `emitted_at` — cohérent avec les bornes déjà utilisées par
 * `syncQontoForConnection`/`fetchQontoTransactions`. Documenté ici pour
 * qu'une seule définition fasse foi dans tout le module.
 */
export const PERIOD_DATE_FIELD_POLICY = "Un mois est déterminé par la date de règlement bancaire (settled_at), jamais la date d'émission.";

/**
 * Recalcule et écrit sync_status/first/last transaction fetched/qualité
 * pour un mois donné — appelé après chaque synchro Qonto touchant ce mois
 * (src/lib/qonto/sync.ts). `fullyCovered` : true si la plage synchronisée
 * couvrait le mois entier (sync_status="complete"), false si seule une
 * partie du mois a été demandée (sync_status="partial", ex. fenêtre
 * glissante par défaut de 90 jours qui mord sur un mois sans le couvrir
 * en entier) — jamais présenté comme complet sans preuve.
 */
export async function refreshPeriodSyncQuality(
  supabase: SupabaseClient,
  workspaceId: string,
  monthStart: Date,
  outcome: "complete" | "partial" | "error"
): Promise<void> {
  const monthIso = toLocalIsoDate(monthStartOf(monthStart));
  const monthEndIso = toLocalIsoDate(new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1));
  await getOrCreatePeriod(supabase, workspaceId, monthStart);

  if (outcome === "error") {
    await supabase.from("finance_periods").update({ sync_status: "error" }).eq("workspace_id", workspaceId).eq("month", monthIso);
    return;
  }

  const { data: rows } = await supabase
    .from("finance_transactions")
    .select("settled_at, category_id, charge_type, needs_review, attachment_status, direction, amount")
    .eq("workspace_id", workspaceId)
    .eq("source", "qonto")
    .gte("occurred_at", monthIso)
    .lt("occurred_at", monthEndIso);

  const transactions = rows ?? [];
  const settledDates = transactions.map((r) => r.settled_at as string | null).filter((v): v is string => !!v).sort();
  const firstFetched = settledDates[0] ?? null;
  const lastFetched = settledDates[settledDates.length - 1] ?? null;

  // Score honnête, sans magie : % de transactions correctement traitées
  // (classifiées ET, pour les débits significatifs >= 50€, avec un
  // justificatif renseigné). Un mois sans transaction n'a pas de score
  // (null), jamais un 100% trompeur pour absence de données.
  let scored = 0;
  let ok = 0;
  for (const tx of transactions) {
    scored += 1;
    const classified = tx.needs_review === false && !!tx.category_id;
    const significantDebit = tx.direction === "debit" && Number(tx.amount) >= 50;
    const attachmentOk = !significantDebit || tx.attachment_status !== "missing";
    if (classified && attachmentOk) ok += 1;
  }
  const dataQualityScore = scored > 0 ? Math.round((ok / scored) * 100) : null;

  await supabase
    .from("finance_periods")
    .update({
      sync_status: outcome,
      first_transaction_fetched_at: firstFetched,
      last_transaction_fetched_at: lastFetched,
      data_quality_score: dataQualityScore,
    })
    .eq("workspace_id", workspaceId)
    .eq("month", monthIso);
}
