// Structure conforme (section 5), pas encore branchée sur une vraie requête
// Ubersuggest — voir qonto.ts pour le raisonnement.
import { AdapterNotImplementedError, type ApiAdapter, type ApiCredentials } from "./types";
import type { ConnectionTestResult } from "../types";

export class UbersuggestApiAdapter implements ApiAdapter {
  readonly providerSlug = "ubersuggest";

  async testConnection(_credentials: ApiCredentials): Promise<ConnectionTestResult> {
    return {
      success: false,
      message: "Aucun adaptateur réel n'est branché pour Ubersuggest dans cet environnement.",
      errorCode: "not_implemented",
      recommendedAction: "Fournir une clé API Ubersuggest réelle pour activer un test de connexion réel.",
    };
  }

  getCapabilities() {
    return [
      { key: "get_keywords", name: "Récupérer des mots-clés", description: "Volume et difficulté pour un mot-clé.", direction: "in" as const },
      { key: "get_traffic_estimate", name: "Estimer le trafic", description: "Estimation de trafic pour un domaine.", direction: "in" as const },
      { key: "get_competitors", name: "Récupérer les concurrents", description: "Domaines concurrents sur un mot-clé.", direction: "in" as const },
      { key: "get_domain_overview", name: "Aperçu d'un domaine", description: "Données SEO globales d'un domaine.", direction: "in" as const },
    ];
  }

  async getKeywords(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }

  async getTrafficEstimate(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }

  async getCompetitors(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }
}
