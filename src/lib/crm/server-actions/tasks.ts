"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { logActivity } from "@/lib/crm/activity";

function revalidateAll() {
  revalidatePath("/crm/affaires");
  revalidatePath("/crm/prospects");
  revalidatePath("/mon-travail/commercial");
}

async function logForTask(
  supabase: SupabaseClient,
  actorId: string | null,
  dealId: string | null,
  prospectId: string | null,
  type: string,
  payload: Record<string, unknown>
) {
  if (dealId) {
    await logActivity(supabase, { entityType: "deal", entityId: dealId, actorId, type, payload });
  }
  if (prospectId) {
    await logActivity(supabase, {
      entityType: "prospect",
      entityId: prospectId,
      actorId,
      type,
      payload,
    });
  }
}

// Une tâche référence une affaire et/ou un prospect : chacun doit appartenir
// au workspace actif avant l'écriture — un id ne suffit jamais à lui seul.
async function linkedEntitiesBelongToWorkspace(
  supabase: SupabaseClient,
  dealId: string | null,
  prospectId: string | null,
  workspaceId: string
) {
  if (dealId) {
    const { data } = await supabase
      .from("deals")
      .select("id")
      .eq("id", dealId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!data) return false;
  }
  if (prospectId) {
    const { data } = await supabase
      .from("prospects")
      .select("id")
      .eq("id", prospectId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!data) return false;
  }
  return true;
}

function taskFieldsFromForm(formData: FormData) {
  return {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    type: String(formData.get("type") ?? "other"),
    assignee_id: String(formData.get("assigneeId") ?? "") || null,
    priority: String(formData.get("priority") ?? "normal"),
    due_date: String(formData.get("dueDate") ?? "") || null,
    due_time: String(formData.get("dueTime") ?? "") || null,
    reminder: String(formData.get("reminder") ?? "none"),
    deal_id: String(formData.get("dealId") ?? "") || null,
    prospect_id: String(formData.get("prospectId") ?? "") || null,
  };
}

export async function createTask(formData: FormData) {
  const fields = taskFieldsFromForm(formData);
  if (!fields.title || !fields.assignee_id) {
    return { error: "Titre et responsable sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "task.create");
  if (denied) return { error: denied };
  if (!(await linkedEntitiesBelongToWorkspace(supabase, fields.deal_id, fields.prospect_id, workspace.id))) {
    return { error: "Affaire ou prospect introuvable." };
  }

  const { error } = await supabase.from("tasks").insert({
    ...fields,
    created_by: user.id,
    workspace_id: workspace.id,
  });

  if (error) return { error: error.message };

  await logForTask(supabase, user.id, fields.deal_id, fields.prospect_id, "task_created", {
    title: fields.title,
  });

  revalidateAll();
  return { success: true };
}

export async function updateTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = taskFieldsFromForm(formData);
  if (!id || !fields.title || !fields.assignee_id) {
    return { error: "Titre et responsable sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "task.update");
  if (denied) return { error: denied };
  if (!(await linkedEntitiesBelongToWorkspace(supabase, fields.deal_id, fields.prospect_id, workspace.id))) {
    return { error: "Affaire ou prospect introuvable." };
  }

  const { error } = await supabase
    .from("tasks")
    .update(fields)
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logForTask(supabase, user.id, fields.deal_id, fields.prospect_id, "task_updated", {
    title: fields.title,
  });

  revalidateAll();
  return { success: true };
}

export async function completeTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "task.status.update");
  if (denied) return { error: denied };

  const { data: task, error } = await supabase
    .from("tasks")
    .update({ status: "done", completed_at: new Date().toISOString(), completed_by: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .select("title, deal_id, prospect_id")
    .single();

  if (error) return { error: error.message };

  await logForTask(supabase, user.id, task.deal_id, task.prospect_id, "task_completed", {
    title: task.title,
  });

  revalidateAll();
  return { success: true };
}

export async function cancelTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "task.status.update");
  if (denied) return { error: denied };

  const { data: task, error } = await supabase
    .from("tasks")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .select("title, deal_id, prospect_id")
    .single();

  if (error) return { error: error.message };

  await logForTask(supabase, user.id, task.deal_id, task.prospect_id, "task_cancelled", {
    title: task.title,
  });

  revalidateAll();
  return { success: true };
}

export async function rescheduleTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dueDate = String(formData.get("dueDate") ?? "");
  if (!id || !dueDate) return { error: "Date invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "task.update");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("tasks")
    .update({ due_date: dueDate })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function deleteTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "task.delete");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("tasks")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
