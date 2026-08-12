// Flux OAuth Qonto Business API — connexion API directe, jamais via MCP (cf.
// contre-indication explicite du chantier FINANCE). Une connexion par
// workspace (pas par utilisateur, contrairement à Google Calendar), car un
// compte Qonto appartient à l'entreprise, pas à un collaborateur.
//
// Nécessite que l'app soit enregistrée et approuvée comme app Partner OAuth
// par Qonto (démarche externe à faire auprès de Qonto, pas un réglage de
// code) — tant que ce n'est pas le cas, `buildQontoAuthUrl` redirige bien
// vers un vrai client_id mais Qonto le rejette (page introuvable côté
// Qonto). En attendant, `src/lib/qonto/credentials.ts` propose une clé API
// classique comme alternative immédiatement utilisable.
import type { QontoOAuthCredential } from "./credentials";

const QONTO_AUTH_URL = "https://oauth.qonto.com/oauth2/auth";
const QONTO_TOKEN_URL = "https://oauth.qonto.com/oauth2/token";

// Scopes minimums pour la Phase 1 : lecture des comptes/transactions et des
// pièces jointes déjà attachées. Pas d'écriture (facturation, virements) tant
// que ce n'est pas explicitement demandé par une phase suivante.
export const QONTO_SCOPES = ["organization.read", "bank_accounts.read", "transactions.read", "attachments.read"];

export function isQontoConfigured(): boolean {
  return Boolean(process.env.QONTO_CLIENT_ID && process.env.QONTO_CLIENT_SECRET);
}

function getRedirectUri(): string {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base}/api/auth/qonto/callback`;
}

export function buildQontoAuthUrl(state: string): string {
  const clientId = process.env.QONTO_CLIENT_ID;
  if (!clientId) throw new Error("QONTO_CLIENT_ID manquant.");
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: QONTO_SCOPES.join(" "),
    state,
  });
  return `${QONTO_AUTH_URL}?${params.toString()}`;
}

export type QontoTokens = QontoOAuthCredential;

export async function exchangeQontoCode(code: string): Promise<QontoTokens> {
  const clientId = process.env.QONTO_CLIENT_ID;
  const clientSecret = process.env.QONTO_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Identifiants Qonto manquants côté serveur.");

  const res = await fetch(QONTO_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: getRedirectUri(),
    }),
  });
  if (!res.ok) throw new Error(`Échange du code Qonto échoué (${res.status}).`);
  const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number; scope: string };
  return {
    mode: "oauth",
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? null,
    expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString(),
    scopes: data.scope ? data.scope.split(" ") : QONTO_SCOPES,
  };
}

export async function refreshQontoAccessToken(refreshToken: string): Promise<{ accessToken: string; expiresAt: string }> {
  const clientId = process.env.QONTO_CLIENT_ID;
  const clientSecret = process.env.QONTO_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Identifiants Qonto manquants côté serveur.");

  const res = await fetch(QONTO_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
  });
  if (!res.ok) throw new Error(`Rafraîchissement du token Qonto échoué (${res.status}).`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  return { accessToken: data.access_token, expiresAt: new Date(Date.now() + data.expires_in * 1000).toISOString() };
}
