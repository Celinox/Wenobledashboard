import type { SupabaseClient } from "@supabase/supabase-js";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";
import type { PermissionKey } from "@/lib/permissions/types";
import { can, requirePermission } from "@/lib/permissions/service";

// Pilotée par la permission RBAC dédiée `client_project.view.confidential`
// (catalogue migration 0022, sensible, accordée à owner/admin par défaut)
// plutôt qu'un simple test de rôle en dur — un rôle personnalisé peut
// recevoir cette permission sans être owner/admin. Les autres rôles ne
// voient un projet confidentiel que s'ils y sont explicitement rattachés
// (responsable ou membre) — cf. assertCanAccessClientProject.
export async function canSeeAllConfidentialClientProjects(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string
): Promise<boolean> {
  const decision = await can(supabase, workspaceId, userId, "client_project.view.confidential");
  return decision.allowed;
}

/**
 * Vérifie l'accès à UN projet précis — distinct d'une permission générale
 * (`client_project.view`). Un projet confidentiel n'est visible que par
 * owner/admin, son responsable, ou un membre explicitement rattaché.
 * Centralisé pour que l'accès direct par UUID (fiche projet) applique
 * exactement la même règle que la liste (filterVisibleProjects) — sans
 * ça un UUID connu contourne la confidentialité même si la liste est saine.
 */
export async function assertCanAccessClientProject(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  // Conservé pour compatibilité de signature avec les ~35 appelants existants
  // (server actions) — la décision réelle passe désormais par la permission
  // RBAC `client_project.view.confidential`, pas ce paramètre.
  _role: WorkspaceMemberRole,
  project: { workspace_id: string; visibility: string; project_owner_user_id: string; id: string }
): Promise<boolean> {
  if (project.workspace_id !== workspaceId) return false;
  if (project.visibility !== "confidential") return true;
  if (await canSeeAllConfidentialClientProjects(supabase, workspaceId, userId)) return true;
  if (project.project_owner_user_id === userId) return true;

  const { data } = await supabase
    .from("client_project_members")
    .select("id")
    .eq("project_id", project.id)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

export type ClientProjectAccessResult =
  | { ok: true; project: { id: string; workspace_id: string; visibility: string; project_owner_user_id: string } }
  | { ok: false; error: string };

/**
 * Point d'entrée unique pour protéger une mutation Projet Client : combine la
 * permission RBAC générale (ex. `client_project.update`) ET l'accès réel à CE
 * projet (confidentialité). Les deux sont nécessaires — avoir la permission ne
 * suffit pas si le projet est confidentiel et que l'appelant n'y est pas
 * rattaché ; être rattaché ne suffit pas si le rôle n'a pas la permission.
 * Remplace la répétition de contrôles ad hoc dans chacune des server actions.
 */
export async function assertCanManageClientProject(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  role: WorkspaceMemberRole,
  permission: PermissionKey,
  projectId: string
): Promise<ClientProjectAccessResult> {
  const permissionError = await requirePermission(supabase, workspaceId, userId, permission);
  if (permissionError) return { ok: false, error: permissionError };

  const { data: project } = await supabase
    .from("client_projects")
    .select("id, workspace_id, visibility, project_owner_user_id")
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!project) return { ok: false, error: "Projet introuvable." };

  const allowed = await assertCanAccessClientProject(supabase, workspaceId, userId, role, project);
  if (!allowed) return { ok: false, error: "Tu n'as pas accès à ce projet confidentiel." };

  return { ok: true, project };
}
