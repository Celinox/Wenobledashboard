// Adaptateur réel pour Fireflies — API GraphQL authentifiée par un simple
// jeton API (Authorization: Bearer). Fait un vrai appel réseau, ne simule
// jamais un succès (section 7/16).
import type { ApiAdapter, ApiCredentials } from "./types";
import type { ConnectionTestResult } from "../types";

const GRAPHQL_URL = "https://api.fireflies.ai/graphql";
const FIREFLIES_TIMEOUT_MS = 15_000;

// Sans timeout, un fetch() qui ne répond jamais bloque indéfiniment la
// requête serveur qui l'appelle (import CRM, recherche de réunions).
function firefliesFetch(init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FIREFLIES_TIMEOUT_MS);
  return fetch(GRAPHQL_URL, { ...init, signal: controller.signal }).finally(() => clearTimeout(timeout));
}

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
      response = await firefliesFetch({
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

  async getTranscript(): Promise<never> {
    throw new Error("getTranscript() n'est pas encore implémentée — seul testConnection() est branché pour l'instant.");
  }

  async getParticipants(): Promise<never> {
    throw new Error("getParticipants() n'est pas encore implémentée — seul testConnection() est branché pour l'instant.");
  }

  /**
   * Recherche des transcripts Fireflies filtrés par participant et période —
   * champs vérifiés contre la documentation publique GraphQL de Fireflies
   * (https://docs.fireflies.ai/graphql-api/query/transcripts). Le filtre
   * `participant_email` (scalaire) est marqué déprécié par Fireflies au
   * profit de `participants` (liste) — utilisé ici pour éviter un
   * comportement instable sur un argument déprécié. Non testé contre un
   * compte réel (aucun jeton disponible dans cet environnement) : à
   * vérifier au premier usage réel.
   */
  async searchTranscriptsByParticipant(
    apiKey: string,
    participantEmail: string,
    fromDateIso: string,
    toDateIso: string
  ): Promise<
    | { ok: true; meetings: FirefliesMeeting[] }
    | { ok: false; errorCode: "unreachable" | "auth" | "api_error"; message: string }
  > {
    const query = `
      query Search($participants: [String!], $fromDate: DateTime, $toDate: DateTime) {
        transcripts(participants: $participants, fromDate: $fromDate, toDate: $toDate) {
          id
          title
          date
          duration
          organizer_email
          participants
          transcript_url
          summary {
            overview
            action_items
          }
        }
      }
    `;

    let response: Response;
    try {
      response = await firefliesFetch({
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          query,
          variables: { participants: [participantEmail], fromDate: fromDateIso, toDate: toDateIso },
        }),
      });
    } catch {
      return { ok: false, errorCode: "unreachable", message: "L'API Fireflies n'a pas pu être jointe." };
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, errorCode: "auth", message: "La connexion Fireflies doit être réactivée." };
    }

    // Un GraphQL bien formé renvoie souvent {errors: [...]} avec un statut
    // HTTP non-2xx (400) plutôt que 200 — lire le corps AVANT de conclure
    // sur le statut HTTP seul, sinon le vrai message d'erreur Fireflies
    // (le seul indice exploitable pour corriger la requête) est perdu et
    // remplacé par un "Erreur Fireflies (400)" qui ne dit rien.
    const rawText = await response.text().catch(() => "");
    let body: { data?: { transcripts?: RawFirefliesTranscript[] }; errors?: { message: string }[] } | null = null;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      body = null;
    }

    if (body?.errors && body.errors.length > 0) {
      const message = body.errors[0]?.message ?? "Erreur inconnue.";
      const isAuthError = /auth|token|unauthorized/i.test(message);
      return {
        ok: false,
        errorCode: isAuthError ? "auth" : "api_error",
        message: isAuthError ? "La connexion Fireflies doit être réactivée." : `Erreur Fireflies : ${message}`,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        errorCode: "api_error",
        message: `Erreur Fireflies (${response.status})${rawText ? ` : ${rawText.slice(0, 300)}` : "."}`,
      };
    }
    if (!body) {
      return { ok: false, errorCode: "api_error", message: "Réponse Fireflies illisible." };
    }

    const meetings = (body.data?.transcripts ?? []).map((t): FirefliesMeeting => ({
      externalId: t.id,
      title: t.title,
      startedAt: new Date(t.date).toISOString(),
      durationMinutes: t.duration ? Math.round(t.duration / 60) : null,
      organizerEmail: t.organizer_email ?? null,
      participants: toStringArray(t.participants),
      transcriptUrl: t.transcript_url ?? null,
      summary: t.summary?.overview ?? null,
      actionItems: toStringArray(t.summary?.action_items),
    }));

    return { ok: true, meetings };
  }
}

// L'API Fireflies ne renvoie pas toujours ces champs comme des tableaux
// (parfois `null`, une chaîne unique, ou absent selon le compte/la
// réunion) — normaliser ici plutôt que de laisser planter tout appelant
// qui suppose un tableau (cf. bug réel constaté : "action_items.map is not
// a function" sur un vrai compte).
function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  if (typeof value === "string" && value.trim()) return [value];
  return [];
}

type RawFirefliesTranscript = {
  id: string;
  title: string;
  date: string;
  duration: number | null;
  organizer_email: string | null;
  participants: string[] | null;
  transcript_url: string | null;
  summary: { overview: string | null; action_items: string[] | null } | null;
};

export type FirefliesMeeting = {
  externalId: string;
  title: string;
  startedAt: string;
  durationMinutes: number | null;
  organizerEmail: string | null;
  participants: string[];
  transcriptUrl: string | null;
  summary: string | null;
  actionItems: string[];
};
