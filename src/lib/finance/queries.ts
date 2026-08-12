import type { SupabaseClient } from "@supabase/supabase-js";
import type { FinanceCategory, FinanceClassificationRule, FinanceExpense, FinanceTransaction } from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

const TRANSACTION_COLUMNS = "*, category:finance_categories!finance_transactions_category_id_fkey(id, name, ebitda_treatment), suggested_category:finance_categories!finance_transactions_suggested_category_id_fkey(id, name)";

export async function getFinanceCategories(supabase: SupabaseClient, workspaceId: string): Promise<FinanceCategory[]> {
  const { data } = await supabase.from("finance_categories").select("*").eq("workspace_id", workspaceId).order("name");
  return (data ?? []) as FinanceCategory[];
}

export type FinanceTransactionsPage = { transactions: FinanceTransaction[]; totalCount: number };

/**
 * Pagination réelle côté serveur (`.range()` + `count: "exact"`) — jamais
 * un chargement complet suivi d'un découpage côté client. `page` est
 * 1-indexé ; sans `page`/`pageSize`, retourne la première page de 1000
 * lignes (comportement précédent conservé pour les appelants qui ne
 * paginent pas, ex. `getResetPreview`-style comptages ailleurs).
 */
export async function getFinanceTransactions(
  supabase: SupabaseClient,
  workspaceId: string,
  filters?: { onlyMissingAttachments?: boolean; onlyUnverified?: boolean; categoryId?: string; limit?: number; page?: number; pageSize?: number }
): Promise<FinanceTransactionsPage> {
  let query = supabase
    .from("finance_transactions")
    .select(TRANSACTION_COLUMNS, { count: "exact" })
    .eq("workspace_id", workspaceId)
    .order("occurred_at", { ascending: false });

  if (filters?.onlyMissingAttachments) query = query.eq("attachment_status", "missing");
  if (filters?.onlyUnverified) query = query.eq("is_verified", false);
  if (filters?.categoryId) query = query.eq("category_id", filters.categoryId);

  if (filters?.page && filters?.pageSize) {
    const from = (filters.page - 1) * filters.pageSize;
    query = query.range(from, from + filters.pageSize - 1);
  } else if (filters?.limit) {
    query = query.limit(filters.limit);
  }

  const { data, count } = await query;
  return {
    transactions: (data ?? []).map((t) => ({ ...t, category: unwrapRef(t.category), suggested_category: unwrapRef(t.suggested_category) })) as unknown as FinanceTransaction[],
    totalCount: count ?? 0,
  };
}

/** Transactions dont la classification (catégorie + type de charge) n'a pas encore été validée par un humain — c'est la liste "À valider" (§10/§11 du chantier cockpit). */
export async function getTransactionsToValidate(supabase: SupabaseClient, workspaceId: string, limit = 50): Promise<FinanceTransaction[]> {
  const { data } = await supabase
    .from("finance_transactions")
    .select(TRANSACTION_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("needs_review", true)
    .order("occurred_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((t) => ({ ...t, category: unwrapRef(t.category), suggested_category: unwrapRef(t.suggested_category) })) as unknown as FinanceTransaction[];
}

export async function getClassificationRules(supabase: SupabaseClient, workspaceId: string): Promise<FinanceClassificationRule[]> {
  const { data } = await supabase
    .from("finance_classification_rules")
    .select("*, category:finance_categories(id, name)")
    .eq("workspace_id", workspaceId)
    .order("last_applied_at", { ascending: false, nullsFirst: false });
  return (data ?? []).map((r) => ({ ...r, category: unwrapRef(r.category) })) as unknown as FinanceClassificationRule[];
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
  needsReviewCount: number;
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

  const [current, previous, { count: needsReviewCount }, { data: accounts }, { data: integration }] = await Promise.all([
    computePeriodTotals(supabase, workspaceId, monthStartIso, tomorrowIso),
    canCompare ? computePeriodTotals(supabase, workspaceId, prevMonthStartIso, monthStartIso) : Promise.resolve(null),
    supabase.from("finance_transactions").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("needs_review", true),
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
    needsReviewCount: needsReviewCount ?? 0,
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

// Le justificatif manquant et "non vérifiée" ne sont plus mis en avant ici
// (retiré de la vue principale à la demande de l'utilisateur) — remplacés
// par la liste "À valider" (getTransactionsToValidate), plus actionnable
// puisqu'elle porte une vraie suggestion de classification. Le champ
// attachment_status reste modifiable depuis la fiche transaction.
/** Uniquement des éléments nécessitant une action réelle — jamais une variation normale. */
export async function getFinanceAlerts(supabase: SupabaseClient, workspaceId: string): Promise<FinanceAlert[]> {
  const alerts: FinanceAlert[] = [];

  const { data: integration } = await supabase
    .from("workspace_integrations")
    .select("status, last_error_message")
    .eq("workspace_id", workspaceId)
    .eq("status", "error")
    .maybeSingle();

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
