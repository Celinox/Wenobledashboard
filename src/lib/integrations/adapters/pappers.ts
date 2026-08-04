// Adaptateur réel pour Pappers — le seul de cette tranche réellement
// testable sans app OAuth à enregistrer : authentification par simple clé
// API en paramètre de requête. Fait un vrai appel réseau, ne simule jamais
// un succès (section 7/16).
import type { ApiAdapter, ApiCredentials } from "./types";
import type { ConnectionTestResult } from "../types";

const BASE_URL = "https://api.pappers.fr/v2";

export class PappersApiAdapter implements ApiAdapter {
  readonly providerSlug = "pappers";

  async testConnection(credentials: ApiCredentials): Promise<ConnectionTestResult> {
    if (!credentials.secret) {
      return {
        success: false,
        message: "Clé API manquante.",
        authValid: false,
        errorCode: "missing_key",
        recommendedAction: "Renseigne une clé API Pappers valide.",
      };
    }

    const startedAt = Date.now();
    const url = `${BASE_URL}/recherche?q=recherche-test&api_token=${encodeURIComponent(credentials.secret)}&par_page=1`;

    let response: Response;
    try {
      response = await fetch(url, { method: "GET" });
    } catch {
      return {
        success: false,
        message: "L'API Pappers n'a pas pu être jointe.",
        apiReachable: false,
        responseTimeMs: Date.now() - startedAt,
        errorCode: "unreachable",
        recommendedAction: "Vérifie ta connexion réseau et réessaie.",
      };
    }

    const responseTimeMs = Date.now() - startedAt;

    if (response.status === 401 || response.status === 403) {
      return {
        success: false,
        message: "Authentification refusée.",
        authValid: false,
        apiReachable: true,
        responseTimeMs,
        errorCode: String(response.status),
        recommendedAction: "Remplace la clé API — elle est invalide ou expirée.",
      };
    }

    if (!response.ok) {
      return {
        success: false,
        message: `L'API Pappers a répondu avec une erreur (${response.status}).`,
        apiReachable: true,
        responseTimeMs,
        errorCode: String(response.status),
        recommendedAction: "Vérifie le statut de ton compte Pappers.",
      };
    }

    return {
      success: true,
      message: "Connexion réussie.",
      authValid: true,
      apiReachable: true,
      responseTimeMs,
      capabilitiesDiscovered: this.getCapabilities().map((c) => ({ name: c.name, description: c.description })),
    };
  }

  getCapabilities() {
    return [
      { key: "get_company", name: "Récupérer une entreprise", description: "Fiche complète d'une entreprise à partir de son SIREN.", direction: "in" as const },
      { key: "search_companies", name: "Rechercher des entreprises", description: "Recherche par nom, dirigeant ou activité.", direction: "in" as const },
      { key: "get_documents", name: "Récupérer les documents légaux", description: "Statuts, comptes annuels et actes déposés.", direction: "in" as const },
    ];
  }
}
