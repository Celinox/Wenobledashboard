// Structure conforme à l'interface ApiAdapter (section 5), pas encore
// branchée sur une vraie requête HTTP Qonto — aucune app/clé réelle
// disponible dans cet environnement. Ne jamais renvoyer un succès simulé :
// testConnection() échoue explicitement tant qu'aucune implémentation
// réelle n'est faite. Les méthodes propres au fournisseur (createQuote...)
// lèvent AdapterNotImplementedError si on tente de les appeler.
import { AdapterNotImplementedError, type ApiAdapter, type ApiCredentials } from "./types";
import type { ConnectionTestResult } from "../types";

export class QontoApiAdapter implements ApiAdapter {
  readonly providerSlug = "qonto";

  async testConnection(_credentials: ApiCredentials): Promise<ConnectionTestResult> {
    return {
      success: false,
      message: "Aucun adaptateur réel n'est branché pour Qonto dans cet environnement.",
      errorCode: "not_implemented",
      recommendedAction: "Fournir une clé API Qonto réelle pour activer un test de connexion réel.",
    };
  }

  getCapabilities() {
    return [
      { key: "get_customer", name: "Récupérer un client", description: "Lire les informations d'un client Qonto.", direction: "in" as const },
      { key: "create_quote", name: "Créer un devis", description: "Créer un devis dans Qonto.", direction: "out" as const },
      { key: "get_quote", name: "Récupérer un devis", description: "Lire le statut et le PDF d'un devis.", direction: "in" as const },
      { key: "list_quotes", name: "Lister les devis", description: "Lister les devis existants.", direction: "in" as const },
    ];
  }

  async createQuote(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }

  async getQuote(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }

  async listQuotes(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }

  async getCustomer(): Promise<never> {
    throw new AdapterNotImplementedError(this.providerSlug);
  }
}
