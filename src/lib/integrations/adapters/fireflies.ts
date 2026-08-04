// Adaptateur réel pour Fireflies — API GraphQL authentifiée par un simple
// jeton API (Authorization: Bearer). Fait un vrai appel réseau, ne simule
// jamais un succès (section 7/16).
import type { ApiAdapter, ApiCredentials } from "./types";
import type { ConnectionTestResult } from "../types";

const GRAPHQL_URL = "https://api.fireflies.ai/graphql";

export class FirefliesApiAdapter implements ApiAdapter {
  readonly providerSlug = "fireflies";

  async testConnection(credentials: ApiCredentials): Promise<ConnectionTestResult> {
    if (!credentials.secret) {
      return {
        success: false,
        message: "Clé API manquante.",
        authValid: false,
        errorCode: "missing_key",
        recommendedAction: "Renseigne une clé API Fireflies valide.",
      };
    }

    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetch(GRAPHQL_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${credentials.secret}`,
        },
        body: JSON.stringify({ query: "query { user { name } }" }),
      });
    } catch {
      return {
        success: false,
        message: "L'API Fireflies n'a pas pu être jointe.",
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
        message: `L'API Fireflies a répondu avec une erreur (${response.status}).`,
        apiReachable: true,
        responseTimeMs,
        errorCode: String(response.status),
        recommendedAction: "Réessaie plus tard ou vérifie le statut du service Fireflies.",
      };
    }

    let body: { data?: { user?: { name?: string } }; errors?: { message: string }[] };
    try {
      body = await response.json();
    } catch {
      return {
        success: false,
        message: "Réponse Fireflies illisible.",
        apiReachable: true,
        responseTimeMs,
        errorCode: "invalid_response",
      };
    }

    if (body.errors && body.errors.length > 0) {
      const message = body.errors[0]?.message ?? "Erreur inconnue.";
      const isAuthError = /auth|token|unauthorized/i.test(message);
      return {
        success: false,
        message: isAuthError ? "Authentification refusée." : `L'API a renvoyé une erreur : ${message}`,
        authValid: !isAuthError ? undefined : false,
        apiReachable: true,
        responseTimeMs,
        errorCode: isAuthError ? "401" : "graphql_error",
        recommendedAction: isAuthError
          ? "Remplace la clé API — elle est invalide ou expirée."
          : "Vérifie les droits associés à cette clé sur le compte Fireflies.",
      };
    }

    return {
      success: true,
      message: "Connexion réussie.",
      authValid: true,
      apiReachable: true,
      accountLabel: body.data?.user?.name ?? null,
      responseTimeMs,
      capabilitiesDiscovered: this.getCapabilities().map((c) => ({ name: c.name, description: c.description })),
    };
  }

  getCapabilities() {
    return [
      { key: "list_meetings", name: "Lister les réunions", description: "Récupérer les réunions enregistrées.", direction: "in" as const },
      { key: "get_transcript", name: "Récupérer une transcription", description: "Texte complet d'une réunion.", direction: "in" as const },
      { key: "get_participants", name: "Récupérer les participants", description: "Liste des participants d'une réunion.", direction: "in" as const },
      { key: "get_summary", name: "Récupérer un résumé", description: "Résumé généré d'une réunion.", direction: "in" as const },
    ];
  }

  async listMeetings(): Promise<never> {
    throw new Error("listMeetings() n'est pas encore implémentée — seul testConnection() est branché pour l'instant.");
  }

  async getTranscript(): Promise<never> {
    throw new Error("getTranscript() n'est pas encore implémentée — seul testConnection() est branché pour l'instant.");
  }

  async getParticipants(): Promise<never> {
    throw new Error("getParticipants() n'est pas encore implémentée — seul testConnection() est branché pour l'instant.");
  }
}
