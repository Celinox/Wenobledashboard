import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Moteur partagé de reparentage de tâches, utilisé par projets-internes ET
 * projets-clients — une seule logique de vérification (boucle, profondeur,
 * cross-projet, cross-workspace), jamais deux moteurs différents.
 */

export type ReparentTable = "internal_tasks" | "client_project_tasks";

type TaskRow = {
  id: string;
  workspace_id: string;
  project_id: string | null;
  parent_task_id: string | null;
};

/** Parcourt récursivement tous les descendants de `taskId` (pas seulement les enfants directs). */
export async function getDescendantIds(supabase: SupabaseClient, table: ReparentTable, taskId: string): Promise<Set<string>> {
  const descendants = new Set<string>();
  let frontier = [taskId];
  while (frontier.length > 0) {
    const { data } = await supabase.from(table).select("id").in("parent_task_id", frontier);
    const nextIds = (data ?? []).map((r) => r.id as string).filter((id) => !descendants.has(id));
    if (nextIds.length === 0) break;
    nextIds.forEach((id) => descendants.add(id));
    frontier = nextIds;
  }
  return descendants;
}

export type ReparentValidationError = { error: string };

/**
 * Vérifie qu'un reparentage taskId -> newParentId est sûr : même workspace,
 * même projet (si le type d'entité en a un), pas de boucle (le nouveau parent
 * ne peut pas être la tâche elle-même ni un de ses descendants, à n'importe
 * quelle profondeur), et respect du plafond de profondeur.
 */
export async function validateReparent(
  supabase: SupabaseClient,
  table: ReparentTable,
  params: { taskId: string; newParentId: string; workspaceId: string; maxDepth: number }
): Promise<{ task: TaskRow; newParent: TaskRow; newDepth: number } | ReparentValidationError> {
  const { taskId, newParentId, workspaceId, maxDepth } = params;

  if (taskId === newParentId) return { error: "Une tâche ne peut pas être sa propre sous-tâche." };

  const [{ data: task }, { data: newParent }] = await Promise.all([
    supabase.from(table).select("id, workspace_id, project_id, parent_task_id").eq("id", taskId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from(table).select("id, workspace_id, project_id, parent_task_id").eq("id", newParentId).eq("workspace_id", workspaceId).maybeSingle(),
  ]);
  if (!task) return { error: "Tâche introuvable." };
  if (!newParent) return { error: "Tâche parente introuvable." };

  // Jamais déplacer une tâche vers un autre projet ou un autre workspace via un reparentage.
  if (task.project_id !== newParent.project_id) return { error: "Impossible de déplacer une tâche vers un autre projet." };
  if (task.workspace_id !== newParent.workspace_id) return { error: "Impossible de déplacer une tâche vers un autre espace de travail." };

  const descendants = await getDescendantIds(supabase, table, taskId);
  if (descendants.has(newParentId)) return { error: "Ce déplacement créerait une boucle dans la hiérarchie." };

  const newDepth = await computeDepth(supabase, table, newParentId);
  if (newDepth + 1 > maxDepth) return { error: "Profondeur maximale de la hiérarchie atteinte." };

  return { task, newParent, newDepth: newDepth + 1 };
}

/** Calcule la profondeur d'une tâche en remontant sa chaîne de parents (0 = racine). */
export async function computeDepth(supabase: SupabaseClient, table: ReparentTable, taskId: string): Promise<number> {
  let depth = 0;
  let currentId: string | null = taskId;
  const visited = new Set<string>();
  while (currentId && !visited.has(currentId)) {
    visited.add(currentId);
    const { data }: { data: { parent_task_id: string | null } | null } = await supabase.from(table).select("parent_task_id").eq("id", currentId).maybeSingle();
    if (!data?.parent_task_id) break;
    currentId = data.parent_task_id;
    depth += 1;
  }
  return depth;
}
