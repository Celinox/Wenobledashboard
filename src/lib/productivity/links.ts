"use server";

// Liaison "Commencer la tâche" entre une tâche projet (interne ou client) et
// une entrée personnelle Productivity. La tâche projet reste la source de
// vérité (titre, archivage — synchronisés par trigger SQL, cf. migration
// 0029) ; Productivity ne duplique jamais deux entrées pour la même source
// et le même utilisateur (contrainte unique en base).
import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { can } from "@/lib/permissions/service";
import { getOrCreateBoard } from "./queries";

export type ProductivitySourceType = "internal_task" | "client_project_task";

// Décision volontaire (P4, solidification) : le responsable métier de la
// tâche source (assignee_user_id) N'EST JAMAIS répercuté sur owner_user_id
// ici. Ce sont deux notions distinctes — le responsable désigne qui doit
// faire la tâche, owner_user_id désigne qui a personnellement choisi de la
// suivre dans Productivity (pas forcément la même personne, et plusieurs
// personnes peuvent suivre du temps sur la même tâche source). Forcer cette
// synchronisation déplacerait le suivi de temps de quelqu'un d'autre.

export async function getMyProductivityLink(sourceType: ProductivitySourceType, sourceId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data } = await supabase
    .from("productivity_tasks")
    .select("id, status, title")
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id)
    .eq("linked_entity_type", sourceType)
    .eq("linked_entity_id", sourceId)
    .is("archived_at", null)
    .maybeSingle();
  return data as { id: string; status: string; title: string } | null;
}

/** Version en lot de getMyProductivityLink, pour afficher une liste de tâches sans une requête par ligne. */
export async function getMyProductivityLinksForSources(sourceType: ProductivitySourceType, sourceIds: string[]) {
  if (sourceIds.length === 0) return new Map<string, string>();
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data } = await supabase
    .from("productivity_tasks")
    .select("id, linked_entity_id")
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id)
    .eq("linked_entity_type", sourceType)
    .in("linked_entity_id", sourceIds)
    .is("archived_at", null);
  const map = new Map<string, string>();
  for (const row of data ?? []) map.set(row.linked_entity_id as string, row.id as string);
  return map;
}

/**
 * Bouton "Commencer la tâche" (cf. section 14) : ouvre l'entrée déjà liée si
 * elle existe, en crée une sinon — jamais les deux à la fois.
 */
export async function startTaskFromSource(formData: FormData) {
  const sourceType = String(formData.get("sourceType") ?? "") as ProductivitySourceType;
  const sourceId = String(formData.get("sourceId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "") || null;
  const estimatedMinutesRaw = formData.get("estimatedMinutes");
  if (!sourceType || !sourceId || !title) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const existing = await getMyProductivityLink(sourceType, sourceId);
  if (existing) {
    return { success: true, existing: true, taskId: existing.id };
  }

  const board = await getOrCreateBoard(supabase, workspace.id, user.id);
  if (!board) return { error: "Table Productivity indisponible." };

  const { data, error } = await supabase
    .from("productivity_tasks")
    .insert({
      workspace_id: workspace.id,
      board_id: board.id,
      owner_user_id: user.id,
      created_by_user_id: user.id,
      title,
      due_date: dueDate,
      planned_date: new Date().toISOString().slice(0, 10),
      estimated_minutes: estimatedMinutesRaw ? Number(estimatedMinutesRaw) : null,
      linked_entity_type: sourceType,
      linked_entity_id: sourceId,
    })
    .select("id")
    .single();
  if (error) {
    // 23505 = la contrainte unique (owner, type, source) a été prise entre-temps par une requête concurrente.
    if (error.code === "23505") {
      const raceExisting = await getMyProductivityLink(sourceType, sourceId);
      if (raceExisting) return { success: true, existing: true, taskId: raceExisting.id };
    }
    return { error: error.message };
  }

  revalidatePath("/productivity");
  return { success: true, existing: false, taskId: data.id as string };
}

export type SourceTimeSummary = {
  totalSeconds: number;
  byUser: { userId: string; name: string; seconds: number; lastSessionAt: string | null }[];
};

/**
 * Temps remonté vers la tâche source (cf. section 16) — jamais mélangé entre
 * utilisateurs : chaque entrée Productivity reste rattachée à son propriétaire,
 * seul le total est agrégé.
 */
export async function getSourceTimeSummary(sourceType: ProductivitySourceType, sourceId: string): Promise<SourceTimeSummary | { error: string }> {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: links } = await supabase
    .from("productivity_tasks")
    .select("id, owner_user_id, final_actual_seconds, owner:profiles!productivity_tasks_owner_user_id_fkey(full_name, email)")
    .eq("workspace_id", workspace.id)
    .eq("linked_entity_type", sourceType)
    .eq("linked_entity_id", sourceId);
  if (!links || links.length === 0) return { totalSeconds: 0, byUser: [] };

  const canViewOthers = (await can(supabase, workspace.id, user.id, "productivity.time.view_others")).allowed;
  const visibleLinks = links.filter((l) => l.owner_user_id === user.id || canViewOthers);

  // Une seule requête batchée (`in`) plutôt qu'une requête par lien — corrige
  // le N+1 identifié en solidification P8, comportement identique.
  const { data: allEntries } = await supabase
    .from("productivity_time_entries")
    .select("task_id, duration_seconds, final_duration_seconds, started_at, status")
    .in(
      "task_id",
      visibleLinks.map((l) => l.id)
    )
    .neq("status", "cancelled");

  const entriesByTaskId = new Map<string, { duration_seconds: number | null; final_duration_seconds: number | null; started_at: string }[]>();
  for (const e of allEntries ?? []) {
    const list = entriesByTaskId.get(e.task_id as string) ?? [];
    list.push(e);
    entriesByTaskId.set(e.task_id as string, list);
  }

  const byUser = visibleLinks.map((link) => {
    const entries = entriesByTaskId.get(link.id as string) ?? [];
    const seconds = entries.reduce((sum, e) => sum + (e.final_duration_seconds ?? e.duration_seconds ?? 0), 0);
    const lastSessionAt = entries.reduce<string | null>((max, e) => (!max || e.started_at > max ? e.started_at : max), null);
    const ownerRef = Array.isArray(link.owner) ? link.owner[0] : link.owner;
    return { userId: link.owner_user_id as string, name: ownerRef?.full_name || ownerRef?.email || "Membre", seconds, lastSessionAt };
  });

  return { totalSeconds: byUser.reduce((sum, u) => sum + u.seconds, 0), byUser };
}

/** Version en lot de getSourceTimeSummary (total uniquement, pas de détail par personne) pour une liste de tâches. */
export async function getSourceTotalSecondsForSources(sourceType: ProductivitySourceType, sourceIds: string[]) {
  if (sourceIds.length === 0) return new Map<string, number>();
  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: links } = await supabase
    .from("productivity_tasks")
    .select("id, linked_entity_id")
    .eq("workspace_id", workspace.id)
    .eq("linked_entity_type", sourceType)
    .in("linked_entity_id", sourceIds);
  const map = new Map<string, number>();
  if (!links || links.length === 0) return map;

  const { data: entries } = await supabase
    .from("productivity_time_entries")
    .select("task_id, duration_seconds, final_duration_seconds, status")
    .in(
      "task_id",
      links.map((l) => l.id)
    )
    .neq("status", "cancelled");

  const secondsByTaskId = new Map<string, number>();
  for (const e of entries ?? []) {
    secondsByTaskId.set(e.task_id, (secondsByTaskId.get(e.task_id) ?? 0) + (e.final_duration_seconds ?? e.duration_seconds ?? 0));
  }
  for (const link of links) {
    const seconds = secondsByTaskId.get(link.id) ?? 0;
    if (seconds > 0) map.set(link.linked_entity_id as string, (map.get(link.linked_entity_id as string) ?? 0) + seconds);
  }
  return map;
}

/**
 * Finalisation croisée (cf. section 15) : ne termine JAMAIS la tâche source
 * automatiquement — uniquement sur confirmation explicite de l'utilisateur.
 */
export async function finalizeSourceTask(formData: FormData) {
  const sourceType = String(formData.get("sourceType") ?? "") as ProductivitySourceType;
  const sourceId = String(formData.get("sourceId") ?? "");
  if (!sourceType || !sourceId) return { error: "Requête invalide." };

  const { supabase } = await requireActiveWorkspace();
  const table = sourceType === "internal_task" ? "internal_tasks" : "client_project_tasks";
  const { error } = await supabase.from(table).update({ status: "done", completed_at: new Date().toISOString() }).eq("id", sourceId);
  if (error) return { error: error.message };

  revalidatePath("/projets-internes");
  revalidatePath("/projets-clients");
  return { success: true };
}
