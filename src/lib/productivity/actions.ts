"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getBoardAccess } from "./access";
import { getBoardById, getTaskClosureSummary, getTimeEntriesForTask } from "./queries";
import { syncTaskCalendarEvent } from "./calendar-sync";
import type { BoardVisibility, TaskPriority, TaskStatus } from "./types";

// Best-effort : reflète l'état courant de la tâche dans le calendrier
// (Productivity → Calendrier, §7). Ne doit jamais faire échouer la mutation
// principale — une erreur de synchro est avalée plutôt que remontée.
async function syncCalendarForTask(supabase: SupabaseClient, workspaceId: string, taskId: string) {
  try {
    const { data: task } = await supabase
      .from("productivity_tasks")
      .select("id, title, owner_user_id, status, planned_date, planned_time, estimated_minutes, calendar_sync_enabled, archived_at")
      .eq("id", taskId)
      .maybeSingle();
    if (!task) return;
    await syncTaskCalendarEvent(supabase, workspaceId, {
      id: task.id as string,
      title: task.title as string,
      owner_user_id: task.owner_user_id as string,
      status: task.archived_at ? "cancelled" : (task.status as string),
      planned_date: task.planned_date as string | null,
      planned_time: task.planned_time as string | null,
      estimated_minutes: task.estimated_minutes as number | null,
      calendar_sync_enabled: task.calendar_sync_enabled as boolean,
    });
  } catch {
    // silencieux — la tâche reste correcte même si le reflet calendrier échoue
  }
}

function revalidateProductivity() {
  revalidatePath("/productivity");
  revalidatePath("/productivity/equipe");
  revalidatePath("/productivity/termine");
  revalidatePath("/calendrier");
}

async function requireEditableBoard(supabase: SupabaseClient, workspaceId: string, userId: string, boardId: string, needCreateOnly = false) {
  const board = await getBoardById(supabase, boardId);
  if (!board || board.workspace_id !== workspaceId) return { error: "Table introuvable." } as const;
  const access = await getBoardAccess(supabase, workspaceId, userId, board);
  const allowed = needCreateOnly ? access.canCreateTask : access.canEdit;
  if (!allowed) return { error: "Tu n'as pas l'autorisation de modifier cette table." } as const;
  return { board } as const;
}

export async function createQuickTask(formData: FormData) {
  const boardId = String(formData.get("boardId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!boardId || !title) return { error: "Titre requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId, true);
  if ("error" in check) return check;

  const { data: last } = await supabase
    .from("productivity_tasks")
    .select("position")
    .eq("board_id", boardId)
    .is("parent_task_id", null)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("productivity_tasks").insert({
    workspace_id: workspace.id,
    board_id: boardId,
    owner_user_id: check.board.owner_user_id,
    created_by_user_id: user.id,
    title,
    position: (last?.position ?? 0) + 1,
  });
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function createTask(formData: FormData) {
  const boardId = String(formData.get("boardId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!boardId || !title) return { error: "Titre requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId, true);
  if ("error" in check) return check;

  const values: Record<string, unknown> = {
    workspace_id: workspace.id,
    board_id: boardId,
    owner_user_id: check.board.owner_user_id,
    created_by_user_id: user.id,
    title,
    description: String(formData.get("description") ?? "").trim() || null,
    priority: String(formData.get("priority") ?? "normal"),
    planned_date: String(formData.get("plannedDate") ?? "") || null,
    planned_time: String(formData.get("plannedTime") ?? "") || null,
    due_date: String(formData.get("dueDate") ?? "") || null,
    estimated_minutes: formData.get("estimatedMinutes") ? Number(formData.get("estimatedMinutes")) : null,
    category_id: String(formData.get("categoryId") ?? "") || null,
    notes: String(formData.get("notes") ?? "").trim() || null,
    calendar_sync_enabled: formData.get("calendarSyncEnabled") === "true",
  };

  const { data, error } = await supabase.from("productivity_tasks").insert(values).select("id").single();
  if (error) return { error: error.message };

  await syncCalendarForTask(supabase, workspace.id, data.id as string);
  revalidateProductivity();
  return { success: true, taskId: data.id as string };
}

export async function createSubtask(formData: FormData) {
  const parentTaskId = String(formData.get("parentTaskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!parentTaskId || !boardId || !title) return { error: "Titre requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId, true);
  if ("error" in check) return check;

  const { error } = await supabase.from("productivity_tasks").insert({
    workspace_id: workspace.id,
    board_id: boardId,
    owner_user_id: check.board.owner_user_id,
    created_by_user_id: user.id,
    parent_task_id: parentTaskId,
    title,
  });
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function updateTask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  if (!taskId || !boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const values: Record<string, unknown> = {};
  const fields: Array<[string, string]> = [
    ["title", "title"],
    ["description", "description"],
    ["priority", "priority"],
    ["plannedDate", "planned_date"],
    ["plannedTime", "planned_time"],
    ["dueDate", "due_date"],
    ["categoryId", "category_id"],
    ["notes", "notes"],
  ];
  for (const [formKey, column] of fields) {
    if (formData.has(formKey)) {
      const raw = String(formData.get(formKey) ?? "").trim();
      values[column] = raw || null;
    }
  }
  if (formData.has("estimatedMinutes")) {
    const raw = formData.get("estimatedMinutes");
    values.estimated_minutes = raw ? Number(raw) : null;
  }
  if (formData.has("calendarSyncEnabled")) {
    values.calendar_sync_enabled = formData.get("calendarSyncEnabled") === "true";
  }

  const { error } = await supabase.from("productivity_tasks").update(values).eq("id", taskId);
  if (error) return { error: error.message };

  await syncCalendarForTask(supabase, workspace.id, taskId);
  revalidateProductivity();
  return { success: true };
}

export async function setTaskStatus(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  const status = String(formData.get("status") ?? "") as TaskStatus;
  if (!taskId || !boardId || !status) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const values: Record<string, unknown> = { status, completed_at: status === "done" ? new Date().toISOString() : null };
  const { error } = await supabase.from("productivity_tasks").update(values).eq("id", taskId);
  if (error) return { error: error.message };

  // Terminer une tâche arrête son timer actif éventuel (cf. section 9).
  if (status === "done") {
    const { data: active } = await supabase
      .from("productivity_time_entries")
      .select("id, started_at")
      .eq("task_id", taskId)
      .in("status", ["active", "paused"])
      .maybeSingle();
    if (active) {
      const startedAt = new Date(active.started_at as string).getTime();
      const duration = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      await supabase.from("productivity_time_entries").update({ status: "completed", stopped_at: new Date().toISOString(), duration_seconds: duration }).eq("id", active.id as string);
    }
  }

  await syncCalendarForTask(supabase, workspace.id, taskId);
  revalidateProductivity();
  return { success: true };
}

export async function setTaskPriority(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  const priority = String(formData.get("priority") ?? "") as TaskPriority;
  if (!taskId || !boardId || !priority) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const { error } = await supabase.from("productivity_tasks").update({ priority }).eq("id", taskId);
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function moveTaskDate(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  const plannedDate = String(formData.get("plannedDate") ?? "") || null;
  if (!taskId || !boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const { error } = await supabase.from("productivity_tasks").update({ planned_date: plannedDate }).eq("id", taskId);
  if (error) return { error: error.message };

  await syncCalendarForTask(supabase, workspace.id, taskId);
  revalidateProductivity();
  return { success: true };
}

export async function archiveTask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  if (!taskId || !boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const { error } = await supabase.from("productivity_tasks").update({ archived_at: new Date().toISOString() }).eq("id", taskId);
  if (error) return { error: error.message };

  await syncCalendarForTask(supabase, workspace.id, taskId);
  revalidateProductivity();
  return { success: true };
}

export async function createCategory(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Nom requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: last } = await supabase
    .from("productivity_categories")
    .select("position")
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { error } = await supabase.from("productivity_categories").insert({
    workspace_id: workspace.id,
    owner_user_id: user.id,
    name,
    position: (last?.position ?? 0) + 1,
  });
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function updateBoardVisibility(formData: FormData) {
  const visibility = String(formData.get("visibility") ?? "") as BoardVisibility;
  if (!visibility) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("productivity_boards")
    .update({ visibility })
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id);
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function grantBoardAccess(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  const permission = String(formData.get("permission") ?? "view");
  if (!userId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: myBoard } = await supabase
    .from("productivity_boards")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id)
    .single();
  if (!myBoard) return { error: "Table introuvable." };

  const { error } = await supabase.from("productivity_board_permissions").upsert(
    {
      workspace_id: workspace.id,
      board_id: myBoard.id as string,
      user_id: userId,
      permission,
      granted_by_user_id: user.id,
    },
    { onConflict: "board_id,user_id,permission" }
  );
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function getTaskClosureSummaryAction(taskId: string) {
  const { supabase } = await requireActiveWorkspace();
  return getTaskClosureSummary(supabase, taskId);
}

/**
 * Clôture d'une tâche avec récapitulatif de temps (cf. section 10-14 du prompt).
 * Contrairement à setTaskStatus("done"), stoppe le timer, calcule le temps
 * réel des sessions, permet un temps final ajusté avec raison historisée,
 * et gère les sous-tâches encore ouvertes selon le choix de l'utilisateur.
 */
export async function closeTask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  const finalSecondsRaw = formData.get("finalSeconds");
  const reason = String(formData.get("reason") ?? "").trim() || null;
  const cascadeSubtasks = String(formData.get("cascadeSubtasks") ?? "") === "true";
  if (!taskId || !boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const { data: task } = await supabase.from("productivity_tasks").select("estimated_minutes").eq("id", taskId).maybeSingle();

  // Stoppe toute session active/en pause pour figer le temps calculé.
  const { data: active } = await supabase
    .from("productivity_time_entries")
    .select("id, started_at")
    .eq("task_id", taskId)
    .in("status", ["active", "paused"])
    .maybeSingle();
  if (active) {
    const pausedTotal = await totalPausedSecondsForEntry(supabase, active.id as string);
    const duration = Math.max(0, Math.round((Date.now() - new Date(active.started_at as string).getTime()) / 1000) - pausedTotal);
    await supabase.from("productivity_time_entries").update({ status: "completed", stopped_at: new Date().toISOString(), duration_seconds: duration }).eq("id", active.id as string);
  }

  const entries = await getTimeEntriesForTask(supabase, taskId);
  const calculatedSeconds = entries.filter((e) => e.status === "completed").reduce((sum, e) => sum + (e.duration_seconds ?? 0), 0);
  const finalSeconds = finalSecondsRaw !== null && finalSecondsRaw !== "" ? Math.max(0, Number(finalSecondsRaw)) : calculatedSeconds;

  const { data: subtasks } = await supabase.from("productivity_tasks").select("id, status").eq("parent_task_id", taskId);
  const openSubtasks = (subtasks ?? []).filter((s) => s.status !== "done" && s.status !== "cancelled");

  if (finalSeconds !== calculatedSeconds) {
    // Marque la dernière session comme "correction" pour refléter l'ajustement retenu.
    const lastEntry = entries.find((e) => e.status === "completed");
    if (lastEntry) {
      await supabase
        .from("productivity_time_entries")
        .update({ final_duration_seconds: finalSeconds, adjustment_reason: reason, entry_type: "correction" })
        .eq("id", lastEntry.id);
    }
  }

  await supabase.from("productivity_task_closures").insert({
    workspace_id: workspace.id,
    task_id: taskId,
    closed_by_user_id: user.id,
    estimated_seconds: task?.estimated_minutes != null ? task.estimated_minutes * 60 : null,
    calculated_seconds: calculatedSeconds,
    final_seconds: finalSeconds,
    adjustment_reason: finalSeconds !== calculatedSeconds ? reason : null,
    open_subtasks_count: openSubtasks.length,
  });

  const { error } = await supabase
    .from("productivity_tasks")
    .update({ status: "done", completed_at: new Date().toISOString(), final_actual_seconds: finalSeconds })
    .eq("id", taskId);
  if (error) return { error: error.message };

  if (cascadeSubtasks && openSubtasks.length > 0) {
    await supabase
      .from("productivity_tasks")
      .update({ status: "done", completed_at: new Date().toISOString() })
      .in("id", openSubtasks.map((s) => s.id as string));
  }

  await syncCalendarForTask(supabase, workspace.id, taskId);
  revalidateProductivity();
  return { success: true, openSubtasksCount: cascadeSubtasks ? 0 : openSubtasks.length };
}

async function totalPausedSecondsForEntry(supabase: SupabaseClient, entryId: string): Promise<number> {
  const { data } = await supabase.from("productivity_time_entry_pauses").select("duration_seconds").eq("time_entry_id", entryId);
  return (data ?? []).reduce((sum, p) => sum + ((p.duration_seconds as number | null) ?? 0), 0);
}

/** Réouverture d'une tâche terminée (cf. section 14) — conserve le temps déjà enregistré et l'historique de clôture. */
export async function reopenTask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const boardId = String(formData.get("boardId") ?? "");
  if (!taskId || !boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireEditableBoard(supabase, workspace.id, user.id, boardId);
  if ("error" in check) return check;

  const { error } = await supabase.from("productivity_tasks").update({ status: "todo", completed_at: null }).eq("id", taskId);
  if (error) return { error: error.message };

  const { data: lastClosure } = await supabase
    .from("productivity_task_closures")
    .select("id")
    .eq("task_id", taskId)
    .is("reopened_at", null)
    .order("closed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastClosure) {
    await supabase.from("productivity_task_closures").update({ reopened_at: new Date().toISOString() }).eq("id", lastClosure.id as string);
  }

  await syncCalendarForTask(supabase, workspace.id, taskId);
  revalidateProductivity();
  return { success: true };
}

export async function pinBoard(formData: FormData) {
  const boardId = String(formData.get("boardId") ?? "");
  if (!boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("productivity_board_pins")
    .upsert({ workspace_id: workspace.id, user_id: user.id, board_id: boardId }, { onConflict: "workspace_id,user_id,board_id" });
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function unpinBoard(formData: FormData) {
  const boardId = String(formData.get("boardId") ?? "");
  if (!boardId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase.from("productivity_board_pins").delete().eq("workspace_id", workspace.id).eq("user_id", user.id).eq("board_id", boardId);
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function revokeBoardAccess(formData: FormData) {
  const userId = String(formData.get("userId") ?? "");
  if (!userId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: myBoard } = await supabase
    .from("productivity_boards")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id)
    .single();
  if (!myBoard) return { error: "Table introuvable." };

  const { error } = await supabase.from("productivity_board_permissions").delete().eq("board_id", myBoard.id as string).eq("user_id", userId);
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}
