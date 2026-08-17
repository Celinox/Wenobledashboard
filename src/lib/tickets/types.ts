export type TicketType = "demande" | "modification" | "bug" | "question" | "incident" | "autre";
export type TicketVisibilityScope = "personal" | "organization";
export type TicketPriorityClient = "normale" | "importante" | "urgente";
export type TicketPriorityInternal = "faible" | "normale" | "haute" | "urgente";
export type TicketInternalStatus = "nouveau" | "a_qualifier" | "planifie" | "en_cours" | "bloque" | "en_attente_client" | "a_verifier" | "termine" | "ferme";
export type TicketClientStatus = "recu" | "en_cours" | "en_attente_de_votre_retour" | "resolu";

export const TICKET_TYPE_LABELS: Record<TicketType, string> = {
  demande: "Demande",
  modification: "Modification",
  bug: "Bug",
  question: "Question",
  incident: "Incident",
  autre: "Autre",
};

export const TICKET_PRIORITY_CLIENT_LABELS: Record<TicketPriorityClient, string> = {
  normale: "Normale",
  importante: "Importante",
  urgente: "Urgente",
};

export const TICKET_PRIORITY_INTERNAL_LABELS: Record<TicketPriorityInternal, string> = {
  faible: "Faible",
  normale: "Normale",
  haute: "Haute",
  urgente: "Urgente",
};

/** Couleur de priorité partagée Kanban/Liste — une seule définition, jamais réinventée par vue (incohérence corrigée, cf. audit). */
export const TICKET_PRIORITY_INTERNAL_DOT_CLASS: Record<TicketPriorityInternal, string> = {
  urgente: "bg-destructive",
  haute: "bg-accent-orange",
  normale: "bg-muted-foreground",
  faible: "bg-border",
};

export const TICKET_INTERNAL_STATUS_LABELS: Record<TicketInternalStatus, string> = {
  nouveau: "Nouveau",
  a_qualifier: "À qualifier",
  planifie: "Planifié",
  en_cours: "En cours",
  bloque: "Bloqué",
  en_attente_client: "En attente client",
  a_verifier: "À vérifier",
  termine: "Terminé",
  ferme: "Fermé",
};

export const TICKET_INTERNAL_STATUS_ORDER: TicketInternalStatus[] = [
  "nouveau",
  "a_qualifier",
  "planifie",
  "en_cours",
  "bloque",
  "en_attente_client",
  "a_verifier",
  "termine",
  "ferme",
];

export const TICKET_CLIENT_STATUS_LABELS: Record<TicketClientStatus, string> = {
  recu: "Reçu",
  en_cours: "En cours",
  en_attente_de_votre_retour: "En attente de votre retour",
  resolu: "Résolu",
};

export const TICKET_CLIENT_STATUS_ORDER: TicketClientStatus[] = ["recu", "en_cours", "en_attente_de_votre_retour", "resolu"];

/** Doit rester l'exact miroir TypeScript de la fonction SQL support_ticket_client_status() (migration 0052) — une seule table de vérité, ici recopiée côté app pour éviter un aller-retour réseau à chaque affichage. */
export function ticketClientStatus(internalStatus: TicketInternalStatus): TicketClientStatus {
  switch (internalStatus) {
    case "nouveau":
    case "a_qualifier":
    case "planifie":
      return "recu";
    case "en_cours":
    case "bloque":
    case "a_verifier":
      return "en_cours";
    case "en_attente_client":
      return "en_attente_de_votre_retour";
    case "termine":
    case "ferme":
      return "resolu";
  }
}

export type SupportTicket = {
  id: string;
  workspace_id: string;
  number: number;
  client_project_id: string | null;
  company_prospect_id: string | null;
  requester_portal_user_id: string | null;
  subject: string;
  description: string;
  type: TicketType;
  visibility_scope: TicketVisibilityScope;
  priority_client: TicketPriorityClient | null;
  priority_internal: TicketPriorityInternal;
  internal_status: TicketInternalStatus;
  assignee_user_id: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  reopened_at: string | null;
  client_last_read_at: string | null;
  wenoble_last_read_at: string | null;
  created_at: string;
  updated_at: string;
  // Champs de confort joints par les requêtes (pas des colonnes réelles)
  assignee_name?: string | null;
  requester_name?: string | null;
  project_name?: string | null;
  company_name?: string | null;
};

export type MessageAuthorType = "portal_user" | "user";
export type MessageType = "client_reply" | "internal_note";

export type SupportTicketAttachment = {
  id: string;
  ticket_id: string;
  message_id: string | null;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_type: MessageAuthorType;
  created_at: string;
};

export type SupportTicketMessage = {
  id: string;
  ticket_id: string;
  author_type: MessageAuthorType;
  author_portal_user_id: string | null;
  author_user_id: string | null;
  author_name: string;
  message_type: MessageType;
  body: string;
  created_at: string;
  attachments: SupportTicketAttachment[];
};

export type SupportTicketStatusHistoryEntry = {
  id: string;
  ticket_id: string;
  field: "status" | "priority" | "assignee";
  old_value: string | null;
  new_value: string | null;
  changed_by_user_id: string | null;
  changed_by_name?: string | null;
  created_at: string;
};

/**
 * Détermine ce qu'une requête doit renvoyer — jamais un filtrage fait après
 * coup côté composant React. `workspaceId` est obligatoire côté interne :
 * sans lui, `getTicketById` ne peut pas vérifier qu'un membre du workspace A
 * n'accède pas à un ticket du workspace B (faille corrigée — cf. audit).
 */
export type TicketViewer = { kind: "portal"; portalUserId: string } | { kind: "internal"; userId: string; workspaceId: string };
