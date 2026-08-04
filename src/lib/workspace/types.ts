// Phase 1 (schéma uniquement) — ces types ne sont pas encore utilisés pour
// filtrer quoi que ce soit ailleurs dans l'application. Voir la migration
// 0009_workspaces.sql pour le détail de ce qui est en place.

export type WorkspaceMemberRole = "owner" | "admin" | "manager" | "member" | "viewer";
export type WorkspaceMemberStatus = "invited" | "active" | "suspended" | "removed";

export type Workspace = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  owner_user_id: string | null;
  settings: Record<string, unknown>;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WorkspaceMember = {
  id: string;
  workspace_id: string;
  user_id: string;
  role: WorkspaceMemberRole;
  status: WorkspaceMemberStatus;
  invited_by_user_id: string | null;
  joined_at: string;
  created_at: string;
  updated_at: string;
  profile?: { id: string; full_name: string | null; email: string | null } | null;
};

export type WorkspaceInvitationStatus = "pending" | "accepted" | "revoked" | "expired";

export type WorkspaceInvitation = {
  id: string;
  workspace_id: string;
  email: string;
  role: Exclude<WorkspaceMemberRole, "owner">;
  invited_by_user_id: string | null;
  token: string;
  status: WorkspaceInvitationStatus;
  expires_at: string;
  accepted_at: string | null;
  accepted_by_user_id: string | null;
  created_at: string;
};
