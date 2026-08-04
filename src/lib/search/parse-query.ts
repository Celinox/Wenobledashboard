import type { ParsedQuery, SearchEntityType } from "./types";

const TYPE_ALIASES: Record<string, SearchEntityType> = {
  affaire: "deal",
  deal: "deal",
  prospect: "prospect",
  "projet-client": "client_project",
  "projet-clients": "client_project",
  tache: "client_task",
  "tâche": "client_task",
  jalon: "client_milestone",
  document: "client_document",
  "projet-interne": "internal_project",
  "projet-internes": "internal_project",
  reunion: "meeting",
  "réunion": "meeting",
  abonnement: "subscription",
  paiement: "payment",
  utilisateur: "user",
};

/**
 * Extrait la syntaxe facultative `type:… client:… responsable:… statut:…`
 * du texte libre. Volontairement minimal : ne couvre pas encore les
 * opérateurs de date/montant (`avant:`, `montant:>`) — voir disclaimer de
 * livraison. Cette syntaxe reste toujours facultative pour l'utilisateur.
 */
export function parseSearchQuery(raw: string): ParsedQuery {
  const tokens = raw.trim().split(/\s+/).filter(Boolean);
  const freeTextParts: string[] = [];
  const filters: ParsedQuery["filters"] = {};

  for (const token of tokens) {
    const match = token.match(/^(type|client|responsable|statut|dri):(.+)$/i);
    if (!match) {
      freeTextParts.push(token);
      continue;
    }
    const [, key, valueRaw] = match;
    const value = valueRaw.replace(/^["']|["']$/g, "");
    switch (key.toLowerCase()) {
      case "type": {
        const entity = TYPE_ALIASES[value.toLowerCase()];
        if (entity) filters.types = [...(filters.types ?? []), entity];
        break;
      }
      case "client":
        filters.client = value;
        break;
      case "responsable":
      case "dri":
        filters.responsible = value;
        break;
      case "statut":
        filters.status = value;
        break;
    }
  }

  return { freeText: freeTextParts.join(" ").trim(), filters };
}
