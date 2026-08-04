// Client HTTP Business API Qonto — appels REST directs authentifiés par
// Bearer token OAuth (jamais MCP). Scope volontairement minimal pour la
// Phase 1 : comptes + transactions en lecture seule.

const QONTO_API_BASE = "https://thirdparty.qonto.com/v2";

async function qontoFetch<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${QONTO_API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`Appel Qonto échoué (${res.status}) sur ${path}.`);
  return res.json() as Promise<T>;
}

/** Identifiant de l'organisation Qonto — utilisé pour faire correspondre un webhook entrant à la bonne connexion workspace, sans dépendre du nom du compte. */
export async function fetchQontoOrganizationId(accessToken: string): Promise<string> {
  const data = await qontoFetch<{ organization: { id: string } }>("/organization", accessToken);
  return data.organization.id;
}

export type QontoAccount = {
  id: string;
  name: string;
  iban: string | null;
  currency: string;
  balance: number;
};

export async function fetchQontoAccounts(accessToken: string): Promise<QontoAccount[]> {
  const data = await qontoFetch<{ organization: { bank_accounts: Array<{ id: string; name: string; iban: string | null; currency: string; balance: string }> } }>(
    "/organization",
    accessToken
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

export async function fetchQontoTransactions(accessToken: string, bankAccountId: string): Promise<QontoTransaction[]> {
  const params = new URLSearchParams({ bank_account_id: bankAccountId, per_page: "100" });
  const data = await qontoFetch<{ transactions: Array<Record<string, unknown>> }>(`/transactions?${params.toString()}`, accessToken);
  return (data.transactions ?? []).map((t) => ({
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
  }));
}
