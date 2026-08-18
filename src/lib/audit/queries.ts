import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuditLogEntry } from "./types";

const LOG_COLUMNS =
  "id, workspace_id, actor_type, actor_user_id, actor_portal_user_id, actor_label, action, module, entity_type, entity_id, entity_label, changes, metadata, source, ip_address, user_agent, request_id, parent_event_id, created_at, " +
  "actor:profiles!audit_logs_actor_user_id_fkey(id, full_name, email, avatar_url), " +
  "actor_portal:portal_users!audit_logs_actor_portal_user_id_fkey(id, first_name, last_name)";

export type AuditLogFilters = {
  search?: string;
  module?: string;
  action?: string;
  actorUserId?: string;
  /** "human" (actor_type=user/client) | "automation" | "integration" | "system" — regroupement §30. */
  sourceCategory?: "human" | "automation" | "integration" | "system";
  entityType?: string;
  entityId?: string;
  dateFrom?: string;
  dateTo?: string;
};

function unwrap<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

function resolveActorName(row: Record<string, unknown>): string {
  const actor = unwrap(row.actor as { full_name?: string; email?: string } | { full_name?: string; email?: string }[] | null);
  if (actor) return actor.full_name || actor.email || "Utilisateur";
  const portal = unwrap(row.actor_portal as { first_name?: string; last_name?: string } | { first_name?: string; last_name?: string }[] | null);
  if (portal) return `${portal.first_name ?? ""} ${portal.last_name ?? ""}`.trim() || "Contact client";
  return (row.actor_label as string | null) ?? "Système";
}

/**
 * Lecture paginée du journal d'activité — jamais tout charger en mémoire
 * (§49). Le filtrage par workspace_id est systématique (la RLS de la table
 * est permissive comme le reste du projet, cf. migration 0055) ; le
 * respect des permissions applicatives (audit.view/view_sensitive) est
 * vérifié par l'appelant (page serveur), pas ici.
 */
export async function getAuditLogs(
  supabase: SupabaseClient,
  workspaceId: string,
  filters: AuditLogFilters,
  page: number,
  pageSize: number
): Promise<{ logs: AuditLogEntry[]; total: number }> {
  let query = supabase.from("audit_logs").select(LOG_COLUMNS, { count: "exact" }).eq("workspace_id", workspaceId).order("created_at", { ascending: false });

  if (filters.search) {
    const term = filters.search.trim();
    if (term) query = query.or(`entity_label.ilike.%${term}%,action.ilike.%${term}%`);
  }
  if (filters.module) query = query.eq("module", filters.module);
  if (filters.action) query = query.eq("action", filters.action);
  if (filters.actorUserId) query = query.eq("actor_user_id", filters.actorUserId);
  if (filters.entityType) query = query.eq("entity_type", filters.entityType);
  if (filters.entityId) query = query.eq("entity_id", filters.entityId);
  if (filters.dateFrom) query = query.gte("created_at", filters.dateFrom);
  if (filters.dateTo) query = query.lte("created_at", filters.dateTo);
  if (filters.sourceCategory === "human") query = query.in("actor_type", ["user", "client"]);
  else if (filters.sourceCategory === "automation") query = query.eq("actor_type", "automation");
  else if (filters.sourceCategory === "integration") query = query.eq("actor_type", "integration");
  else if (filters.sourceCategory === "system") query = query.eq("actor_type", "system");

  const from = (page - 1) * pageSize;
  const { data, error, count } = await query.range(from, from + pageSize - 1);
  if (error) throw error;

  const logs = ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as AuditLogEntry),
    actor_name: resolveActorName(row),
  }));

  return { logs, total: count ?? 0 };
}

export async function getAuditLogById(supabase: SupabaseClient, workspaceId: string, id: string): Promise<AuditLogEntry | null> {
  const { data, error } = await supabase.from("audit_logs").select(LOG_COLUMNS).eq("id", id).eq("workspace_id", workspaceId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...(data as unknown as AuditLogEntry), actor_name: resolveActorName(data as unknown as Record<string, unknown>) };
}

/** Liste des membres ayant au moins un événement — pour le filtre "Utilisateur" (§29), pas tous les membres du workspace. */
export async function getAuditActiveActors(supabase: SupabaseClient, workspaceId: string): Promise<{ id: string; name: string }[]> {
  const { data } = await supabase
    .from("audit_logs")
    .select("actor_user_id, actor:profiles!audit_logs_actor_user_id_fkey(id, full_name, email)")
    .eq("workspace_id", workspaceId)
    .not("actor_user_id", "is", null);

  const seen = new Map<string, string>();
  for (const row of (data ?? []) as unknown as Record<string, unknown>[]) {
    const id = row.actor_user_id as string | null;
    if (!id || seen.has(id)) continue;
    const actor = unwrap(row.actor as { full_name?: string; email?: string } | { full_name?: string; email?: string }[] | null);
    seen.set(id, actor?.full_name || actor?.email || "Membre");
  }
  return Array.from(seen, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Liste des modules ayant au moins un événement — pour le filtre "Module" (§29). */
export async function getAuditModules(supabase: SupabaseClient, workspaceId: string): Promise<string[]> {
  const { data } = await supabase.from("audit_logs").select("module").eq("workspace_id", workspaceId);
  return Array.from(new Set(((data ?? []) as { module: string }[]).map((r) => r.module))).sort();
}
