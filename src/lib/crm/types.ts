export type Profile = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  email: string | null;
};

export type Pipeline = {
  id: string;
  name: string;
  position: number;
};

export type PipelineStage = {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
};

export type DealStatus = "open" | "won" | "lost";
export type Priority = "low" | "normal" | "high" | "urgent";

export type Deal = {
  id: string;
  name: string;
  prospect_id: string;
  owner_id: string;
  stage_id: string;
  position: number;
  amount: number | null;
  currency: string;
  probability: number | null;
  priority: Priority;
  source: string | null;
  estimated_close_date: string | null;
  status: DealStatus;
  note: string | null;
  created_at: string;
};

export type ProspectStatus = "active" | "inactive" | "lost";

export type Prospect = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  owner_id: string;
  status: ProspectStatus;
  source: string | null;
  location: string | null;
  last_contacted_at: string | null;
  next_follow_up_at: string | null;
  note: string | null;
  created_at: string;
};

export type EntityType = "deal" | "prospect";

export type Activity = {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: string;
  actor: { id: string; full_name: string | null; email: string | null } | null;
};

export type Note = {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  content: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
  author: { id: string; full_name: string | null; email: string | null } | null;
};

export type Comment = {
  id: string;
  entity_type: EntityType;
  entity_id: string;
  content: string;
  mentioned_user_ids: string[];
  created_at: string;
  updated_at: string;
  author: { id: string; full_name: string | null; email: string | null } | null;
};

export type TaskStatus = "todo" | "in_progress" | "done" | "cancelled";
export type TaskType =
  | "call"
  | "email"
  | "meeting"
  | "follow_up"
  | "preparation"
  | "internal"
  | "other";
export type ReminderOption = "none" | "at_time" | "15min" | "1hour" | "1day";

export type Task = {
  id: string;
  title: string;
  description: string | null;
  type: TaskType;
  status: TaskStatus;
  priority: Priority;
  due_date: string | null;
  due_time: string | null;
  reminder: ReminderOption;
  deal_id: string | null;
  prospect_id: string | null;
  created_at: string;
  completed_at: string | null;
  assignee: { id: string; full_name: string | null; email: string | null } | null;
  deal: { id: string; name: string } | null;
  prospect: { id: string; first_name: string; last_name: string } | null;
};

// ---------- Historique de communication (e-mails, Fireflies) ----------

export type SyncStatus =
  | "synced"
  | "syncing"
  | "error"
  | "deleted_in_source"
  | "needs_review";
export type DealAssociationStatus = "auto" | "manual" | "unconfirmed" | null;

export type EmailAttachment = {
  name: string;
  size: number;
  type: string;
};

export type CommunicationEmail = {
  id: string;
  workspace_id?: string;
  source: "email";
  external_id: string | null;
  sync_status: SyncStatus;
  direction: "inbound" | "outbound";
  from_name: string | null;
  from_address: string;
  to_addresses: string[];
  cc_addresses: string[];
  subject: string;
  preview: string | null;
  body: string | null;
  has_attachments: boolean;
  attachments: EmailAttachment[];
  thread_id: string | null;
  message_id?: string | null;
  sent_at: string;
  // Nullable : un e-mail entrant réel dont l'expéditeur ne correspond à
  // aucun prospect existant est quand même conservé (jamais de prospect
  // fabriqué juste parce qu'une adresse apparaît) — voir migration 0046.
  prospect_id: string | null;
  deal_id: string | null;
  deal_association_status: DealAssociationStatus;
};

export type MeetingActionItem = {
  title: string;
  assignee: string | null;
  dueDate: string | null;
};

export type MeetingParticipant = {
  name: string;
  email: string | null;
};

export type CommunicationMeeting = {
  id: string;
  source: "fireflies";
  external_id: string | null;
  sync_status: SyncStatus;
  title: string;
  meeting_date: string;
  duration_minutes: number | null;
  organizer_name: string | null;
  participants: MeetingParticipant[];
  summary: string | null;
  key_points: string[];
  decisions: string[];
  action_items: MeetingActionItem[];
  transcript_url: string | null;
  recording_url: string | null;
  prospect_id: string;
  deal_id: string | null;
  deal_association_status: DealAssociationStatus;
};

export type TimelineItem =
  | { kind: "email"; date: string; data: CommunicationEmail }
  | { kind: "meeting"; date: string; data: CommunicationMeeting }
  | { kind: "activity"; date: string; data: Activity };

// ---------- Pipeline Vente ----------

export type LossReason =
  | "budget_insufficient"
  | "priority_postponed"
  | "no_response"
  | "competition"
  | "offer_not_suited"
  | "timeline_too_long"
  | "internal_decision"
  | "duplicate"
  | "other";

export const LOSS_REASON_LABELS: Record<LossReason, string> = {
  budget_insufficient: "Budget insuffisant",
  priority_postponed: "Priorité reportée",
  no_response: "Absence de réponse",
  competition: "Concurrence",
  offer_not_suited: "Offre non adaptée",
  timeline_too_long: "Délai trop long",
  internal_decision: "Décision interne",
  duplicate: "Doublon",
  other: "Autre",
};

// Liste configurable des sources : évite la saisie totalement libre par défaut
// pour garder des statistiques cohérentes. "Autre" autorise une saisie custom.
export const SOURCE_OPTIONS = [
  { value: "linkedin", label: "LinkedIn" },
  { value: "recommandation", label: "Recommandation" },
  { value: "prospection_telephonique", label: "Prospection téléphonique" },
  { value: "email_sortant", label: "E-mail sortant" },
  { value: "formulaire_site", label: "Formulaire du site" },
  { value: "publicite", label: "Publicité" },
  { value: "evenement", label: "Événement" },
  { value: "reseau_personnel", label: "Réseau personnel" },
  { value: "partenaire", label: "Partenaire" },
  { value: "client_existant", label: "Client existant" },
  { value: "autre", label: "Autre" },
] as const;

export type SourceOptionValue = (typeof SOURCE_OPTIONS)[number]["value"];

// ---------- Phase CRM/Vente (0036) ----------

export type CurrentPhase = "crm" | "sales" | "closed";

// Une Affaire CRM transférée vers Vente n'est jamais "gagnée" côté CRM —
// "transferred" est distinct de "won" (cf. migration 0042).
export type CrmDealStatus = "open" | "won" | "lost" | "transferred";

export type DealPhaseFields = {
  current_phase: CurrentPhase;
  crm_pipeline_id: string | null;
  crm_stage_id: string | null;
  crm_status: CrmDealStatus;
  crm_closed_at: string | null;
  crm_closed_by_user_id: string | null;
  crm_loss_reason: LossReason | null;
  crm_loss_comment: string | null;
  crm_competitor: string | null;
  crm_reopen_at: string | null;
  crm_last_stage_id: string | null;
  sales_pipeline_id: string | null;
  sales_stage_id: string | null;
  sales_status: DealStatus;
  sales_closed_at: string | null;
  sales_closed_by_user_id: string | null;
  sales_closure_comment: string | null;
  sales_last_stage_id: string | null;
};

export type DealStageTransition = {
  id: string;
  deal_id: string;
  from_stage_id: string | null;
  to_stage_id: string;
  from_pipeline_id: string | null;
  to_pipeline_id: string;
  actor_id: string | null;
  included_in_stats: boolean;
  exclusion_reason: string | null;
  occurred_at: string;
  created_at: string;
  actor: { id: string; full_name: string | null; email: string | null } | null;
  from_stage: { id: string; name: string } | null;
  to_stage: { id: string; name: string } | null;
};
