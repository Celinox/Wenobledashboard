"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";
import { requirePermission } from "./service";
import { getWorkspaceMemberByUserId, getWorkspaceRoles } from "./queries";
import { logAudit as logUniversalAudit } from "@/lib/audit/service";

async function logAudit(
  supabase: SupabaseClient,
  workspaceId: string,
  actorUserId: string,
  action: string,
  fields: {
    targetUserId?: string | null;
    resourceType?: string;
    resourceId?: string;
    oldValue?: unknown;
    newValue?: unknown;
    metadata?: Record<string, unknown>;
  } = {}
) {
  await supabase.from("permission_audit_logs").insert({
    workspace_id: workspaceId,
    actor_user_id: actorUserId,
    target_user_id: fields.targetUserId ?? null,
    action,
    resource_type: fields.resourceType ?? null,
    resource_id: fields.resourceId ?? null,
    old_value: fields.oldValue ?? null,
    new_value: fields.newValue ?? null,
    metadata: fields.metadata ?? {},
  });
}

function revalidateMembers() {
  revalidatePath("/parametres/membres");
  revalidatePath("/parametres/roles");
  revalidatePath("/parametres/audit");
}

/**
 * "Invitation" adaptée au modèle existant de l'app : il n'y a pas
 * d'inscription libre (les utilisateurs sont créés côté Supabase par un
 * administrateur — voir plan de fondation du projet). Inviter revient donc à
 * rattacher un profil déjà existant au workspace avec un rôle. Si aucun
 * profil ne correspond à l'e-mail, on le signale clairement plutôt que
 * d'inventer un flux d'e-mail qui n'existe pas dans l'app.
 */
export async function inviteMember(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const roleId = String(formData.get("roleId") ?? "");
  if (!email || !roleId) return { error: "E-mail et rôle sont requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "members.invite");
  if (denied) return { error: denied };

  const { data: profile } = await supabase.from("profiles").select("id, full_name, email").ilike("email", email).maybeSingle();
  if (!profile) {
    return {
      error:
        "Aucun compte Supabase ne correspond à cet e-mail. Crée d'abord l'utilisateur dans le dashboard Supabase, puis réessaie.",
    };
  }

  const { data: existing } = await supabase
    .from("workspace_members")
    .select("id, status")
    .eq("workspace_id", workspace.id)
    .eq("user_id", profile.id)
    .maybeSingle();
  if (existing && existing.status !== "removed") {
    return { error: "Ce membre fait déjà partie du workspace." };
  }

  const role = (await getWorkspaceRoles(supabase, workspace.id)).find((r) => r.id === roleId);
  if (!role) return { error: "Rôle introuvable." };

  const memberValues = {
    workspace_id: workspace.id,
    user_id: profile.id,
    role: (role.role_key ?? "member") as WorkspaceMemberRole,
    role_id: role.id,
    status: "active" as const,
    invited_by_user_id: user.id,
  };

  const { error } = existing
    ? await supabase.from("workspace_members").update(memberValues).eq("id", existing.id)
    : await supabase.from("workspace_members").insert(memberValues);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, user.id, "member_invited", {
    targetUserId: profile.id,
    resourceType: "workspace_member",
    newValue: { role: role.name },
  });

  revalidateMembers();
  return { success: true };
}

export async function changeMemberRole(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  const roleId = String(formData.get("roleId") ?? "");
  if (!memberId || !roleId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "members.role.assign");
  if (denied) return { error: denied };

  const { data: member } = await supabase
    .from("workspace_members")
    .select("id, user_id, role, role_id, workspace_id, profile:profiles!workspace_members_user_id_fkey(full_name, email)")
    .eq("id", memberId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!member) return { error: "Membre introuvable." };
  if (member.role === "owner") return { error: "Le rôle du propriétaire ne peut pas être modifié ici — transfère la propriété d'abord." };

  const role = (await getWorkspaceRoles(supabase, workspace.id)).find((r) => r.id === roleId);
  if (!role) return { error: "Rôle introuvable." };
  if (role.role_key === "owner") return { error: "Utilise le transfert de propriété pour attribuer ce rôle." };

  const previousRoleName = (await getWorkspaceRoles(supabase, workspace.id)).find((r) => r.id === member.role_id)?.name ?? member.role;

  const { error } = await supabase
    .from("workspace_members")
    .update({ role: role.role_key ?? "member", role_id: role.id })
    .eq("id", memberId);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, user.id, "member_role_changed", {
    targetUserId: member.user_id,
    resourceType: "workspace_member",
    resourceId: memberId,
    oldValue: { role_id: member.role_id },
    newValue: { role_id: role.id, role_name: role.name },
  });

  // Mutation métier déjà confirmée réussie ci-dessus (error vérifié) — jamais
  // l'inverse (§40). Écrit en plus dans le nouveau journal universel — la
  // ligne ci-dessus (permission_audit_logs) reste en place pour ne pas casser
  // Paramètres > Journal d'audit ; consolider les deux est un chantier
  // ultérieur documenté dans le rapport final, pas fait ici.
  const memberProfile = member.profile as { full_name?: string | null; email?: string | null } | { full_name?: string | null; email?: string | null }[] | null;
  const memberProfileRef = Array.isArray(memberProfile) ? memberProfile[0] : memberProfile;
  await logUniversalAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "admin.user.role_changed",
    module: "admin",
    entityType: "workspace_member",
    entityId: memberId,
    entityLabel: memberProfileRef?.full_name || memberProfileRef?.email || "Membre",
    changes: [{ field: "role", oldValue: previousRoleName, newValue: role.name }],
    source: "web",
  });

  revalidateMembers();
  return { success: true };
}

async function setMemberStatus(
  memberId: string,
  status: "active" | "suspended",
  permission: string,
  auditAction: string
) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, permission);
  if (denied) return { error: denied };

  const { data: member } = await supabase
    .from("workspace_members")
    .select("id, user_id, role")
    .eq("id", memberId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!member) return { error: "Membre introuvable." };
  if (member.role === "owner") return { error: "Le propriétaire ne peut pas être suspendu." };
  if (member.user_id === user.id) return { error: "Tu ne peux pas modifier ton propre statut." };

  const { error } = await supabase
    .from("workspace_members")
    .update({ status, suspended_at: status === "suspended" ? new Date().toISOString() : null })
    .eq("id", memberId);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, user.id, auditAction, {
    targetUserId: member.user_id,
    resourceType: "workspace_member",
    resourceId: memberId,
  });

  revalidateMembers();
  return { success: true };
}

export async function suspendMember(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  if (!memberId) return { error: "Requête invalide." };
  return setMemberStatus(memberId, "suspended", "members.suspend", "member_suspended");
}

export async function reactivateMember(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  if (!memberId) return { error: "Requête invalide." };
  return setMemberStatus(memberId, "active", "members.suspend", "member_reactivated");
}

export async function removeMember(formData: FormData) {
  const memberId = String(formData.get("memberId") ?? "");
  if (!memberId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "members.remove");
  if (denied) return { error: denied };

  const { data: member } = await supabase
    .from("workspace_members")
    .select("id, user_id, role")
    .eq("id", memberId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!member) return { error: "Membre introuvable." };
  if (member.role === "owner") return { error: "Le propriétaire ne peut pas être retiré sans transfert préalable." };
  if (member.user_id === user.id) return { error: "Tu ne peux pas te retirer toi-même." };

  // On ne supprime jamais la ligne : elle reste comme trace historique
  // (ancien auteur d'activités/tâches), seul le statut change.
  const { error } = await supabase
    .from("workspace_members")
    .update({ status: "removed", removed_at: new Date().toISOString() })
    .eq("id", memberId);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, user.id, "member_removed", {
    targetUserId: member.user_id,
    resourceType: "workspace_member",
    resourceId: memberId,
  });

  revalidateMembers();
  return { success: true };
}

export async function createCustomRole(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const permissionIds = formData.getAll("permissionIds").map(String).filter(Boolean);
  if (!name) return { error: "Le nom du rôle est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "roles.manage");
  if (denied) return { error: denied };

  const { data: role, error } = await supabase
    .from("workspace_roles")
    .insert({ workspace_id: workspace.id, name, description, is_system: false, created_by_user_id: user.id })
    .select("id")
    .single();
  if (error || !role) return { error: error?.message ?? "Impossible de créer le rôle." };

  if (permissionIds.length > 0) {
    const rows = permissionIds.map((permissionId) => ({
      workspace_id: workspace.id,
      role_id: role.id,
      permission_id: permissionId,
    }));
    const { error: permError } = await supabase.from("workspace_role_permissions").insert(rows);
    if (permError) return { error: permError.message };
  }

  await logAudit(supabase, workspace.id, user.id, "role_created", {
    resourceType: "workspace_role",
    resourceId: role.id,
    newValue: { name, permissionCount: permissionIds.length },
  });

  revalidateMembers();
  return { success: true, roleId: role.id as string };
}

export async function duplicateRole(formData: FormData) {
  const roleId = String(formData.get("roleId") ?? "");
  const newName = String(formData.get("name") ?? "").trim();
  if (!roleId || !newName) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "roles.manage");
  if (denied) return { error: denied };

  const { data: source } = await supabase
    .from("workspace_roles")
    .select("id, description")
    .eq("id", roleId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!source) return { error: "Rôle introuvable." };

  const { data: sourcePermissions } = await supabase.from("workspace_role_permissions").select("permission_id").eq("role_id", roleId);

  const { data: newRole, error } = await supabase
    .from("workspace_roles")
    .insert({ workspace_id: workspace.id, name: newName, description: source.description, is_system: false, created_by_user_id: user.id })
    .select("id")
    .single();
  if (error || !newRole) return { error: error?.message ?? "Impossible de dupliquer le rôle." };

  if (sourcePermissions && sourcePermissions.length > 0) {
    const rows = sourcePermissions.map((p) => ({ workspace_id: workspace.id, role_id: newRole.id, permission_id: p.permission_id }));
    await supabase.from("workspace_role_permissions").insert(rows);
  }

  await logAudit(supabase, workspace.id, user.id, "role_duplicated", {
    resourceType: "workspace_role",
    resourceId: newRole.id,
    metadata: { sourceRoleId: roleId, name: newName },
  });

  revalidateMembers();
  return { success: true, roleId: newRole.id as string };
}

export async function updateRolePermissions(formData: FormData) {
  const roleId = String(formData.get("roleId") ?? "");
  const permissionIds = formData.getAll("permissionIds").map(String).filter(Boolean);
  if (!roleId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "roles.manage");
  if (denied) return { error: denied };

  const { data: role } = await supabase
    .from("workspace_roles")
    .select("id, name, is_system, role_key")
    .eq("id", roleId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!role) return { error: "Rôle introuvable." };
  if (role.role_key === "owner") return { error: "Les permissions du Propriétaire ne sont pas modifiables." };

  const { data: before } = await supabase.from("workspace_role_permissions").select("permission_id").eq("role_id", roleId);
  const beforeIds = new Set((before ?? []).map((p) => p.permission_id));

  await supabase.from("workspace_role_permissions").delete().eq("role_id", roleId);
  if (permissionIds.length > 0) {
    const rows = permissionIds.map((permissionId) => ({ workspace_id: workspace.id, role_id: roleId, permission_id: permissionId }));
    const { error } = await supabase.from("workspace_role_permissions").insert(rows);
    if (error) return { error: error.message };
  }

  await logAudit(supabase, workspace.id, user.id, "role_updated", {
    resourceType: "workspace_role",
    resourceId: roleId,
    oldValue: { permissionCount: beforeIds.size },
    newValue: { permissionCount: permissionIds.length, name: role.name },
  });

  revalidateMembers();
  return { success: true };
}

export async function archiveRole(formData: FormData) {
  const roleId = String(formData.get("roleId") ?? "");
  if (!roleId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "roles.manage");
  if (denied) return { error: denied };

  const { data: role } = await supabase
    .from("workspace_roles")
    .select("id, name, is_system")
    .eq("id", roleId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!role) return { error: "Rôle introuvable." };
  if (role.is_system) return { error: "Les rôles système ne peuvent pas être archivés." };

  const { count } = await supabase
    .from("workspace_members")
    .select("id", { count: "exact", head: true })
    .eq("role_id", roleId)
    .neq("status", "removed");
  if (count && count > 0) return { error: `${count} membre(s) utilisent encore ce rôle — réattribue-les d'abord.` };

  const { error } = await supabase.from("workspace_roles").update({ is_active: false, archived_at: new Date().toISOString() }).eq("id", roleId);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, user.id, "role_archived", {
    resourceType: "workspace_role",
    resourceId: roleId,
    oldValue: { name: role.name },
  });

  revalidateMembers();
  return { success: true };
}

export async function getCurrentUserMembership() {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  return getWorkspaceMemberByUserId(supabase, workspace.id, user.id);
}
