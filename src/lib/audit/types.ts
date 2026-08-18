export type AuditActorType = "user" | "client" | "system" | "automation" | "integration";

export type AuditSource = "web" | "mobile" | "api" | "automation" | "fireflies" | "qonto" | "google" | "system" | "import";

export type AuditChange = {
  field: string;
  oldValue: unknown;
  newValue: unknown;
};

export type AuditActor =
  | { type: "user"; userId: string; label?: string }
  | { type: "client"; portalUserId: string; label?: string }
  | { type: "system"; label?: string }
  | { type: "automation"; label?: string; automationId?: string }
  | { type: "integration"; label: string };

export type AuditLogParams = {
  workspaceId: string;
  actor: AuditActor;
  /** Convention `module.entity.action` (ex. "crm.deal.stage_changed") — jamais une phrase française, cf. §55/57. */
  action: string;
  module: string;
  entityType?: string;
  entityId?: string;
  /** Conservé même si l'objet est ensuite supprimé/renommé (§33). */
  entityLabel?: string;
  changes?: AuditChange[];
  metadata?: Record<string, unknown>;
  source: AuditSource;
  requestId?: string;
  parentEventId?: string;
};

export type AuditLogEntry = {
  id: string;
  workspace_id: string;
  actor_type: AuditActorType;
  actor_user_id: string | null;
  actor_portal_user_id: string | null;
  actor_label: string | null;
  action: string;
  module: string;
  entity_type: string | null;
  entity_id: string | null;
  entity_label: string | null;
  changes: AuditChange[];
  metadata: Record<string, unknown>;
  source: AuditSource;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  parent_event_id: string | null;
  created_at: string;
  // Champs de confort joints par les requêtes (pas des colonnes réelles).
  actor_name?: string | null;
};
