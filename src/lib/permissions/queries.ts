import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import type {
  MemberProfile,
  Permission,
  PermissionAuditLog,
  WorkspaceMemberFull,
  WorkspaceRole,
  WorkspaceRolePermission,
} from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export async function getAllPermissions(supabase: SupabaseClient): Promise<Permission[]> {
  const { data, error } = await supabase.from("permissions").select("*").order("module").order("action");
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as Permission[];
}

export async function getWorkspaceRoles(supabase: SupabaseClient, workspaceId: string): Promise<WorkspaceRole[]> {
  const { data, error } = await supabase
    .from("workspace_roles")
    .select("*, member_count:workspace_members(count)")
    .eq("workspace_id", workspaceId)
    .order("is_system", { ascending: false })
    .order("created_at");
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
    const countRow = unwrapRef(row.member_count as { count: number } | { count: number }[] | null);
    return { ...(row as unknown as WorkspaceRole), member_count: countRow?.count ?? 0 };
  });
}

export async function getRolePermissions(supabase: SupabaseClient, roleId: string): Promise<WorkspaceRolePermission[]> {
  const { data, error } = await supabase
    .from("workspace_role_permissions")
    .select("id, role_id, permission_id, scope, permission:permissions(*)")
    .eq("role_id", roleId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as WorkspaceRolePermission),
    permission: unwrapRef(row.permission as Permission | Permission[] | null) as Permission,
  }));
}

/** Toutes les clés de permission accordées au rôle d'un membre (utilisé par le service can()). */
export async function getPermissionKeysForRole(supabase: SupabaseClient, roleId: string): Promise<Set<string>> {
  const { data, error } = await supabase
    .from("workspace_role_permissions")
    .select("permission:permissions(key)")
    .eq("role_id", roleId);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return new Set();
    throw error;
  }
  const keys = ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
    const p = unwrapRef(row.permission as { key: string } | { key: string }[] | null);
    return p?.key;
  });
  return new Set(keys.filter((k): k is string => Boolean(k)));
}

const MEMBER_COLUMNS =
  "id, workspace_id, user_id, role, role_id, status, invited_by_user_id, joined_at, suspended_at, removed_at, last_active_at, created_at, profile:profiles!workspace_members_user_id_fkey(id, full_name, email, avatar_url), workspace_role:workspace_roles(name)";

export async function getWorkspaceMembersFull(supabase: SupabaseClient, workspaceId: string): Promise<WorkspaceMemberFull[]> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select(MEMBER_COLUMNS)
    .eq("workspace_id", workspaceId)
    .neq("status", "removed")
    .order("joined_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
    const role = unwrapRef(row.workspace_role as { name: string } | { name: string }[] | null);
    return {
      ...(row as unknown as WorkspaceMemberFull),
      profile: unwrapRef(row.profile as MemberProfile | MemberProfile[] | null),
      role_name: role?.name ?? null,
    };
  });
}

export async function getWorkspaceMemberByUserId(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string
): Promise<WorkspaceMemberFull | null> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select(MEMBER_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return null;
    throw error;
  }
  if (!data) return null;
  const row = data as unknown as Record<string, unknown>;
  const role = unwrapRef(row.workspace_role as { name: string } | { name: string }[] | null);
  return {
    ...(row as unknown as WorkspaceMemberFull),
    profile: unwrapRef(row.profile as MemberProfile | MemberProfile[] | null),
    role_name: role?.name ?? null,
  };
}

const AUDIT_COLUMNS =
  "id, workspace_id, actor_user_id, target_user_id, action, resource_type, resource_id, old_value, new_value, metadata, created_at, " +
  "actor:profiles!permission_audit_logs_actor_user_id_fkey(id, full_name, email, avatar_url), " +
  "target:profiles!permission_audit_logs_target_user_id_fkey(id, full_name, email, avatar_url)";

export async function getPermissionAuditLog(
  supabase: SupabaseClient,
  workspaceId: string,
  limit = 100
): Promise<PermissionAuditLog[]> {
  const { data, error } = await supabase
    .from("permission_audit_logs")
    .select(AUDIT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as PermissionAuditLog),
    actor: unwrapRef(row.actor as MemberProfile | MemberProfile[] | null),
    target: unwrapRef(row.target as MemberProfile | MemberProfile[] | null),
  }));
}
