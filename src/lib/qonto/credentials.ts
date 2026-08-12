// Deux méthodes d'authentification Qonto coexistent, stockées sous la même
// forme générique (`integration_secrets`, JSON chiffré) mais distinguées
// par `mode` :
// - "oauth" : app Partner Qonto approuvée (client_id/secret + access/refresh
//   token) — nécessite que Qonto ait validé l'app, ce qui est une démarche
//   externe, pas un problème de code.
// - "api_key" : clé API classique générée depuis le dashboard Qonto
//   (Paramètres > API), utilisable immédiatement, sans approbation Qonto.
export type QontoOAuthCredential = {
  mode: "oauth";
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string;
  scopes: string[];
};

export type QontoApiKeyCredential = {
  mode: "api_key";
  login: string;
  secretKey: string;
};

export type QontoCredential = QontoOAuthCredential | QontoApiKeyCredential;

// Ancien format stocké par storeQontoTokens avant l'ajout de `mode` — sans
// ce garde, toute connexion OAuth créée avant ce correctif serait
// interprétée comme invalide au lieu d'être traitée comme "oauth".
export function normalizeQontoCredential(raw: unknown): QontoCredential {
  const value = raw as Record<string, unknown>;
  if (value.mode === "api_key") {
    return { mode: "api_key", login: value.login as string, secretKey: value.secretKey as string };
  }
  return {
    mode: "oauth",
    accessToken: value.accessToken as string,
    refreshToken: (value.refreshToken as string | null) ?? null,
    expiresAt: value.expiresAt as string,
    scopes: (value.scopes as string[]) ?? [],
  };
}

/** Authorization littéral attendu par l'API Qonto — jamais de Bearer pour une clé API classique. */
export function buildQontoAuthHeader(credential: QontoCredential): string {
  if (credential.mode === "api_key") return `${credential.login}:${credential.secretKey}`;
  return `Bearer ${credential.accessToken}`;
}
