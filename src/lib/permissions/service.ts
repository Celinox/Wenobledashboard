import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import { getPermissionKeysForRole, getWorkspaceMemberByUserId } from "./queries";
import type { PermissionKey } from "./types";

export type AuthorizationDecision = {
  allowed: boolean;
  reason:
    | "OK"
    | "NOT_A_MEMBER"
    | "MEMBER_SUSPENDED"
    | "MEMBER_REMOVED"
    | "NO_ROLE_ASSIGNED"
    | "PERMISSION_NOT_GRANTED"
    | "EXPLICIT_DENY";
};

/**
 * Service central d'autorisation — cf. lib/permissions/README (design notes
 * dans le compte rendu de livraison). Rollout progressif assumé : ce
 * service n'est branché, pour l'instant, que sur Paramètres > Membres /
 * Rôles / Audit. Les modules métier existants gardent leurs checks legacy
 * (owner/admin) le temps d'une passe ultérieure — voir section 44 du prompt
 * d'origine ("ne remplace pas tout brutalement").
 */
export async function can(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  permission: PermissionKey,
  opts?: { resourceType?: string; resourceId?: string }
): Promise<AuthorizationDecision> {
  const member = await getWorkspaceMemberByUserId(supabase, workspaceId, userId);
  if (!member) return { allowed: false, reason: "NOT_A_MEMBER" };
  if (member.status === "suspended") return { allowed: false, reason: "MEMBER_SUSPENDED" };
  if (member.status === "removed") return { allowed: false, reason: "MEMBER_REMOVED" };

  if (opts?.resourceType && opts.resourceId) {
    const explicit = await getExplicitResourceEffect(supabase, workspaceId, userId, permission, opts.resourceType, opts.resourceId);
    if (explicit === "deny") return { allowed: false, reason: "EXPLICIT_DENY" };
    if (explicit === "allow") return { allowed: true, reason: "OK" };
  }

  if (!member.role_id) return { allowed: false, reason: "NO_ROLE_ASSIGNED" };
  const keys = await getPermissionKeysForRole(supabase, member.role_id);
  if (!keys.has(permission)) return { allowed: false, reason: "PERMISSION_NOT_GRANTED" };
  return { allowed: true, reason: "OK" };
}

async function getExplicitResourceEffect(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  permission: string,
  resourceType: string,
  resourceId: string
): Promise<"allow" | "deny" | null> {
  const { data, error } = await supabase
    .from("resource_permissions")
    .select("effect, expires_at")
    .eq("workspace_id", workspaceId)
    .eq("resource_type", resourceType)
    .eq("resource_id", resourceId)
    .eq("user_id", userId)
    .eq("permission_key", permission);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return null;
    throw error;
  }
  const now = Date.now();
  const active = (data ?? []).filter((r) => !r.expires_at || new Date(r.expires_at as string).getTime() > now);
  if (active.some((r) => r.effect === "deny")) return "deny";
  if (active.some((r) => r.effect === "allow")) return "allow";
  return null;
}

const REASON_MESSAGES: Record<AuthorizationDecision["reason"], string> = {
  OK: "",
  NOT_A_MEMBER: "Tu n'es pas membre de ce workspace.",
  MEMBER_SUSPENDED: "Ton accès à ce workspace est suspendu.",
  MEMBER_REMOVED: "Tu n'as plus accès à ce workspace.",
  NO_ROLE_ASSIGNED: "Aucun rôle ne t'a été attribué sur ce workspace.",
  PERMISSION_NOT_GRANTED: "Tu n'as pas l'autorisation d'effectuer cette action.",
  EXPLICIT_DENY: "L'accès à cette ressource t'a été explicitement refusé.",
};

/** Retourne `null` si autorisé, sinon un message d'erreur prêt à afficher. */
export async function requirePermission(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  permission: PermissionKey,
  opts?: { resourceType?: string; resourceId?: string }
): Promise<string | null> {
  const decision = await can(supabase, workspaceId, userId, permission, opts);
  if (decision.allowed) return null;
  return REASON_MESSAGES[decision.reason] || "Action non autorisée.";
}
