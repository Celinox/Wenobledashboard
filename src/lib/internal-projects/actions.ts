"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { isMissingTableError } from "@/lib/supabase/errors";
import { validateReparent } from "@/lib/task-hierarchy/reparent";
import type { ConfidentialityLevel, Priority, ProjectMemberRole, ProjectStatus, TaskStatus } from "./types";

// Plafond de profondeur des tâches internes : Tâche → Sous-tâche (2 niveaux), pas de sections.
const INTERNAL_TASK_MAX_DEPTH = 1;

function revalidateAll(projectId?: string) {
  revalidatePath("/projets-internes");
  revalidatePath("/projets-internes/projets");
  revalidatePath("/mon-travail/interne");
  revalidatePath("/projets-internes/equipe");
  if (projectId) revalidatePath(`/projets-internes/projets/${projectId}`);
}

// Un utilisateur (DRI, contributeur, assigné...) n'est jamais pris pour
// argent comptant sans revérifier qu'il appartient bien au workspace actif
// (même règle que partout ailleurs dans l'app).
async function isActiveWorkspaceMember(supabase: SupabaseClient, userId: string, workspaceId: string) {
  const { data } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .maybeSingle();
  return Boolean(data);
}

async function projectBelongsToWorkspace(supabase: SupabaseClient, projectId: string, workspaceId: string) {
  const { data } = await supabase
    .from("internal_projects")
    .select("id")
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

async function logActivity(
  supabase: SupabaseClient,
  params: {
    workspaceId: string;
    projectId: string | null;
    entityType: "project" | "task";
    entityId: string;
    eventType: string;
    userId: string;
    oldValue?: string | null;
    newValue?: string | null;
  }
) {
  await supabase.from("internal_activity_logs").insert({
    workspace_id: params.workspaceId,
    project_id: params.projectId,
    entity_type: params.entityType,
    entity_id: params.entityId,
    event_type: params.eventType,
    user_id: params.userId,
    old_value: params.oldValue ?? null,
    new_value: params.newValue ?? null,
  });
}

// Les <Select> ne supportent pas une value="" (sentinel non ambiguë requise) :
// "none"/"" représentent tous deux "aucune sélection" côté formulaire.
function nullableSelect(value: FormDataEntryValue | null) {
  const str = String(value ?? "").trim();
  return !str || str === "none" ? null : str;
}

function projectFieldsFromForm(formData: FormData) {
  const startDate = String(formData.get("startDate") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  return {
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    objective: String(formData.get("objective") ?? "").trim() || null,
    expected_outcome: String(formData.get("expectedOutcome") ?? "").trim() || null,
    priority: String(formData.get("priority") ?? "normal") as Priority,
    dri_user_id: String(formData.get("driUserId") ?? ""),
    backup_dri_user_id: nullableSelect(formData.get("backupDriUserId")),
    start_date: startDate || null,
    due_date: dueDate || null,
    confidentiality_level: (String(formData.get("confidentialityLevel") ?? "standard") as ConfidentialityLevel),
  };
}

export async function createInternalProject(formData: FormData) {
  const fields = projectFieldsFromForm(formData);
  if (!fields.name || !fields.dri_user_id) {
    return { error: "Le nom du projet et le DRI sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (!(await isActiveWorkspaceMember(supabase, fields.dri_user_id, workspace.id))) {
    return { error: "Le DRI sélectionné n'appartient pas à ce workspace." };
  }
  if (fields.backup_dri_user_id && !(await isActiveWorkspaceMember(supabase, fields.backup_dri_user_id, workspace.id))) {
    return { error: "Le DRI suppléant sélectionné n'appartient pas à ce workspace." };
  }

  const { data: project, error } = await supabase
    .from("internal_projects")
    .insert({
      ...fields,
      status: "to_start" as ProjectStatus,
      workspace_id: workspace.id,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets internes nécessite la migration de base de données 0017." };
    }
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: project.id,
    entityType: "project",
    entityId: project.id,
    eventType: "project_created",
    userId: user.id,
  });

  revalidateAll();
  return { success: true, projectId: project.id as string };
}

export async function updateInternalProject(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = projectFieldsFromForm(formData);
  if (!id || !fields.name || !fields.dri_user_id) {
    return { error: "Le nom du projet et le DRI sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("internal_projects")
    .select("dri_user_id, due_date")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Projet introuvable." };

  if (!(await isActiveWorkspaceMember(supabase, fields.dri_user_id, workspace.id))) {
    return { error: "Le DRI sélectionné n'appartient pas à ce workspace." };
  }
  if (fields.backup_dri_user_id && !(await isActiveWorkspaceMember(supabase, fields.backup_dri_user_id, workspace.id))) {
    return { error: "Le DRI suppléant sélectionné n'appartient pas à ce workspace." };
  }

  const { error } = await supabase
    .from("internal_projects")
    .update({ ...fields, updated_by: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  if (before.dri_user_id !== fields.dri_user_id) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId: id,
      entityType: "project",
      entityId: id,
      eventType: "dri_changed",
      userId: user.id,
      oldValue: before.dri_user_id,
      newValue: fields.dri_user_id,
    });
  }
  if (before.due_date !== fields.due_date) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId: id,
      entityType: "project",
      entityId: id,
      eventType: "due_date_changed",
      userId: user.id,
      oldValue: before.due_date,
      newValue: fields.due_date,
    });
  }

  revalidateAll(id);
  return { success: true };
}

const ALLOWED_STATUSES: ProjectStatus[] = [
  "draft",
  "to_start",
  "in_progress",
  "at_risk",
  "blocked",
  "on_hold",
  "done",
  "abandoned",
  "archived",
];

export async function setInternalProjectStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as ProjectStatus;
  if (!id || !ALLOWED_STATUSES.includes(status)) return { error: "Statut invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("internal_projects")
    .select("status")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Projet introuvable." };

  const patch: Record<string, unknown> = { status, updated_by: user.id };
  if (status === "done") patch.completed_at = new Date().toISOString();
  if (status === "archived") patch.archived_at = new Date().toISOString();

  const { error } = await supabase.from("internal_projects").update(patch).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: id,
    entityType: "project",
    entityId: id,
    eventType: "status_changed",
    userId: user.id,
    oldValue: before.status,
    newValue: status,
  });

  revalidateAll(id);
  return { success: true };
}

export async function addProjectMember(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const role = String(formData.get("role") ?? "contributor") as ProjectMemberRole;
  if (!projectId || !userId || !["contributor", "observer"].includes(role)) {
    return { error: "Membre invalide." };
  }

  const { supabase, workspace } = await requireActiveWorkspace();
  if (!(await projectBelongsToWorkspace(supabase, projectId, workspace.id))) {
    return { error: "Projet introuvable." };
  }
  if (!(await isActiveWorkspaceMember(supabase, userId, workspace.id))) {
    return { error: "Ce membre n'appartient pas à ce workspace." };
  }

  const { error } = await supabase
    .from("internal_project_members")
    .insert({ project_id: projectId, user_id: userId, role, workspace_id: workspace.id });
  if (error) {
    if (error.code === "23505") return { error: "Ce membre est déjà associé au projet." };
    return { error: error.message };
  }

  revalidateAll(projectId);
  return { success: true };
}

export async function removeProjectMember(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id || !projectId) return { error: "Membre invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("internal_project_members")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

function taskFieldsFromForm(formData: FormData) {
  const startDate = String(formData.get("startDate") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  const effort = String(formData.get("effortEstimate") ?? "").trim();
  return {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    priority: String(formData.get("priority") ?? "normal") as Priority,
    assignee_user_id: nullableSelect(formData.get("assigneeUserId")),
    project_id: nullableSelect(formData.get("projectId")),
    parent_task_id: nullableSelect(formData.get("parentTaskId")),
    start_date: startDate || null,
    due_date: dueDate || null,
    effort_estimate: effort ? Number(effort) : null,
  };
}

export async function createInternalTask(formData: FormData) {
  const fields = taskFieldsFromForm(formData);
  if (!fields.title) return { error: "Le titre est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (fields.project_id && !(await projectBelongsToWorkspace(supabase, fields.project_id, workspace.id))) {
    return { error: "Projet introuvable." };
  }
  if (fields.assignee_user_id && !(await isActiveWorkspaceMember(supabase, fields.assignee_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }
  if (fields.parent_task_id) {
    const { data: parent } = await supabase
      .from("internal_tasks")
      .select("id, parent_task_id")
      .eq("id", fields.parent_task_id)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!parent) return { error: "Tâche parente introuvable." };
    // Limite la profondeur à deux niveaux (Tâche → Sous-tâche).
    if (parent.parent_task_id) return { error: "Impossible de créer une sous-tâche d'une sous-tâche." };
  }

  const { data: task, error } = await supabase
    .from("internal_tasks")
    .insert({ ...fields, workspace_id: workspace.id, created_by: user.id })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets internes nécessite la migration de base de données 0017." };
    }
    return { error: error.message };
  }

  if (fields.project_id) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId: fields.project_id,
      entityType: "task",
      entityId: task.id,
      eventType: "task_created",
      userId: user.id,
      newValue: fields.title,
    });
  }

  revalidateAll(fields.project_id ?? undefined);
  return { success: true, taskId: task.id as string };
}

export async function updateInternalTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = taskFieldsFromForm(formData);
  if (!id || !fields.title) return { error: "Le titre est requis." };

  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: existing } = await supabase
    .from("internal_tasks")
    .select("id, project_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!existing) return { error: "Tâche introuvable." };

  if (fields.assignee_user_id && !(await isActiveWorkspaceMember(supabase, fields.assignee_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }

  const { error } = await supabase
    .from("internal_tasks")
    .update({
      title: fields.title,
      description: fields.description,
      priority: fields.priority,
      assignee_user_id: fields.assignee_user_id,
      start_date: fields.start_date,
      due_date: fields.due_date,
      effort_estimate: fields.effort_estimate,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(existing.project_id ?? undefined);
  return { success: true };
}

const ALLOWED_TASK_STATUSES: TaskStatus[] = [
  "todo",
  "in_progress",
  "in_review",
  "blocked",
  "on_hold",
  "done",
  "cancelled",
];

export async function setInternalTaskStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as TaskStatus;
  if (!id || !ALLOWED_TASK_STATUSES.includes(status)) return { error: "Statut invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("internal_tasks")
    .select("status, project_id, title")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Tâche introuvable." };

  const patch: Record<string, unknown> = { status };
  patch.completed_at = status === "done" ? new Date().toISOString() : null;

  const { error } = await supabase.from("internal_tasks").update(patch).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  if (before.project_id) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId: before.project_id,
      entityType: "task",
      entityId: id,
      eventType: status === "done" ? "task_completed" : "task_status_changed",
      userId: user.id,
      oldValue: before.status,
      newValue: status,
    });
  }

  revalidateAll(before.project_id ?? undefined);
  return { success: true };
}

// Report l'échéance officielle d'une tâche — jamais confondu avec la date
// personnelle de plan (section "Différencier échéance et plan personnel") :
// c'est une action distincte, volontaire, tracée dans l'activité du projet.
export async function rescheduleInternalTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dueDate = String(formData.get("dueDate") ?? "").trim() || null;
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("internal_tasks")
    .select("due_date, project_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Tâche introuvable." };

  const { error } = await supabase
    .from("internal_tasks")
    .update({ due_date: dueDate })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  if (before.project_id) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId: before.project_id,
      entityType: "task",
      entityId: id,
      eventType: "due_date_changed",
      userId: user.id,
      oldValue: before.due_date,
      newValue: dueDate,
    });
  }

  revalidateAll(before.project_id ?? undefined);
  return { success: true };
}

export async function setPersonalPlannedDate(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const date = String(formData.get("date") ?? "").trim() || null;
  if (!id) return { error: "Tâche invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("internal_tasks")
    .update({ personal_planned_date: date })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

/**
 * Convertit une tâche en sous-tâche d'une autre — via le moteur de hiérarchie
 * partagé (mêmes vérifications boucle/profondeur/cross-projet/cross-workspace
 * que projets-clients, cf. src/lib/task-hierarchy/reparent.ts).
 */
export async function convertInternalTaskToSubtask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const newParentId = String(formData.get("newParentId") ?? "");
  if (!taskId || !newParentId) return { error: "Requête invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const result = await validateReparent(supabase, "internal_tasks", {
    taskId,
    newParentId,
    workspaceId: workspace.id,
    maxDepth: INTERNAL_TASK_MAX_DEPTH,
  });
  if ("error" in result) return result;

  const { error } = await supabase.from("internal_tasks").update({ parent_task_id: newParentId }).eq("id", taskId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(result.task.project_id ?? undefined);
  return { success: true };
}

/** Remonte une sous-tâche d'un niveau (redevient une tâche de premier niveau). */
export async function promoteInternalTaskOneLevel(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  if (!taskId) return { error: "Tâche invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: task } = await supabase
    .from("internal_tasks")
    .select("id, project_id, parent_task_id")
    .eq("id", taskId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!task) return { error: "Tâche introuvable." };
  if (!task.parent_task_id) return { error: "Cette tâche est déjà au premier niveau." };

  const { error } = await supabase.from("internal_tasks").update({ parent_task_id: null }).eq("id", taskId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(task.project_id ?? undefined);
  return { success: true };
}
