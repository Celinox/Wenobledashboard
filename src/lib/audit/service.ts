// Service central d'Audit Log — point d'entrée UNIQUE pour écrire dans
// audit_logs. Aucun module ne doit faire `supabase.from("audit_logs").insert(...)`
// directement : le format (redaction, actor_label de secours, IP/UA) doit
// rester identique partout, cf. §53 du brief.
//
// Ordre volontaire : la mutation métier doit avoir réussi (aucune `error`)
// AVANT d'appeler ce service — jamais l'inverse (§40, "ne pas indiquer un
// succès si l'opération a échoué"). Ce service ne fait donc jamais rollback
// de la mutation appelante : une écriture d'audit qui échoue (rare — réseau/
// DB down, auquel cas la mutation elle-même aurait déjà échoué) est
// journalisée en `console.error` et n'interrompt jamais l'utilisateur.
// Vraie atomicité DB non garantie sans clé service_role/RPC dédiée — limite
// documentée dans le rapport final, pas cachée.
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditActor, AuditChange, AuditLogParams } from "./types";

// Jamais en base, quel que soit le module appelant (§44) — comparaison sur
// le nom de champ, insensible à la casse et aux variantes usuelles.
const SENSITIVE_FIELD_PATTERN = /(password|token|secret|api[_-]?key|cookie|access[_-]?token|refresh[_-]?token)/i;

function redactChanges(changes: AuditChange[]): AuditChange[] {
  return changes.map((c) =>
    SENSITIVE_FIELD_PATTERN.test(c.field)
      ? { field: c.field, oldValue: c.oldValue == null ? null : "[redacted]", newValue: c.newValue == null ? null : "[redacted]" }
      : c
  );
}

function actorColumns(actor: AuditActor) {
  switch (actor.type) {
    case "user":
      return { actor_type: "user" as const, actor_user_id: actor.userId, actor_portal_user_id: null, actor_label: actor.label ?? null };
    case "client":
      return { actor_type: "client" as const, actor_user_id: null, actor_portal_user_id: actor.portalUserId, actor_label: actor.label ?? null };
    case "system":
      return { actor_type: "system" as const, actor_user_id: null, actor_portal_user_id: null, actor_label: actor.label ?? "Système Wenoble" };
    case "automation":
      return { actor_type: "automation" as const, actor_user_id: null, actor_portal_user_id: null, actor_label: actor.label ?? "Automatisation Wenoble" };
    case "integration":
      return { actor_type: "integration" as const, actor_user_id: null, actor_portal_user_id: null, actor_label: actor.label };
  }
}

async function captureRequestContext(): Promise<{ ipAddress: string | null; userAgent: string | null }> {
  // Best-effort (§46) : jamais bloquant si headers() n'est pas disponible
  // dans le contexte d'appel (ex. job en arrière-plan hors requête HTTP).
  try {
    const h = await headers();
    const forwardedFor = h.get("x-forwarded-for");
    return {
      ipAddress: forwardedFor ? forwardedFor.split(",")[0]!.trim() : null,
      userAgent: h.get("user-agent"),
    };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

/** Écrit un événement d'audit. Ne lève jamais — un échec d'écriture d'audit ne doit jamais casser une mutation métier déjà réussie. */
export async function logAudit(supabase: SupabaseClient, params: AuditLogParams): Promise<void> {
  const { ipAddress, userAgent } = await captureRequestContext();

  const { error } = await supabase.from("audit_logs").insert({
    workspace_id: params.workspaceId,
    ...actorColumns(params.actor),
    action: params.action,
    module: params.module,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    entity_label: params.entityLabel ?? null,
    changes: redactChanges(params.changes ?? []),
    metadata: params.metadata ?? {},
    source: params.source,
    ip_address: ipAddress,
    user_agent: userAgent,
    request_id: params.requestId ?? null,
    parent_event_id: params.parentEventId ?? null,
  });

  if (error) {
    console.error(`[audit] échec d'écriture pour l'action "${params.action}" (workspace ${params.workspaceId}) :`, error.message);
  }
}

/** Diffe deux objets champ par champ, ne garde que ce qui a réellement changé — jamais un log vide ou redondant. */
function diffFields<T extends Record<string, unknown>>(before: T, after: Partial<T>, fields: (keyof T & string)[]): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const field of fields) {
    if (!(field in after)) continue;
    const oldValue = before[field];
    const newValue = after[field];
    if (oldValue !== newValue) changes.push({ field, oldValue: oldValue ?? null, newValue: newValue ?? null });
  }
  return changes;
}

type BaseAuditParams = {
  workspaceId: string;
  actor: AuditActor;
  module: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  source: AuditLogParams["source"];
  metadata?: Record<string, unknown>;
  requestId?: string;
};

/** Création d'une entité — action conventionnelle `module.entity.created`. */
export async function auditCreate(supabase: SupabaseClient, params: BaseAuditParams & { action?: string }): Promise<void> {
  await logAudit(supabase, {
    workspaceId: params.workspaceId,
    actor: params.actor,
    action: params.action ?? `${params.module}.${params.entityType}.created`,
    module: params.module,
    entityType: params.entityType,
    entityId: params.entityId,
    entityLabel: params.entityLabel,
    metadata: params.metadata,
    source: params.source,
    requestId: params.requestId,
  });
}

/**
 * Modification d'une entité — un seul événement pour plusieurs champs
 * modifiés dans la même sauvegarde (§10), jamais une ligne par champ.
 * Ne crée AUCUN événement si rien n'a réellement changé (avant === après).
 */
export async function auditUpdate<T extends Record<string, unknown>>(
  supabase: SupabaseClient,
  params: BaseAuditParams & { action?: string; before: T; after: Partial<T>; fields: (keyof T & string)[] }
): Promise<void> {
  const changes = diffFields(params.before, params.after, params.fields);
  if (changes.length === 0) return;

  await logAudit(supabase, {
    workspaceId: params.workspaceId,
    actor: params.actor,
    action: params.action ?? `${params.module}.${params.entityType}.updated`,
    module: params.module,
    entityType: params.entityType,
    entityId: params.entityId,
    entityLabel: params.entityLabel,
    changes,
    metadata: params.metadata,
    source: params.source,
    requestId: params.requestId,
  });
}

/**
 * Suppression — conserve assez d'information pour comprendre ce qui a été
 * supprimé (§27) sans dupliquer toutes les données personnelles. Pour un
 * objet archivable (soft-delete), utiliser plutôt `module.entity.archived`
 * via `auditUpdate`/`logAudit` directement (§28) — `auditDelete` est pour
 * une vraie suppression physique.
 */
export async function auditDelete(supabase: SupabaseClient, params: BaseAuditParams & { action?: string; snapshot?: Record<string, unknown> }): Promise<void> {
  await logAudit(supabase, {
    workspaceId: params.workspaceId,
    actor: params.actor,
    action: params.action ?? `${params.module}.${params.entityType}.deleted`,
    module: params.module,
    entityType: params.entityType,
    entityId: params.entityId,
    entityLabel: params.entityLabel,
    metadata: params.snapshot ? { ...params.metadata, snapshot: params.snapshot } : params.metadata,
    source: params.source,
    requestId: params.requestId,
  });
}

/** Association/dissociation entre deux entités (ex. réunion Fireflies liée à un prospect). */
export async function auditLink(
  supabase: SupabaseClient,
  params: BaseAuditParams & { linkedEntityType: string; linkedEntityId: string; linkedEntityLabel: string; unlink?: boolean }
): Promise<void> {
  await logAudit(supabase, {
    workspaceId: params.workspaceId,
    actor: params.actor,
    action: `${params.module}.${params.entityType}.${params.unlink ? "unlinked" : "linked"}`,
    module: params.module,
    entityType: params.entityType,
    entityId: params.entityId,
    entityLabel: params.entityLabel,
    metadata: { ...params.metadata, linkedEntityType: params.linkedEntityType, linkedEntityId: params.linkedEntityId, linkedEntityLabel: params.linkedEntityLabel },
    source: params.source,
    requestId: params.requestId,
  });
}
