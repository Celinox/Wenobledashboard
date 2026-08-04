// Phase 1 — lecture seule, utilisée uniquement pour vérifier que la migration
// 0009 a bien créé le workspace par défaut et ses membres. Pas encore
// branchée sur le reste de l'application (aucun filtrage par workspace
// n'existe ailleurs pour l'instant).
import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { Workspace, WorkspaceMember } from "./types";

export async function getWorkspacesForUser(
  supabase: SupabaseClient,
  userId: string
): Promise<Workspace[]> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("workspace:workspaces(*)")
    .eq("user_id", userId)
    .eq("status", "active");

  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }

  return ((data ?? []) as unknown as { workspace: Workspace | Workspace[] }[])
    .map((row) => (Array.isArray(row.workspace) ? row.workspace[0] : row.workspace))
    .filter((w): w is Workspace => Boolean(w));
}

export async function getWorkspaceMembers(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<WorkspaceMember[]> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("id, workspace_id, user_id, role, status, invited_by_user_id, joined_at, created_at, updated_at, profile:profiles!workspace_members_user_id_fkey(id, full_name, email)")
    .eq("workspace_id", workspaceId)
    .order("joined_at", { ascending: true });

  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as WorkspaceMember[];
}

export async function isUserMemberOfWorkspace(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error.code)) return false;
    throw error;
  }
  return Boolean(data);
}
