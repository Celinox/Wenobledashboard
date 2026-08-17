// Client HTTP Business API Qonto — appels REST directs authentifiés par
// Bearer token OAuth (jamais MCP). Scope volontairement minimal pour la
// Phase 1 : comptes + transactions en lecture seule.

const QONTO_API_BASE = "https://thirdparty.qonto.com/v2";

// `authHeader` est la valeur complète de l'en-tête Authorization — soit
// `Bearer <access_token>` (flux OAuth2 Partner, nécessite une app approuvée
// par Qonto), soit `<login>:<clé secrète>` (clé API classique, sans le mot
// "Bearer" ni encodage Base64 — Qonto documente ce format littéral). Les
// deux méthodes tapent les mêmes endpoints /v2, donc un seul client suffit.
const QONTO_TIMEOUT_MS = 15_000;

async function qontoFetch<T>(path: string, authHeader: string): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), QONTO_TIMEOUT_MS);
  try {
    const res = await fetch(`${QONTO_API_BASE}${path}`, {
      headers: { Authorization: authHeader, "Content-Type": "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Appel Qonto échoué (${res.status}) sur ${path}.`);
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Appel Qonto expiré (> ${QONTO_TIMEOUT_MS / 1000}s) sur ${path}.`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

/** Identifiant de l'organisation Qonto — utilisé pour faire correspondre un webhook entrant à la bonne connexion workspace, sans dépendre du nom du compte. */
export async function fetchQontoOrganizationId(authHeader: string): Promise<string> {
  const data = await qontoFetch<{ organization: { id: string } }>("/organization", authHeader);
  return data.organization.id;
}

export type QontoAccount = {
  id: string;
  name: string;
  iban: string | null;
  currency: string;
  balance: number;
};

export async function fetchQontoAccounts(authHeader: string): Promise<QontoAccount[]> {
  const data = await qontoFetch<{ organization: { bank_accounts: Array<{ id: string; name: string; iban: string | null; currency: string; balance: string }> } }>(
    "/organization",
    authHeader
  );
  return (data.organization?.bank_accounts ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    iban: a.iban,
    currency: a.currency,
    balance: Number(a.balance),
  }));
}

export type QontoTransaction = {
  id: string;
  side: "credit" | "debit";
  amount: number;
  currency: string;
  emitted_at: string;
  settled_at: string | null;
  label: string;
  note: string | null;
  vat_amount: number | null;
  attachment_ids: string[];
};

function mapQontoTransaction(t: Record<string, unknown>): QontoTransaction {
  return {
    id: t.transaction_id as string,
    side: t.side as "credit" | "debit",
    amount: Number(t.amount),
    currency: t.currency as string,
    emitted_at: t.emitted_at as string,
    settled_at: (t.settled_at as string | null) ?? null,
    label: (t.label as string) ?? "",
    note: (t.note as string | null) ?? null,
    vat_amount: t.vat_amount != null ? Number(t.vat_amount) : null,
    attachment_ids: (t.attachment_ids as string[]) ?? [],
  };
}

// Plafond de sécurité — jamais boucler indéfiniment sur une anomalie API
// (ex. `meta.next_page` qui ne redevient jamais `null`). 50 pages à 100 par
// page = 5000 transactions, largement suffisant pour un mois réel.
const MAX_PAGES = 50;

/**
 * Récupère RÉELLEMENT toutes les transactions correspondant aux critères —
 * suit la pagination Qonto (`meta.next_page`/`meta.total_pages`) jusqu'à
 * épuisement, ne considère jamais la première page comme la totalité. Les
 * bornes de dates (`settledAtFrom`/`settledAtTo`, ISO 8601) sont optionnelles
 * — omises, Qonto renvoie ses transactions les plus récentes par défaut.
 */
export async function fetchQontoTransactions(
  authHeader: string,
  bankAccountId: string,
  range?: { settledAtFrom?: string; settledAtTo?: string }
): Promise<QontoTransaction[]> {
  const results: QontoTransaction[] = [];
  let page = 1;

  while (page <= MAX_PAGES) {
    const params = new URLSearchParams({ bank_account_id: bankAccountId, per_page: "100", current_page: String(page) });
    if (range?.settledAtFrom) params.set("settled_at_from", range.settledAtFrom);
    if (range?.settledAtTo) params.set("settled_at_to", range.settledAtTo);

    const data = await qontoFetch<{ transactions: Array<Record<string, unknown>>; meta?: { current_page: number; next_page: number | null; total_pages: number } }>(
      `/transactions?${params.toString()}`,
      authHeader
    );

    results.push(...(data.transactions ?? []).map(mapQontoTransaction));

    const nextPage = data.meta?.next_page ?? null;
    if (!nextPage) break;
    page = nextPage;
  }

  return results;
}
