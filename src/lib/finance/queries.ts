import type { SupabaseClient } from "@supabase/supabase-js";
import type { FinanceCategory, FinanceExpense, FinanceTransaction } from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function getFinanceCategories(supabase: SupabaseClient, workspaceId: string): Promise<FinanceCategory[]> {
  const { data } = await supabase.from("finance_categories").select("*").eq("workspace_id", workspaceId).order("name");
  return (data ?? []) as FinanceCategory[];
}

export async function getFinanceTransactions(
  supabase: SupabaseClient,
  workspaceId: string,
  filters?: { onlyMissingAttachments?: boolean; onlyUnverified?: boolean; limit?: number }
): Promise<FinanceTransaction[]> {
  let query = supabase
    .from("finance_transactions")
    .select("*, category:finance_categories(id, name, ebitda_treatment)")
    .eq("workspace_id", workspaceId)
    .order("occurred_at", { ascending: false });

  if (filters?.onlyMissingAttachments) query = query.eq("attachment_status", "missing");
  if (filters?.onlyUnverified) query = query.eq("is_verified", false);
  if (filters?.limit) query = query.limit(filters.limit);

  const { data } = await query;
  return (data ?? []).map((t) => ({ ...t, category: unwrapRef(t.category) })) as FinanceTransaction[];
}

export async function getFinanceExpenses(supabase: SupabaseClient, workspaceId: string, limit = 100): Promise<FinanceExpense[]> {
  const { data } = await supabase
    .from("finance_expenses")
    .select("*, category:finance_categories(id, name)")
    .eq("workspace_id", workspaceId)
    .order("invoice_date", { ascending: false, nullsFirst: false })
    .limit(limit);
  return (data ?? []).map((e) => ({ ...e, category: unwrapRef(e.category) })) as FinanceExpense[];
}

export type PeriodTotals = { cashIn: number; cashOut: number; ebitdaIncluded: number; toReviewCount: number };

async function computePeriodTotals(supabase: SupabaseClient, workspaceId: string, fromIso: string, toIso: string): Promise<PeriodTotals> {
  const { data: tx } = await supabase
    .from("finance_transactions")
    .select("direction, amount, category:finance_categories(ebitda_treatment)")
    .eq("workspace_id", workspaceId)
    .gte("occurred_at", fromIso)
    .lt("occurred_at", toIso);

  let cashIn = 0;
  let cashOut = 0;
  let ebitdaIncluded = 0;
  let toReviewCount = 0;

  for (const t of tx ?? []) {
    const treatment = unwrapRef(t.category as unknown as { ebitda_treatment: string } | { ebitda_treatment: string }[])?.ebitda_treatment;
    if (t.direction === "credit") cashIn += Number(t.amount);
    else cashOut += Number(t.amount);

    if (treatment === "included") ebitdaIncluded += t.direction === "credit" ? Number(t.amount) : -Number(t.amount);
    else if (treatment !== "excluded") toReviewCount += 1;
  }

  return { cashIn, cashOut, ebitdaIncluded, toReviewCount };
}

export type FinanceOverview = {
  current: PeriodTotals;
  previous: PeriodTotals | null;
  missingAttachmentsCount: number;
  unverifiedTransactionsCount: number;
  currentBalance: number | null;
  lastSyncAt: string | null;
  qontoSyncError: string | null;
};

/**
 * Chiffres de la Phase 1 uniquement : trésorerie du mois et un EBITDA calculé
 * exclusivement à partir des transactions dont la catégorie a explicitement
 * un traitement "included" — jamais une estimation implicite (cf.
 * contre-indication "ne pas calculer l'EBITDA uniquement depuis les
 * transactions bancaires" : ceci est affiché comme un indicateur de
 * trésorerie catégorisée, pas comme l'EBITDA comptable final, tant que le
 * cycle devis/facture/encaissement — Phase 2 — n'est pas branché).
 *
 * "reste à encaisser", "décaissements prévus à 30 jours" et "trésorerie
 * prévisionnelle à 90 jours" ne sont volontairement PAS calculés ici : ils
 * exigeraient une table d'encaissements attendus qui n'existe pas encore
 * (Phase 2) — mieux vaut les marquer "non disponible" côté UI que produire un
 * chiffre non fiable.
 */
/** Formate une date LOCALE en "YYYY-MM-DD" sans jamais passer par toISOString() (qui convertit en UTC et décale la date d'un jour pour tout fuseau horaire positif). */
function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function getFinanceOverview(supabase: SupabaseClient, workspaceId: string): Promise<FinanceOverview> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const monthStartIso = toLocalIsoDate(monthStart);
  const prevMonthStartIso = toLocalIsoDate(prevMonthStart);
  // Borne exclusive = demain, pour que les transactions d'AUJOURD'HUI soient
  // comptées (un simple ".lt(occurred_at, aujourd'hui)" les exclurait).
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowIso = toLocalIsoDate(tomorrow);
  // Comparaison seulement si le mois précédent est complet — jamais une
  // variation calculée contre une période partielle.
  const canCompare = now.getDate() > 1;

  const [current, previous, { count: missingAttachmentsCount }, { count: unverifiedCount }, { data: accounts }, { data: integration }] = await Promise.all([
    computePeriodTotals(supabase, workspaceId, monthStartIso, tomorrowIso),
    canCompare ? computePeriodTotals(supabase, workspaceId, prevMonthStartIso, monthStartIso) : Promise.resolve(null),
    supabase.from("finance_transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("attachment_status", "missing"),
    supabase.from("finance_transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("is_verified", false),
    supabase.from("finance_bank_accounts").select("current_balance").eq("workspace_id", workspaceId).eq("is_active", true),
    supabase
      .from("workspace_integrations")
      .select("status, last_sync_at, last_error_message")
      .eq("workspace_id", workspaceId)
      .in("status", ["connected", "error"])
      .order("last_sync_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const currentBalance = (accounts ?? []).length > 0 ? (accounts ?? []).reduce((sum, a) => sum + Number(a.current_balance ?? 0), 0) : null;

  return {
    current,
    previous,
    missingAttachmentsCount: missingAttachmentsCount ?? 0,
    unverifiedTransactionsCount: unverifiedCount ?? 0,
    currentBalance,
    lastSyncAt: (integration?.last_sync_at as string | null) ?? null,
    qontoSyncError: integration?.status === "error" ? ((integration.last_error_message as string | null) ?? "Erreur de synchronisation.") : null,
  };
}

export type FinanceAlert = {
  key: string;
  title: string;
  amount: number | null;
  date: string | null;
  reason: string;
  action: string;
  href: string;
};

/** Uniquement des éléments nécessitant une action réelle — jamais une variation normale. */
export async function getFinanceAlerts(supabase: SupabaseClient, workspaceId: string): Promise<FinanceAlert[]> {
  const alerts: FinanceAlert[] = [];

  const [{ data: missing }, { data: unverified }, { data: integration }] = await Promise.all([
    supabase
      .from("finance_transactions")
      .select("id, counterparty_name, label, amount, occurred_at")
      .eq("workspace_id", workspaceId)
      .eq("attachment_status", "missing")
      .order("occurred_at", { ascending: false })
      .limit(5),
    supabase
      .from("finance_transactions")
      .select("id, counterparty_name, label, amount, occurred_at")
      .eq("workspace_id", workspaceId)
      .eq("is_verified", false)
      .order("occurred_at", { ascending: false })
      .limit(5),
    supabase.from("workspace_integrations").select("status, last_error_message").eq("workspace_id", workspaceId).eq("status", "error").maybeSingle(),
  ]);

  for (const tx of missing ?? []) {
    alerts.push({
      key: `missing-${tx.id}`,
      title: tx.counterparty_name || tx.label || "Transaction sans contrepartie",
      amount: Number(tx.amount),
      date: tx.occurred_at,
      reason: "Justificatif manquant",
      action: "Ajouter le justificatif ou marquer comme sans objet",
      href: "/finance/transactions?filter=missing_attachments",
    });
  }

  for (const tx of unverified ?? []) {
    alerts.push({
      key: `unverified-${tx.id}`,
      title: tx.counterparty_name || tx.label || "Transaction sans contrepartie",
      amount: Number(tx.amount),
      date: tx.occurred_at,
      reason: "Transaction non vérifiée",
      action: "Catégoriser et vérifier la transaction",
      href: "/finance/transactions?filter=unverified",
    });
  }

  if (integration) {
    alerts.push({
      key: "qonto-sync-error",
      title: "Synchronisation Qonto en erreur",
      amount: null,
      date: null,
      reason: (integration.last_error_message as string | null) ?? "Erreur inconnue",
      action: "Reconnecter Qonto depuis Paramètres financiers",
      href: "/finance/parametres",
    });
  }

  return alerts;
}
