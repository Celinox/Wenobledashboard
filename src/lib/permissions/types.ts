import type { WorkspaceMemberRole, WorkspaceMemberStatus } from "@/lib/workspace/types";

export type PermissionKey = string;

export type Permission = {
  id: string;
  key: PermissionKey;
  module: string;
  action: string;
  scope_type: string | null;
  description: string;
  is_sensitive: boolean;
};

export type WorkspaceRole = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  role_key: WorkspaceMemberRole | null;
  is_system: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  member_count?: number;
};

export type WorkspaceRolePermission = {
  id: string;
  role_id: string;
  permission_id: string;
  scope: string;
  permission: Permission;
};

export type MemberProfile = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
};

export type WorkspaceMemberFull = {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceMemberRole;
  role_id: string | null;
  status: WorkspaceMemberStatus;
  invited_by_user_id: string | null;
  joined_at: string;
  suspended_at: string | null;
  removed_at: string | null;
  last_active_at: string | null;
  created_at: string;
  profile: MemberProfile | null;
  role_name: string | null;
};

export type PermissionAuditLog = {
  id: string;
  workspace_id: string;
  actor_user_id: string | null;
  target_user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  old_value: unknown;
  new_value: unknown;
  metadata: Record<string, unknown>;
  created_at: string;
  actor: MemberProfile | null;
  target: MemberProfile | null;
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  member_invited: "Membre invité",
  invitation_cancelled: "Invitation annulée",
  invitation_resent: "Invitation renvoyée",
  member_role_changed: "Rôle modifié",
  member_suspended: "Membre suspendu",
  member_reactivated: "Membre réactivé",
  member_removed: "Membre retiré",
  role_created: "Rôle créé",
  role_duplicated: "Rôle dupliqué",
  role_updated: "Permissions du rôle modifiées",
  role_archived: "Rôle archivé",
};

export const PERMISSION_MODULE_LABELS: Record<string, string> = {
  workspace: "Workspace",
  members: "Membres",
  teams: "Équipes",
  crm: "CRM",
  prospect: "Prospects",
  sales: "Vente",
  internal_project: "Projets internes",
  client_project: "Projets clients",
  task: "Tâches",
  admin: "Admin (financier)",
  document: "Documents",
  meeting: "Réunions",
  integrations: "Connexions API",
  settings: "Paramètres",
  search: "Recherche",
  export: "Export",
  audit: "Audit",
};
