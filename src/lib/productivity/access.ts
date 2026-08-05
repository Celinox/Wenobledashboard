import type { SupabaseClient } from "@supabase/supabase-js";
import { can } from "@/lib/permissions/service";
import { getExplicitBoardPermissions } from "./queries";
import type { ProductivityBoard } from "./types";

export type BoardAccess = {
  canView: boolean;
  canCreateTask: boolean;
  canEdit: boolean;
  canViewTime: boolean;
};

/**
 * Visibilité (privée/équipe/managers/sélectionnés) ET droit de modification
 * sont deux choses distinctes (cf. section 4 du prompt) : la visibilité
 * ouvre la lecture, jamais l'écriture — l'écriture passe toujours par une
 * permission RBAC explicite ou un accès nommé (productivity_board_permissions).
 */
export async function getBoardAccess(
  supabase: SupabaseClient,
  workspaceId: string,
  viewerId: string,
  board: ProductivityBoard
): Promise<BoardAccess> {
  const isOwner = board.owner_user_id === viewerId;
  if (isOwner) return { canView: true, canCreateTask: true, canEdit: true, canViewTime: true };

  const explicit = await getExplicitBoardPermissions(supabase, board.id, viewerId);
  const [teamViewDecision, editOthersDecision, assignOthersDecision, timeViewDecision] = await Promise.all([
    can(supabase, workspaceId, viewerId, "productivity.team.view"),
    can(supabase, workspaceId, viewerId, "productivity.task.edit_others"),
    can(supabase, workspaceId, viewerId, "productivity.task.assign_others"),
    can(supabase, workspaceId, viewerId, "productivity.time.view_others"),
  ]);

  let canView = explicit.has("view") || explicit.has("edit") || explicit.has("manage");
  // Visibilité "team" : lecture par défaut pour TOUT membre actif du
  // workspace (§2 du correctif Équipe) — indépendante du rôle RBAC, qui ne
  // gouverne que la visibilité "managers" (supervision) et les droits
  // d'écriture (canEdit/canCreateTask/canViewTime restent gérés plus bas).
  if (!canView && board.visibility === "team") canView = true;
  if (!canView && teamViewDecision.allowed && board.visibility === "managers") canView = true; // le rôle qui accorde team.view est déjà un rôle de supervision (manager/admin/owner)
  if (board.visibility === "selected" && !canView) canView = false;

  const canEdit = canView && (explicit.has("edit") || explicit.has("manage") || editOthersDecision.allowed);
  const canCreateTask = canView && (explicit.has("create_task") || explicit.has("edit") || explicit.has("manage") || assignOthersDecision.allowed);
  const canViewTime = canView && (explicit.has("manage") || timeViewDecision.allowed);

  return { canView, canCreateTask, canEdit, canViewTime };
}
