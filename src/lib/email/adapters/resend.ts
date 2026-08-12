// Adaptateur réel pour Resend — API REST authentifiée par clé API
// (Authorization: Bearer). Fait de vrais appels réseau, ne simule jamais un
// domaine créé/vérifié (cf. décision d'architecture du chantier E-mail
// Phase 1 : Resend est l'unique source de vérité pour le statut DNS, ce
// fichier ne fait que relayer sa réponse réelle).
import type { ApiAdapter, ApiCredentials } from "@/lib/integrations/adapters/types";
import type { ConnectionTestResult } from "@/lib/integrations/types";
import type { EmailDnsRecord, EmailDomainStatus } from "../types";

const API_BASE = "https://api.resend.com";

export type ResendDomainResult = {
  id: string;
  name: string;
  status: EmailDomainStatus;
  region: string | null;
  records: EmailDnsRecord[];
};

type RawResendRecord = {
  record: string;
  name: string;
  type: string;
  value: string;
  status?: string;
  ttl?: string;
  priority?: number;
};

type RawResendDomain = {
  id: string;
  name: string;
  status: string;
  region?: string;
  records?: RawResendRecord[];
};

function mapStatus(raw: string): EmailDomainStatus {
  if (raw === "verified") return "verified";
  if (raw === "failed") return "failed";
  return "pending";
}

function mapRecords(raw: RawResendRecord[] | undefined): EmailDnsRecord[] {
  return (raw ?? []).map((r) => ({
    record: r.record,
    type: (r.type?.toUpperCase() ?? "TXT") as EmailDnsRecord["type"],
    name: r.name,
    value: r.value,
    status: r.status,
    ttl: r.ttl ?? null,
    priority: r.priority ?? null,
  }));
}

export type SendEmailPayload = {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
  headers?: Record<string, string>;
};

export type ReceivedEmailResult = {
  id: string;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string | null;
  text: string | null;
  headers: Record<string, string>;
  messageId: string | null;
  createdAt: string;
  attachments: { id: string; filename: string; contentType: string }[];
};

type RawReceivedEmail = {
  id: string;
  from: string;
  to: string[] | string;
  cc?: string[] | string | null;
  bcc?: string[] | string | null;
  subject: string;
  html?: string | null;
  text?: string | null;
  headers?: Record<string, string> | null;
  message_id?: string | null;
  created_at: string;
  attachments?: { id: string; filename: string; content_type: string }[];
};

function toArray(value: string[] | string | null | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim()) return [value];
  return [];
}

export class ResendEmailAdapter implements ApiAdapter {
  readonly providerSlug = "resend";

  async testConnection(credentials: ApiCredentials): Promise<ConnectionTestResult> {
    if (!credentials.secret) {
      return {
        success: false,
        message: "Clé API manquante.",
        authValid: false,
        errorCode: "missing_key",
        recommendedAction: "Renseigne une clé API Resend valide.",
      };
    }

    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/domains`, {
        method: "GET",
        headers: { Authorization: `Bearer ${credentials.secret}` },
      });
    } catch {
      return {
        success: false,
        message: "L'API Resend n'a pas pu être jointe.",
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
      const rawText = await response.text().catch(() => "");
      return {
        success: false,
        message: `L'API Resend a répondu avec une erreur (${response.status})${rawText ? ` : ${rawText.slice(0, 300)}` : "."}`,
        apiReachable: true,
        responseTimeMs,
        errorCode: String(response.status),
        recommendedAction: "Réessaie plus tard ou vérifie le statut du service Resend.",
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
      { key: "domain_verify", name: "Vérifier un domaine", description: "Créer et vérifier un domaine d'envoi.", direction: "out" as const },
      { key: "send_email", name: "Envoyer un e-mail", description: "Envoi transactionnel réel.", direction: "out" as const },
    ];
  }

  /**
   * Crée le domaine côté Resend et retourne les enregistrements DNS réels à
   * publier — jamais de liste SPF/DKIM/DMARC/MX supposée à l'avance, on
   * relaie exactement ce que Resend exige pour CE domaine.
   */
  async createDomain(
    apiKey: string,
    domain: string
  ): Promise<{ ok: true; result: ResendDomainResult } | { ok: false; errorCode: "unreachable" | "auth" | "api_error"; message: string }> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/domains`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ name: domain }),
      });
    } catch {
      return { ok: false, errorCode: "unreachable", message: "L'API Resend n'a pas pu être jointe." };
    }

    const rawText = await response.text().catch(() => "");
    let body: (RawResendDomain & { message?: string }) | null = null;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      body = null;
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, errorCode: "auth", message: "La connexion Resend doit être réactivée." };
    }
    if (!response.ok) {
      return {
        ok: false,
        errorCode: "api_error",
        message: body?.message ? `Erreur Resend : ${body.message}` : `Erreur Resend (${response.status})${rawText ? ` : ${rawText.slice(0, 300)}` : "."}`,
      };
    }
    if (!body) {
      return { ok: false, errorCode: "api_error", message: "Réponse Resend illisible." };
    }

    return {
      ok: true,
      result: {
        id: body.id,
        name: body.name,
        status: mapStatus(body.status),
        region: body.region ?? null,
        records: mapRecords(body.records),
      },
    };
  }

  /** Relance la vérification réelle côté Resend et retourne le statut à jour. */
  async getDomainStatus(
    apiKey: string,
    providerDomainId: string
  ): Promise<{ ok: true; result: ResendDomainResult } | { ok: false; errorCode: "unreachable" | "auth" | "api_error" | "not_found"; message: string }> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/domains/${providerDomainId}/verify`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } catch {
      return { ok: false, errorCode: "unreachable", message: "L'API Resend n'a pas pu être jointe." };
    }

    if (response.status === 404) {
      return { ok: false, errorCode: "not_found", message: "Ce domaine n'existe plus côté Resend." };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, errorCode: "auth", message: "La connexion Resend doit être réactivée." };
    }

    // La vérification déclenchée renvoie parfois un statut partiel — on
    // relit systématiquement l'état complet du domaine ensuite pour avoir
    // le détail par enregistrement (SPF/DKIM/MX), pas juste un booléen.
    let getResponse: Response;
    try {
      getResponse = await fetch(`${API_BASE}/domains/${providerDomainId}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } catch {
      return { ok: false, errorCode: "unreachable", message: "L'API Resend n'a pas pu être jointe." };
    }

    const rawText = await getResponse.text().catch(() => "");
    let body: RawResendDomain | null = null;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      body = null;
    }

    if (!getResponse.ok || !body) {
      return {
        ok: false,
        errorCode: "api_error",
        message: `Erreur Resend (${getResponse.status})${rawText ? ` : ${rawText.slice(0, 300)}` : "."}`,
      };
    }

    return {
      ok: true,
      result: {
        id: body.id,
        name: body.name,
        status: mapStatus(body.status),
        region: body.region ?? null,
        records: mapRecords(body.records),
      },
    };
  }

  /** Envoi réel — jamais de succès simulé : l'id retourné vient de Resend. */
  async sendEmail(
    apiKey: string,
    payload: SendEmailPayload
  ): Promise<{ ok: true; id: string } | { ok: false; errorCode: "unreachable" | "auth" | "api_error"; message: string }> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/emails`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          from: payload.from,
          to: payload.to,
          cc: payload.cc,
          bcc: payload.bcc,
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
          reply_to: payload.replyTo,
          headers: payload.headers,
        }),
      });
    } catch {
      return { ok: false, errorCode: "unreachable", message: "L'API Resend n'a pas pu être jointe." };
    }

    const rawText = await response.text().catch(() => "");
    let body: { id?: string; message?: string } | null = null;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      body = null;
    }

    if (response.status === 401 || response.status === 403) {
      return { ok: false, errorCode: "auth", message: "La connexion Resend doit être réactivée." };
    }
    if (!response.ok || !body?.id) {
      return {
        ok: false,
        errorCode: "api_error",
        message: body?.message ? `Erreur Resend : ${body.message}` : `Erreur Resend (${response.status})${rawText ? ` : ${rawText.slice(0, 300)}` : "."}`,
      };
    }

    return { ok: true, id: body.id };
  }

  /**
   * Récupère le contenu complet d'un e-mail reçu — le webhook `email.received`
   * ne fournit que des métadonnées (id, from, to, subject, pièces jointes),
   * jamais le corps ni les en-têtes nécessaires au rattachement de thread.
   */
  async getReceivedEmail(
    apiKey: string,
    emailId: string
  ): Promise<{ ok: true; result: ReceivedEmailResult } | { ok: false; errorCode: "unreachable" | "auth" | "api_error" | "not_found"; message: string }> {
    let response: Response;
    try {
      response = await fetch(`${API_BASE}/emails/receiving/${emailId}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    } catch {
      return { ok: false, errorCode: "unreachable", message: "L'API Resend n'a pas pu être jointe." };
    }

    if (response.status === 404) return { ok: false, errorCode: "not_found", message: "Cet e-mail n'existe plus côté Resend." };
    if (response.status === 401 || response.status === 403) {
      return { ok: false, errorCode: "auth", message: "La connexion Resend doit être réactivée." };
    }

    const rawText = await response.text().catch(() => "");
    let body: RawReceivedEmail | null = null;
    try {
      body = rawText ? JSON.parse(rawText) : null;
    } catch {
      body = null;
    }

    if (!response.ok || !body) {
      return {
        ok: false,
        errorCode: "api_error",
        message: `Erreur Resend (${response.status})${rawText ? ` : ${rawText.slice(0, 300)}` : "."}`,
      };
    }

    const headers = body.headers ?? {};

    return {
      ok: true,
      result: {
        id: body.id,
        from: body.from,
        to: toArray(body.to),
        cc: toArray(body.cc),
        bcc: toArray(body.bcc),
        subject: body.subject,
        html: body.html ?? null,
        text: body.text ?? null,
        headers,
        messageId: body.message_id ?? headers["Message-Id"] ?? headers["message-id"] ?? null,
        createdAt: body.created_at,
        attachments: (body.attachments ?? []).map((a) => ({ id: a.id, filename: a.filename, contentType: a.content_type })),
      },
    };
  }
}
