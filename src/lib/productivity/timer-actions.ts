"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getBoardAccess } from "./access";
import { getBoardById, getOpenPause } from "./queries";

function revalidateProductivity() {
  revalidatePath("/productivity");
  revalidatePath("/productivity/equipe");
  revalidatePath("/productivity/termine");
}

async function logAudit(
  supabase: SupabaseClient,
  workspaceId: string,
  timeEntryId: string,
  actorUserId: string,
  action: string,
  oldValue: unknown,
  newValue: unknown,
  reason?: string
) {
  await supabase.from("productivity_time_entry_audit_logs").insert({
    workspace_id: workspaceId,
    time_entry_id: timeEntryId,
    actor_user_id: actorUserId,
    action,
    old_value: oldValue,
    new_value: newValue,
    reason: reason ?? null,
  });
}

/** Calcule la durée réelle = (fin - début) - somme des pauses fermées, jamais négative. */
function computeDuration(startedAtMs: number, endedAtMs: number, pausedSeconds: number): number {
  return Math.max(0, Math.round((endedAtMs - startedAtMs) / 1000) - pausedSeconds);
}

async function requireTaskTimerAccess(supabase: SupabaseClient, workspaceId: string, userId: string, taskId: string) {
  const { data: task } = await supabase.from("productivity_tasks").select("id, workspace_id, board_id, owner_user_id, status").eq("id", taskId).maybeSingle();
  if (!task || task.workspace_id !== workspaceId) return { error: "Tâche introuvable." } as const;
  if (task.status === "done" || task.status === "cancelled") {
    return { error: "Cette tâche est terminée — rouvre-la avant de lancer un timer." } as const;
  }
  if (task.owner_user_id !== userId) {
    const board = await getBoardById(supabase, task.board_id as string);
    if (!board) return { error: "Table introuvable." } as const;
    const access = await getBoardAccess(supabase, workspaceId, userId, board);
    if (!access.canView) return { error: "Tu n'as pas accès à cette tâche." } as const;
  }
  return { task } as const;
}

export async function startTimer(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  if (!taskId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireTaskTimerAccess(supabase, workspace.id, user.id, taskId);
  if ("error" in check) return check;

  const { data: existing } = await supabase
    .from("productivity_time_entries")
    .select("id, task:productivity_tasks(title)")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .in("status", ["active", "paused"])
    .maybeSingle();
  if (existing) {
    const task = Array.isArray(existing.task) ? existing.task[0] : existing.task;
    return { error: `Un timer est déjà actif sur « ${(task as { title: string } | null)?.title ?? "une autre tâche"} ». Arrête-le d'abord.`, conflict: true };
  }

  const { error } = await supabase.from("productivity_time_entries").insert({
    workspace_id: workspace.id,
    task_id: taskId,
    user_id: user.id,
    entry_type: "timer",
    status: "active",
  });
  if (error) {
    if (error.code === "23505") return { error: "Un timer est déjà actif — recharge la page.", conflict: true };
    return { error: error.message };
  }

  await supabase.from("productivity_tasks").update({ status: "in_progress" }).eq("id", taskId).in("status", ["todo"]);

  revalidateProductivity();
  return { success: true };
}

export async function pauseTimer(formData: FormData) {
  const entryId = String(formData.get("entryId") ?? "");
  if (!entryId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: entry } = await supabase.from("productivity_time_entries").select("*").eq("id", entryId).eq("user_id", user.id).maybeSingle();
  if (!entry || entry.workspace_id !== workspace.id) return { error: "Session introuvable." };
  if (entry.status !== "active") return { error: "Ce timer n'est pas actif." };

  const { error } = await supabase.from("productivity_time_entries").update({ status: "paused" }).eq("id", entryId);
  if (error) return { error: error.message };

  await supabase.from("productivity_time_entry_pauses").insert({ workspace_id: workspace.id, time_entry_id: entryId });

  revalidateProductivity();
  return { success: true };
}

export async function resumeTimer(formData: FormData) {
  const entryId = String(formData.get("entryId") ?? "");
  if (!entryId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: entry } = await supabase.from("productivity_time_entries").select("*").eq("id", entryId).eq("user_id", user.id).maybeSingle();
  if (!entry || entry.workspace_id !== workspace.id) return { error: "Session introuvable." };
  if (entry.status !== "paused") return { error: "Ce timer n'est pas en pause." };

  const openPause = await getOpenPause(supabase, entryId);
  if (openPause) {
    const durationSeconds = Math.round((Date.now() - new Date(openPause.paused_at as string).getTime()) / 1000);
    await supabase.from("productivity_time_entry_pauses").update({ resumed_at: new Date().toISOString(), duration_seconds: durationSeconds }).eq("id", openPause.id as string);
  }

  const { error } = await supabase.from("productivity_time_entries").update({ status: "active" }).eq("id", entryId);
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

async function totalPausedSeconds(supabase: SupabaseClient, entryId: string): Promise<number> {
  const { data } = await supabase.from("productivity_time_entry_pauses").select("duration_seconds").eq("time_entry_id", entryId);
  return (data ?? []).reduce((sum, p) => sum + ((p.duration_seconds as number | null) ?? 0), 0);
}

export async function stopTimer(formData: FormData) {
  const entryId = String(formData.get("entryId") ?? "");
  if (!entryId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: entry } = await supabase.from("productivity_time_entries").select("*").eq("id", entryId).eq("user_id", user.id).maybeSingle();
  if (!entry || entry.workspace_id !== workspace.id) return { error: "Session introuvable." };
  if (entry.status !== "active" && entry.status !== "paused") return { error: "Cette session n'est plus active." };

  const openPause = await getOpenPause(supabase, entryId);
  const now = new Date();
  if (openPause) {
    const durationSeconds = Math.round((now.getTime() - new Date(openPause.paused_at as string).getTime()) / 1000);
    await supabase.from("productivity_time_entry_pauses").update({ resumed_at: now.toISOString(), duration_seconds: durationSeconds }).eq("id", openPause.id as string);
  }

  const pausedTotal = await totalPausedSeconds(supabase, entryId);
  const duration = computeDuration(new Date(entry.started_at as string).getTime(), now.getTime(), pausedTotal);

  const { error } = await supabase
    .from("productivity_time_entries")
    .update({ status: "completed", stopped_at: now.toISOString(), duration_seconds: duration })
    .eq("id", entryId);
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true, durationSeconds: duration };
}

export async function cancelTimer(formData: FormData) {
  const entryId = String(formData.get("entryId") ?? "");
  const mode = String(formData.get("mode") ?? "keep_cancelled") as "delete" | "keep_cancelled" | "convert_manual";
  if (!entryId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: entry } = await supabase.from("productivity_time_entries").select("*").eq("id", entryId).eq("user_id", user.id).maybeSingle();
  if (!entry || entry.workspace_id !== workspace.id) return { error: "Session introuvable." };

  if (mode === "delete") {
    await supabase.from("productivity_time_entry_pauses").delete().eq("time_entry_id", entryId);
    const { error } = await supabase.from("productivity_time_entries").delete().eq("id", entryId);
    if (error) return { error: error.message };
    revalidateProductivity();
    return { success: true };
  }

  const pausedTotal = await totalPausedSeconds(supabase, entryId);
  const duration = computeDuration(new Date(entry.started_at as string).getTime(), Date.now(), pausedTotal);

  const values =
    mode === "convert_manual"
      ? { status: "completed" as const, entry_type: "manual" as const, stopped_at: new Date().toISOString(), duration_seconds: duration }
      : { status: "cancelled" as const, stopped_at: new Date().toISOString(), duration_seconds: duration };

  const { error } = await supabase.from("productivity_time_entries").update(values).eq("id", entryId);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, entryId, user.id, mode === "convert_manual" ? "converted_to_manual" : "cancelled", entry, values);

  revalidateProductivity();
  return { success: true };
}

export async function addManualTime(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const date = String(formData.get("date") ?? "");
  const minutes = Number(formData.get("minutes") ?? 0);
  if (!taskId || !date || !minutes || minutes <= 0) return { error: "Tâche, date et durée sont requises." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireTaskTimerAccess(supabase, workspace.id, user.id, taskId);
  if ("error" in check) return check;

  const startedAt = new Date(`${date}T09:00:00`);
  const stoppedAt = new Date(startedAt.getTime() + minutes * 60 * 1000);

  const { error } = await supabase.from("productivity_time_entries").insert({
    workspace_id: workspace.id,
    task_id: taskId,
    user_id: user.id,
    entry_type: "manual",
    status: "completed",
    started_at: startedAt.toISOString(),
    stopped_at: stoppedAt.toISOString(),
    duration_seconds: minutes * 60,
    note: String(formData.get("note") ?? "").trim() || null,
  });
  if (error) return { error: error.message };

  revalidateProductivity();
  return { success: true };
}

export async function correctTimeEntry(formData: FormData) {
  const entryId = String(formData.get("entryId") ?? "");
  const minutes = Number(formData.get("minutes") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim();
  if (!entryId || !minutes || minutes <= 0) return { error: "Durée requise." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: entry } = await supabase.from("productivity_time_entries").select("*").eq("id", entryId).maybeSingle();
  if (!entry || entry.workspace_id !== workspace.id) return { error: "Session introuvable." };
  if (entry.user_id !== user.id) return { error: "Tu ne peux corriger que tes propres sessions." };

  const oldValue = { duration_seconds: entry.duration_seconds };
  const newValue = { duration_seconds: minutes * 60 };

  const { error } = await supabase
    .from("productivity_time_entries")
    .update({ duration_seconds: minutes * 60, entry_type: "correction" })
    .eq("id", entryId);
  if (error) return { error: error.message };

  await logAudit(supabase, workspace.id, entryId, user.id, "duration_corrected", oldValue, newValue, reason || undefined);

  revalidateProductivity();
  return { success: true };
}
