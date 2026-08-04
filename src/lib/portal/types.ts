export type PortalStatus = "not_activated" | "draft" | "active" | "suspended" | "archived";
export type PortalTone = "professional" | "warm" | "light" | "custom";
export type ClientVisibility = "internal" | "client";
export type PublicationStatus = "draft" | "published";
export type PortalMemberRole = "admin" | "decision_maker" | "approver" | "contributor" | "observer";
export type PortalMemberStatus = "invited" | "active" | "suspended" | "removed" | "expired";
export type TimelineEventType =
  | "launch"
  | "workshop"
  | "delivery"
  | "validation"
  | "milestone"
  | "meeting"
  | "go_live"
  | "delay"
  | "decision"
  | "next_step"
  | "update";
export type TimelineEventStatus = "upcoming" | "in_progress" | "done" | "delayed";
export type ApprovalEntityType = "document" | "milestone" | "task" | "deliverable" | "decision" | "other";
export type ApprovalStatus = "draft" | "sent" | "viewed" | "approved" | "changes_requested" | "refused" | "expired" | "cancelled";
export type ApprovalDecision = "approved" | "changes_requested";

export const PORTAL_STATUS_LABELS: Record<PortalStatus, string> = {
  not_activated: "Non activé",
  draft: "Brouillon",
  active: "Actif",
  suspended: "Suspendu",
  archived: "Archivé",
};

export const PORTAL_TONE_LABELS: Record<PortalTone, string> = {
  professional: "Professionnel",
  warm: "Chaleureux",
  light: "Léger",
  custom: "Personnalisé",
};

export const PORTAL_MEMBER_ROLE_LABELS: Record<PortalMemberRole, string> = {
  admin: "Administrateur client",
  decision_maker: "Décideur",
  approver: "Valideur",
  contributor: "Contributeur",
  observer: "Observateur",
};

export const PORTAL_MEMBER_STATUS_LABELS: Record<PortalMemberStatus, string> = {
  invited: "Invité",
  active: "Actif",
  suspended: "Suspendu",
  removed: "Retiré",
  expired: "Expiré",
};

export const TIMELINE_EVENT_TYPE_LABELS: Record<TimelineEventType, string> = {
  launch: "Lancement",
  workshop: "Atelier",
  delivery: "Livraison",
  validation: "Validation",
  milestone: "Jalon",
  meeting: "Réunion",
  go_live: "Mise en ligne",
  delay: "Retard annoncé",
  decision: "Décision importante",
  next_step: "Prochaine étape",
  update: "Mise à jour",
};

export const TIMELINE_EVENT_STATUS_LABELS: Record<TimelineEventStatus, string> = {
  upcoming: "À venir",
  in_progress: "En cours",
  done: "Terminé",
  delayed: "En retard",
};

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  draft: "Brouillon",
  sent: "Envoyée",
  viewed: "Consultée",
  approved: "Approuvée",
  changes_requested: "Modifications demandées",
  refused: "Refusée",
  expired: "Expirée",
  cancelled: "Annulée",
};

// Statuts internes des tâches/jalons -> libellé client, jamais le statut
// technique brut (cf. section 14 du prompt : pas de "QA failed" côté client).
export const CLIENT_TASK_STATUS_LABELS: Record<string, string> = {
  todo: "À venir",
  in_progress: "En cours",
  in_review: "En vérification",
  blocked: "En attente",
  done: "Terminé",
  cancelled: "Annulé",
};

export const CLIENT_MILESTONE_STATUS_LABELS: Record<string, string> = {
  planned: "À venir",
  in_progress: "En cours",
  ready_for_review: "À valider",
  reached: "Atteint",
  late: "En retard",
  abandoned: "Reporté",
};

export type PortalConfig = {
  id: string;
  workspace_id: string;
  project_id: string;
  status: PortalStatus;
  title: string | null;
  welcome_message: string | null;
  tone: PortalTone;
  accent_color: string | null;
  cover_image_url: string | null;
  last_published_at: string | null;
  published_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export type PortalUser = {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  status: "active" | "suspended";
};

export type PortalMember = {
  id: string;
  workspace_id: string;
  project_id: string;
  portal_user_id: string | null;
  invited_email: string;
  role: PortalMemberRole;
  status: PortalMemberStatus;
  invited_at: string;
  accepted_at: string | null;
  last_accessed_at: string | null;
  invite_expires_at: string | null;
  portal_user: PortalUser | null;
};

export type TimelineEvent = {
  id: string;
  project_id: string;
  event_type: TimelineEventType;
  internal_title: string;
  client_title: string | null;
  client_description: string | null;
  event_date: string;
  status: TimelineEventStatus;
  icon: string | null;
  tone: string | null;
  publication_status: PublicationStatus;
  position: number;
  created_at: string;
};

export type Approval = {
  id: string;
  project_id: string;
  entity_type: ApprovalEntityType;
  entity_id: string | null;
  title: string;
  description: string | null;
  due_date: string | null;
  status: ApprovalStatus;
  version_reference: string | null;
  created_at: string;
};

export type ApprovalResponse = {
  id: string;
  approval_id: string;
  portal_user_id: string;
  decision: ApprovalDecision;
  comment: string | null;
  created_at: string;
  portal_user: PortalUser | null;
};
