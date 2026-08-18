"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { isMissingTableError } from "@/lib/supabase/errors";
import { validateReparent } from "@/lib/task-hierarchy/reparent";
import { syncTaskCalendarEvent } from "@/lib/productivity/calendar-sync";
import { requirePermission } from "@/lib/permissions/service";
import { assertCanManageClientProject } from "./permissions";
import { logAudit, auditUpdate } from "@/lib/audit/service";
import {
  isDependencySatisfied,
  type BlockerSeverity,
  type BlockerStatus,
  type BlockerType,
  type ClientProjectStatus,
  type ClientTaskStatus,
  type CustomFieldType,
  type DependencyCancelledDecision,
  type DependencyType,
  type DocumentStatus,
  type DocumentType,
  type MilestoneStatus,
  type Priority,
  type TaskMemberRole,
  type Visibility,
} from "./types";

function revalidateAll(projectId?: string) {
  revalidatePath("/projets-clients/projets");
  revalidatePath("/mon-travail/client");
  if (projectId) revalidatePath(`/projets-clients/projets/${projectId}`);
}

// Les <Select> ne supportent pas value="" : "none"/"" représentent tous deux
// "aucune sélection" côté formulaire.
function nullableSelect(value: FormDataEntryValue | null) {
  const str = String(value ?? "").trim();
  return !str || str === "none" ? null : str;
}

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

async function prospectBelongsToWorkspace(supabase: SupabaseClient, prospectId: string, workspaceId: string) {
  const { data } = await supabase
    .from("prospects")
    .select("id")
    .eq("id", prospectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

async function clientProjectBelongsToWorkspace(supabase: SupabaseClient, projectId: string, workspaceId: string) {
  const { data } = await supabase
    .from("client_projects")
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
    entityType: "project" | "section" | "task" | "document";
    entityId: string;
    eventType: string;
    userId: string;
    oldValue?: string | null;
    newValue?: string | null;
  }
) {
  await supabase.from("client_project_activity_logs").insert({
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

function projectFieldsFromForm(formData: FormData) {
  const startDate = String(formData.get("startDate") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  return {
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    objective: String(formData.get("objective") ?? "").trim() || null,
    expected_outcome: String(formData.get("expectedOutcome") ?? "").trim() || null,
    priority: String(formData.get("priority") ?? "normal") as Priority,
    client_id: String(formData.get("clientId") ?? ""),
    project_owner_user_id: String(formData.get("projectOwnerUserId") ?? ""),
    deal_id: nullableSelect(formData.get("dealId")),
    start_date: startDate || null,
    due_date: dueDate || null,
    visibility: (String(formData.get("visibility") ?? "standard") as Visibility),
  };
}

export async function createClientProject(formData: FormData) {
  const fields = projectFieldsFromForm(formData);
  if (!fields.name || !fields.client_id || !fields.project_owner_user_id) {
    return { error: "Le nom, le client et le responsable du projet sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const permError = await requirePermission(supabase, workspace.id, user.id, "client_project.create");
  if (permError) return { error: permError };

  if (!(await prospectBelongsToWorkspace(supabase, fields.client_id, workspace.id))) {
    return { error: "Client introuvable." };
  }
  if (!(await isActiveWorkspaceMember(supabase, fields.project_owner_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }
  if (fields.deal_id) {
    const { data: deal } = await supabase
      .from("deals")
      .select("id")
      .eq("id", fields.deal_id)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!deal) return { error: "Affaire introuvable." };
  }

  const { data: project, error } = await supabase
    .from("client_projects")
    .insert({
      ...fields,
      status: "to_start" as ClientProjectStatus,
      workspace_id: workspace.id,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets clients nécessite la migration de base de données 0018." };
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
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.project.created",
    module: "client_project",
    entityType: "project",
    entityId: project.id as string,
    entityLabel: fields.name,
    source: "web",
  });

  revalidateAll();
  return { success: true, projectId: project.id as string };
}

export async function updateClientProject(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = projectFieldsFromForm(formData);
  if (!id || !fields.name || !fields.client_id || !fields.project_owner_user_id) {
    return { error: "Le nom, le client et le responsable du projet sont requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", id);
  if (!access.ok) return { error: access.error };

  const { data: before } = await supabase
    .from("client_projects")
    .select("project_owner_user_id, due_date")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Projet introuvable." };

  if (!(await prospectBelongsToWorkspace(supabase, fields.client_id, workspace.id))) {
    return { error: "Client introuvable." };
  }
  if (!(await isActiveWorkspaceMember(supabase, fields.project_owner_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }

  const { error } = await supabase
    .from("client_projects")
    .update({ ...fields, updated_by: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  if (before.project_owner_user_id !== fields.project_owner_user_id) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId: id,
      entityType: "project",
      entityId: id,
      eventType: "owner_changed",
      userId: user.id,
      oldValue: before.project_owner_user_id,
      newValue: fields.project_owner_user_id,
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

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.project.updated",
    module: "client_project",
    entityType: "project",
    entityId: id,
    entityLabel: fields.name,
    changes: [
      ...(before.project_owner_user_id !== fields.project_owner_user_id
        ? [{ field: "project_owner_user_id", oldValue: before.project_owner_user_id, newValue: fields.project_owner_user_id }]
        : []),
      ...(before.due_date !== fields.due_date ? [{ field: "due_date", oldValue: before.due_date, newValue: fields.due_date }] : []),
      { field: "client_id", oldValue: null, newValue: fields.client_id },
    ],
    source: "web",
  });

  revalidateAll(id);
  return { success: true };
}

const ALLOWED_STATUSES: ClientProjectStatus[] = [
  "draft",
  "to_start",
  "in_progress",
  "waiting_client",
  "at_risk",
  "blocked",
  "in_validation",
  "done",
  "abandoned",
  "archived",
];

export async function setClientProjectStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as ClientProjectStatus;
  if (!id || !ALLOWED_STATUSES.includes(status)) return { error: "Statut invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const statusPermission = status === "archived" ? "client_project.archive" : "client_project.update";
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, statusPermission, id);
  if (!access.ok) return { error: access.error };

  const { data: before } = await supabase
    .from("client_projects")
    .select("status")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Projet introuvable." };

  const patch: Record<string, unknown> = { status, updated_by: user.id };
  if (status === "done") patch.completed_at = new Date().toISOString();
  if (status === "archived") patch.archived_at = new Date().toISOString();

  const { error } = await supabase.from("client_projects").update(patch).eq("id", id).eq("workspace_id", workspace.id);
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
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: status === "archived" ? "client_project.project.archived" : "client_project.project.status_changed",
    module: "client_project",
    entityType: "project",
    entityId: id,
    changes: [{ field: "status", oldValue: before.status, newValue: status }],
    source: "web",
  });

  revalidateAll(id);
  return { success: true };
}

export async function createProjectSection(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!projectId || !name) return { error: "Le nom de la section est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };

  const { data: existing } = await supabase
    .from("client_project_sections")
    .select("position")
    .eq("project_id", projectId)
    .order("position", { ascending: false })
    .limit(1);
  const nextPosition = (existing?.[0]?.position ?? 0) + 1;

  const { data: section, error } = await supabase
    .from("client_project_sections")
    .insert({ project_id: projectId, name, position: nextPosition, workspace_id: workspace.id })
    .select("id")
    .single();
  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets clients nécessite la migration de base de données 0018." };
    }
    return { error: error.message };
  }

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.section.created",
    module: "client_project",
    entityType: "section",
    entityId: section.id as string,
    entityLabel: name,
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

async function assertSectionInProject(supabase: SupabaseClient, sectionId: string, projectId: string, workspaceId: string) {
  const { data } = await supabase
    .from("client_project_sections")
    .select("id")
    .eq("id", sectionId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

export async function renameProjectSection(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !projectId || !name) return { error: "Nom invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertSectionInProject(supabase, id, projectId, workspace.id))) return { error: "Section introuvable dans ce projet." };

  const { error } = await supabase
    .from("client_project_sections")
    .update({ name })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.section.renamed",
    module: "client_project",
    entityType: "section",
    entityId: id,
    entityLabel: name,
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

// Les tâches de la section supprimée sont conservées sans section (jamais
// supprimées silencieusement) — c'est le comportement sûr par défaut.
export async function deleteProjectSection(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id || !projectId) return { error: "Section invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertSectionInProject(supabase, id, projectId, workspace.id))) return { error: "Section introuvable dans ce projet." };

  await supabase
    .from("client_project_tasks")
    .update({ section_id: null })
    .eq("section_id", id)
    .eq("workspace_id", workspace.id);

  const { error } = await supabase.from("client_project_sections").delete().eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.section.deleted",
    module: "client_project",
    entityType: "section",
    entityId: id,
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

function taskFieldsFromForm(formData: FormData) {
  const startDate = String(formData.get("startDate") ?? "").trim();
  const dueDate = String(formData.get("dueDate") ?? "").trim();
  return {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    validation_criteria: String(formData.get("validationCriteria") ?? "").trim() || null,
    priority: String(formData.get("priority") ?? "normal") as Priority,
    assignee_user_id: nullableSelect(formData.get("assigneeUserId")),
    project_id: String(formData.get("projectId") ?? ""),
    section_id: nullableSelect(formData.get("sectionId")),
    parent_task_id: nullableSelect(formData.get("parentTaskId")),
    start_date: startDate || null,
    due_date: dueDate || null,
  };
}

export async function createClientProjectTask(formData: FormData) {
  const fields = taskFieldsFromForm(formData);
  if (!fields.title || !fields.project_id) return { error: "Le titre et le projet sont requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.create", fields.project_id);
  if (!access.ok) return { error: access.error };
  if (fields.assignee_user_id && !(await isActiveWorkspaceMember(supabase, fields.assignee_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }

  let depth = 0;
  let sectionId = fields.section_id;
  if (fields.parent_task_id) {
    const { data: parent } = await supabase
      .from("client_project_tasks")
      .select("id, depth, section_id, project_id")
      .eq("id", fields.parent_task_id)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!parent) return { error: "Tâche parente introuvable." };
    if (parent.project_id !== fields.project_id) return { error: "La tâche parente appartient à un autre projet." };
    if (parent.depth >= 2) {
      return { error: "Impossible de créer un quatrième niveau de tâches (maximum : tâche → sous-tâche → sous-sous-tâche)." };
    }
    depth = parent.depth + 1;
    sectionId = parent.section_id;
  }

  const { data: task, error } = await supabase
    .from("client_project_tasks")
    .insert({ ...fields, section_id: sectionId, depth, workspace_id: workspace.id, created_by: user.id })
    .select("id")
    .single();

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets clients nécessite la migration de base de données 0018." };
    }
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: fields.project_id,
    entityType: "task",
    entityId: task.id,
    eventType: "task_created",
    userId: user.id,
    newValue: fields.title,
  });
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.task.created",
    module: "client_project",
    entityType: "task",
    entityId: task.id as string,
    entityLabel: fields.title,
    source: "web",
  });

  revalidateAll(fields.project_id);
  return { success: true, taskId: task.id as string };
}

export async function updateClientProjectTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = taskFieldsFromForm(formData);
  if (!id || !fields.title) return { error: "Le titre est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: existing } = await supabase
    .from("client_project_tasks")
    .select("id, project_id, assignee_user_id, due_date")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!existing) return { error: "Tâche introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", existing.project_id);
  if (!access.ok) return { error: access.error };
  if (fields.assignee_user_id && !(await isActiveWorkspaceMember(supabase, fields.assignee_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }

  const { error } = await supabase
    .from("client_project_tasks")
    .update({
      title: fields.title,
      description: fields.description,
      validation_criteria: fields.validation_criteria,
      priority: fields.priority,
      assignee_user_id: fields.assignee_user_id,
      start_date: fields.start_date,
      due_date: fields.due_date,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await auditUpdate(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    module: "client_project",
    entityType: "task",
    entityId: id,
    entityLabel: fields.title,
    before: existing as Record<string, unknown>,
    after: { assignee_user_id: fields.assignee_user_id, due_date: fields.due_date },
    fields: ["assignee_user_id", "due_date"],
    source: "web",
  });

  revalidateAll(existing.project_id);
  return { success: true };
}

const ALLOWED_TASK_STATUSES: ClientTaskStatus[] = [
  "todo",
  "in_progress",
  "in_review",
  "waiting_client",
  "blocked",
  "done",
  "cancelled",
];

// Une dépendance active non terminée interdit par défaut de faire avancer la
// tâche — le forçage exceptionnel passe par forceStartClientTask, jamais par
// ce chemin normal.
const STATUSES_REQUIRING_DEPENDENCIES_DONE: ClientTaskStatus[] = ["in_progress", "in_review", "done"];

export async function setClientTaskStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as ClientTaskStatus;
  if (!id || !ALLOWED_TASK_STATUSES.includes(status)) return { error: "Statut invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("client_project_tasks")
    .select("status, project_id, title, dependency_blocked")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Tâche introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.status.update", before.project_id);
  if (!access.ok) return { error: access.error };

  if (before.dependency_blocked && STATUSES_REQUIRING_DEPENDENCIES_DONE.includes(status)) {
    const { data: deps } = await supabase
      .from("client_project_task_dependencies")
      .select(
        "cancelled_decision, blocker:client_project_tasks!client_project_task_dependencies_depends_on_task_id_fkey(title, status)"
      )
      .eq("task_id", id);
    const unsatisfied = ((deps ?? []) as unknown as { cancelled_decision: DependencyCancelledDecision | null; blocker: { title: string; status: ClientTaskStatus } | { title: string; status: ClientTaskStatus }[] | null }[])
      .map((d) => (Array.isArray(d.blocker) ? d.blocker[0] : d.blocker))
      .filter((b): b is { title: string; status: ClientTaskStatus } => !!b);
    return {
      error: `Cette tâche ne peut pas démarrer : ${unsatisfied.length} dépendance${unsatisfied.length !== 1 ? "s" : ""} ne ${unsatisfied.length !== 1 ? "sont" : "est"} pas encore terminée${unsatisfied.length !== 1 ? "s" : ""} (${unsatisfied.map((b) => b.title).join(", ")}).`,
    };
  }

  const patch: Record<string, unknown> = { status };
  patch.completed_at = status === "done" ? new Date().toISOString() : null;
  if (before.status === "done" && status !== "done") {
    // Réouverture : la tâche redevient un blocage potentiel pour ses
    // dépendants, on lève l'éventuelle alerte de revue de CETTE tâche.
    patch.needs_dependency_review = false;
  }

  const { error } = await supabase.from("client_project_tasks").update(patch).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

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
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.task.status_changed",
    module: "client_project",
    entityType: "task",
    entityId: id,
    entityLabel: before.title,
    changes: [{ field: "status", oldValue: before.status, newValue: status }],
    source: "web",
  });

  // Cette tâche peut elle-même être la dépendance d'autres tâches : tout
  // changement de statut doit recalculer leur disponibilité.
  const reopened = before.status === "done" && status !== "done";
  await recalcDependents(supabase, id, user.id, reopened ? { reopened: true, blockerTitle: before.title } : undefined);

  revalidateAll(before.project_id);
  return { success: true };
}

// Action exceptionnelle : force le démarrage d'une tâche bloquée par une
// dépendance non terminée. Réservée au responsable du projet ou à un
// owner/admin du workspace ; ne supprime jamais les dépendances.
export async function forceStartClientTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const justification = String(formData.get("justification") ?? "").trim();
  if (!id) return { error: "Tâche invalide." };
  if (!justification) return { error: "Une justification est requise pour forcer le démarrage." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: task } = await supabase
    .from("client_project_tasks")
    .select("id, project_id, status, dependency_blocked")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!task) return { error: "Tâche introuvable." };
  if (!task.dependency_blocked) return { error: "Cette tâche n'est pas bloquée par une dépendance." };

  const { data: project } = await supabase
    .from("client_projects")
    .select("project_owner_user_id")
    .eq("id", task.project_id)
    .maybeSingle();
  const isAuthorized =
    project?.project_owner_user_id === user.id || workspace.role === "owner" || workspace.role === "admin";
  if (!isAuthorized) {
    return { error: "Seul le responsable du projet ou un administrateur du workspace peut forcer le démarrage." };
  }

  const { error } = await supabase
    .from("client_project_tasks")
    .update({
      status: "in_progress",
      force_started_at: new Date().toISOString(),
      force_started_by: user.id,
      force_start_reason: justification,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: task.project_id,
    entityType: "task",
    entityId: id,
    eventType: "task_force_started",
    userId: user.id,
    oldValue: task.status,
    newValue: justification,
  });
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.task.force_started",
    module: "client_project",
    entityType: "task",
    entityId: id,
    metadata: { justification },
    source: "web",
  });

  revalidateAll(task.project_id);
  return { success: true };
}

export async function rescheduleClientProjectTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dueDate = String(formData.get("dueDate") ?? "").trim() || null;
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: before } = await supabase
    .from("client_project_tasks")
    .select("project_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Tâche introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", before.project_id);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_tasks")
    .update({ due_date: dueDate })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(before.project_id);
  return { success: true };
}

export async function deleteClientProjectTask(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: before } = await supabase
    .from("client_project_tasks")
    .select("project_id, title")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Tâche introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.delete", before.project_id);
  if (!access.ok) return { error: access.error };

  // Nettoyage des tâches Productivity personnelles ouvertes via "Commencer la
  // tâche" (liaison polymorphe linked_entity_type/id, pas de FK possible) —
  // sans ça, la suppression laisse une tâche fantôme dans l'agenda de
  // l'utilisateur pour une tâche projet qui n'existe plus (faille corrigée,
  // cf. audit). Archivée plutôt que supprimée pour préserver l'historique de
  // temps pointé ; l'événement calendrier lié est annulé via le même chemin
  // que l'archivage manuel d'une tâche Productivity.
  const { data: linkedProductivityTasks } = await supabase
    .from("productivity_tasks")
    .select("id, title, owner_user_id, planned_date, planned_time, estimated_minutes, calendar_sync_enabled")
    .eq("workspace_id", workspace.id)
    .eq("linked_entity_type", "client_project_task")
    .eq("linked_entity_id", id)
    .is("archived_at", null);

  if (linkedProductivityTasks && linkedProductivityTasks.length > 0) {
    await supabase
      .from("productivity_tasks")
      .update({ archived_at: new Date().toISOString() })
      .in(
        "id",
        linkedProductivityTasks.map((t) => t.id as string)
      );
    for (const t of linkedProductivityTasks) {
      await syncTaskCalendarEvent(supabase, workspace.id, {
        id: t.id as string,
        title: t.title as string,
        owner_user_id: t.owner_user_id as string,
        status: "cancelled",
        planned_date: t.planned_date as string | null,
        planned_time: t.planned_time as string | null,
        estimated_minutes: t.estimated_minutes as number | null,
        calendar_sync_enabled: t.calendar_sync_enabled as boolean,
      });
    }
  }

  const { error } = await supabase.from("client_project_tasks").delete().eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.task.deleted",
    module: "client_project",
    entityType: "task",
    entityId: id,
    entityLabel: before.title,
    source: "web",
  });

  revalidateAll(before.project_id);
  return { success: true };
}

// Déplacer une tâche vers une autre section — alternative au glisser-déposer
// (menu "Déplacer vers…"), suffisante pour cette première version.
export async function moveTaskToSection(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const sectionId = nullableSelect(formData.get("sectionId"));
  if (!id) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: task } = await supabase
    .from("client_project_tasks")
    .select("project_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!task) return { error: "Tâche introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", task.project_id);
  if (!access.ok) return { error: access.error };

  if (sectionId) {
    const { data: section } = await supabase
      .from("client_project_sections")
      .select("id")
      .eq("id", sectionId)
      .eq("project_id", task.project_id)
      .maybeSingle();
    if (!section) return { error: "Section introuvable dans ce projet." };
  }

  const { error } = await supabase
    .from("client_project_tasks")
    .update({ section_id: sectionId })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(task.project_id);
  return { success: true };
}

function documentFieldsFromForm(formData: FormData) {
  return {
    project_id: String(formData.get("projectId") ?? ""),
    document_type: String(formData.get("documentType") ?? "other") as DocumentType,
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    external_url: String(formData.get("externalUrl") ?? "").trim() || null,
  };
}

export async function addProjectDocument(formData: FormData) {
  const fields = documentFieldsFromForm(formData);
  if (!fields.project_id || !fields.name) return { error: "Le nom du document est requis." };
  if (!fields.external_url) return { error: "Un lien est requis." };
  if (!/^https?:\/\//i.test(fields.external_url)) return { error: "Le lien doit commencer par http:// ou https://." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.upload", fields.project_id);
  if (!access.ok) return { error: access.error };

  const { data: doc, error } = await supabase
    .from("client_project_documents")
    .insert({ ...fields, created_by: user.id, workspace_id: workspace.id })
    .select("id")
    .single();
  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets clients nécessite la migration de base de données 0018." };
    }
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: fields.project_id,
    entityType: "document",
    entityId: doc.id,
    eventType: "document_added",
    userId: user.id,
    newValue: fields.name,
  });
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.document.added",
    module: "client_project",
    entityType: "document",
    entityId: doc.id as string,
    entityLabel: fields.name,
    source: "web",
  });

  revalidateAll(fields.project_id);
  return { success: true };
}

// Un document appartient toujours à UN projet ; sans cette vérification un
// `id` de document valide dans le workspace mais un `projectId` arbitraire
// dans le formulaire permettrait de muter un document d'un autre projet
// (potentiellement confidentiel) — fail closed.
async function assertDocumentInProject(supabase: SupabaseClient, documentId: string, projectId: string, workspaceId: string) {
  const { data } = await supabase
    .from("client_project_documents")
    .select("id")
    .eq("id", documentId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

export async function togglePinDocument(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const pinned = formData.get("pinned") === "true";
  if (!id || !projectId) return { error: "Document invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  // Pas de permission "pin" dédiée dans le catalogue : `document.archive`
  // regroupe les mutations de méta-données de document autres que l'upload.
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.archive", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertDocumentInProject(supabase, id, projectId, workspace.id))) {
    return { error: "Document introuvable dans ce projet." };
  }

  const { error } = await supabase
    .from("client_project_documents")
    .update({ is_pinned: pinned })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

export async function setDocumentStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "") as DocumentStatus;
  if (!id || !projectId) return { error: "Document invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.archive", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertDocumentInProject(supabase, id, projectId, workspace.id))) {
    return { error: "Document introuvable dans ce projet." };
  }

  const { error } = await supabase
    .from("client_project_documents")
    .update({ status })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

export async function archiveDocument(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id || !projectId) return { error: "Document invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.archive", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertDocumentInProject(supabase, id, projectId, workspace.id))) {
    return { error: "Document introuvable dans ce projet." };
  }

  const { error } = await supabase
    .from("client_project_documents")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.document.archived",
    module: "client_project",
    entityType: "document",
    entityId: id,
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

// Duplique la structure (sections + hiérarchie de tâches) d'un projet — pas
// les documents, commentaires, historique ni statuts terminés (règle par
// défaut du cahier des charges). Le nouveau projet est créé en brouillon.
export async function duplicateClientProject(formData: FormData) {
  const sourceId = String(formData.get("id") ?? "");
  if (!sourceId) return { error: "Projet invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const createAccess = await requirePermission(supabase, workspace.id, user.id, "client_project.create");
  if (createAccess) return { error: createAccess };
  const sourceAccess = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.view.workspace", sourceId);
  if (!sourceAccess.ok) return { error: sourceAccess.error };

  const { data: source } = await supabase
    .from("client_projects")
    .select(
      "name, client_id, deal_id, description, objective, expected_outcome, priority, project_owner_user_id, client_contact_id, visibility"
    )
    .eq("id", sourceId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!source) return { error: "Projet introuvable." };

  const { data: newProject, error: createError } = await supabase
    .from("client_projects")
    .insert({
      ...source,
      name: `${source.name} (copie)`,
      status: "draft" as ClientProjectStatus,
      start_date: null,
      due_date: null,
      workspace_id: workspace.id,
      created_by: user.id,
      updated_by: user.id,
    })
    .select("id")
    .single();
  if (createError || !newProject) return { error: createError?.message ?? "Erreur inconnue." };

  const { data: sections } = await supabase
    .from("client_project_sections")
    .select("id, name, description, position")
    .eq("project_id", sourceId)
    .order("position", { ascending: true });

  // Insertion en lot (bulk insert) plutôt qu'une requête séquentielle par
  // ligne — corrige la boucle séquentielle identifiée en solidification P8.
  // Postgres/PostgREST préserve l'ordre des lignes retournées pour un bulk
  // insert simple, ce qui permet de reconstituer sectionIdMap/taskIdMap par index.
  const sectionIdMap = new Map<string, string>();
  const sourceSections = sections ?? [];
  if (sourceSections.length > 0) {
    const { data: newSections } = await supabase
      .from("client_project_sections")
      .insert(
        sourceSections.map((section) => ({
          project_id: newProject.id,
          name: section.name,
          description: section.description,
          position: section.position,
          workspace_id: workspace.id,
        }))
      )
      .select("id");
    (newSections ?? []).forEach((row, i) => sectionIdMap.set(sourceSections[i].id, row.id as string));
  }

  const { data: tasks } = await supabase
    .from("client_project_tasks")
    .select("id, section_id, parent_task_id, title, description, depth, priority, position")
    .eq("project_id", sourceId)
    .order("depth", { ascending: true })
    .order("position", { ascending: true });

  const taskIdMap = new Map<string, string>();
  // Les tâches d'un même niveau sont indépendantes entre elles (leur parent,
  // s'il existe, appartient toujours au niveau précédent) : on les insère en
  // lot par profondeur, jamais une par une — seuls les 3 niveaux (0/1/2)
  // restent séquentiels, ce qui est nécessaire pour résoudre parent_task_id.
  for (let depth = 0; depth <= 2; depth++) {
    const level = (tasks ?? []).filter((t) => t.depth === depth);
    if (level.length === 0) continue;
    const { data: newTasks } = await supabase
      .from("client_project_tasks")
      .insert(
        level.map((task) => ({
          project_id: newProject.id,
          section_id: task.section_id ? (sectionIdMap.get(task.section_id) ?? null) : null,
          parent_task_id: task.parent_task_id ? (taskIdMap.get(task.parent_task_id) ?? null) : null,
          title: task.title,
          description: task.description,
          depth: task.depth,
          priority: task.priority,
          position: task.position,
          status: "todo",
          workspace_id: workspace.id,
          created_by: user.id,
        }))
      )
      .select("id");
    (newTasks ?? []).forEach((row, i) => taskIdMap.set(level[i].id, row.id as string));
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: newProject.id,
    entityType: "project",
    entityId: newProject.id,
    eventType: "project_created",
    userId: user.id,
    newValue: `Dupliqué depuis ${source.name}`,
  });

  revalidateAll();
  return { success: true, projectId: newProject.id as string };
}

export async function createClientProjectTemplate(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  if (!name) return { error: "Le nom du modèle est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const permError = await requirePermission(supabase, workspace.id, user.id, "client_project.template.manage");
  if (permError) return { error: permError };

  const { error } = await supabase
    .from("client_project_templates")
    .insert({ name, description, workspace_id: workspace.id, created_by: user.id });
  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Le module Projets clients nécessite la migration de base de données 0018." };
    }
    return { error: error.message };
  }

  revalidatePath("/projets-clients/modeles");
  return { success: true };
}

// ============================================================================
// Phase 2 — jalons, dépendances, blocages, commentaires, documents de tâche,
// réorganisation (glisser-déposer + alternative "Déplacer vers…").
// ============================================================================

async function taskBelongsToWorkspace(supabase: SupabaseClient, taskId: string, workspaceId: string) {
  const { data } = await supabase
    .from("client_project_tasks")
    .select("id, project_id, depth")
    .eq("id", taskId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data ?? null;
}

// --- Jalons ---

function milestoneFieldsFromForm(formData: FormData) {
  return {
    project_id: String(formData.get("projectId") ?? ""),
    name: String(formData.get("name") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    owner_user_id: nullableSelect(formData.get("ownerUserId")),
    due_date: String(formData.get("dueDate") ?? "").trim() || null,
  };
}

async function assertMilestoneInProject(supabase: SupabaseClient, milestoneId: string, projectId: string, workspaceId: string) {
  const { data } = await supabase
    .from("client_project_milestones")
    .select("id")
    .eq("id", milestoneId)
    .eq("project_id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

export async function createMilestone(formData: FormData) {
  const fields = milestoneFieldsFromForm(formData);
  if (!fields.project_id || !fields.name) return { error: "Le nom du jalon est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", fields.project_id);
  if (!access.ok) return { error: access.error };
  if (fields.owner_user_id && !(await isActiveWorkspaceMember(supabase, fields.owner_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }

  const { data: existing } = await supabase
    .from("client_project_milestones")
    .select("position")
    .eq("project_id", fields.project_id)
    .order("position", { ascending: false })
    .limit(1);
  const nextPosition = (existing?.[0]?.position ?? 0) + 1;

  const { data: milestone, error } = await supabase
    .from("client_project_milestones")
    .insert({ ...fields, position: nextPosition, workspace_id: workspace.id })
    .select("id")
    .single();
  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Les jalons nécessitent la migration de base de données 0019." };
    }
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: fields.project_id,
    entityType: "project",
    entityId: fields.project_id,
    eventType: "milestone_created",
    userId: user.id,
    newValue: fields.name,
  });
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.milestone.created",
    module: "client_project",
    entityType: "milestone",
    entityId: milestone.id as string,
    entityLabel: fields.name,
    source: "web",
  });

  revalidateAll(fields.project_id);
  return { success: true };
}

export async function updateMilestone(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = milestoneFieldsFromForm(formData);
  if (!id || !fields.project_id || !fields.name) return { error: "Le nom du jalon est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", fields.project_id);
  if (!access.ok) return { error: access.error };
  if (!(await assertMilestoneInProject(supabase, id, fields.project_id, workspace.id))) {
    return { error: "Jalon introuvable dans ce projet." };
  }
  if (fields.owner_user_id && !(await isActiveWorkspaceMember(supabase, fields.owner_user_id, workspace.id))) {
    return { error: "Le responsable sélectionné n'appartient pas à ce workspace." };
  }

  const { error } = await supabase
    .from("client_project_milestones")
    .update({
      name: fields.name,
      description: fields.description,
      owner_user_id: fields.owner_user_id,
      due_date: fields.due_date,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(fields.project_id);
  return { success: true };
}

const ALLOWED_MILESTONE_STATUSES: MilestoneStatus[] = ["upcoming", "in_progress", "reached", "late", "abandoned"];

export async function setMilestoneStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "") as MilestoneStatus;
  const validationComment = String(formData.get("validationComment") ?? "").trim() || null;
  if (!id || !projectId || !ALLOWED_MILESTONE_STATUSES.includes(status)) return { error: "Statut invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertMilestoneInProject(supabase, id, projectId, workspace.id))) {
    return { error: "Jalon introuvable dans ce projet." };
  }

  const patch: Record<string, unknown> = { status };
  if (status === "reached") {
    patch.completed_at = new Date().toISOString();
    if (validationComment) patch.validation_comment = validationComment;
  }

  const { error } = await supabase
    .from("client_project_milestones")
    .update(patch)
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.milestone.status_changed",
    module: "client_project",
    entityType: "milestone",
    entityId: id,
    changes: [{ field: "status", oldValue: null, newValue: status }],
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

export async function linkTaskToMilestone(formData: FormData) {
  const milestoneId = String(formData.get("milestoneId") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!milestoneId || !taskId || !projectId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };
  if (!(await assertMilestoneInProject(supabase, milestoneId, projectId, workspace.id))) return { error: "Jalon introuvable dans ce projet." };
  const task = await taskBelongsToWorkspace(supabase, taskId, workspace.id);
  if (!task || task.project_id !== projectId) return { error: "Tâche introuvable dans ce projet." };

  const { error } = await supabase
    .from("client_project_milestone_tasks")
    .insert({ milestone_id: milestoneId, task_id: taskId, workspace_id: workspace.id });
  if (error) {
    if (error.code === "23505") return { error: "Cette tâche est déjà associée à ce jalon." };
    return { error: error.message };
  }

  revalidateAll(projectId);
  return { success: true };
}

export async function unlinkTaskFromMilestone(formData: FormData) {
  const milestoneId = String(formData.get("milestoneId") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!milestoneId || !taskId || !projectId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_milestone_tasks")
    .delete()
    .eq("milestone_id", milestoneId)
    .eq("task_id", taskId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

// --- Dépendances ---

// Recalcule l'état de disponibilité d'UNE tâche (dependency_blocked) à partir
// de ses dépendances actives. N'affecte jamais le statut métier — seulement
// la disponibilité, affichée séparément dans toute l'interface.
async function recalcDependencyBlock(
  supabase: SupabaseClient,
  taskId: string,
  userId: string,
  opts?: { reopenedBlockerTitle?: string }
) {
  const { data: task } = await supabase
    .from("client_project_tasks")
    .select("id, project_id, workspace_id, status, dependency_blocked, needs_dependency_review")
    .eq("id", taskId)
    .maybeSingle();
  if (!task) return;

  const { data: deps } = await supabase
    .from("client_project_task_dependencies")
    .select("id, cancelled_decision, blocker:client_project_tasks!client_project_task_dependencies_depends_on_task_id_fkey(status)")
    .eq("task_id", taskId);

  const unsatisfied = ((deps ?? []) as unknown as { cancelled_decision: DependencyCancelledDecision | null; blocker: { status: ClientTaskStatus } | { status: ClientTaskStatus }[] | null }[])
    .filter((d) => {
      const blocker = Array.isArray(d.blocker) ? d.blocker[0] : d.blocker;
      if (!blocker) return false;
      return !isDependencySatisfied(blocker.status, d.cancelled_decision);
    });

  const newBlocked = unsatisfied.length > 0;
  const wasBlocked = task.dependency_blocked;
  if (newBlocked === wasBlocked && !opts?.reopenedBlockerTitle) return;

  const patch: Record<string, unknown> = { dependency_blocked: newBlocked };
  // Une tâche déjà avancée (en cours/en revue/terminée) qui se retrouve
  // re-bloquée par la réouverture d'une dépendance a besoin d'une revue
  // humaine plutôt que d'un changement de statut automatique.
  if (opts?.reopenedBlockerTitle && newBlocked && (task.status === "in_progress" || task.status === "in_review" || task.status === "done")) {
    patch.needs_dependency_review = true;
  }
  if (!newBlocked) patch.needs_dependency_review = false;

  await supabase.from("client_project_tasks").update(patch).eq("id", taskId);

  await logActivity(supabase, {
    workspaceId: task.workspace_id,
    projectId: task.project_id,
    entityType: "task",
    entityId: taskId,
    eventType: opts?.reopenedBlockerTitle
      ? "dependency_reopened"
      : newBlocked
        ? "task_dependency_blocked"
        : "task_dependency_unblocked",
    userId,
    newValue: opts?.reopenedBlockerTitle ?? null,
  });
}

// Recalcule toutes les tâches qui dépendent de "blockerTaskId" — appelé après
// tout changement de statut d'une tâche susceptible d'agir comme dépendance.
async function recalcDependents(
  supabase: SupabaseClient,
  blockerTaskId: string,
  userId: string,
  opts?: { reopened?: boolean; blockerTitle?: string }
) {
  const { data: rows } = await supabase
    .from("client_project_task_dependencies")
    .select("task_id")
    .eq("depends_on_task_id", blockerTaskId);
  const dependentIds = [...new Set((rows ?? []).map((r) => r.task_id as string))];
  for (const dependentId of dependentIds) {
    await recalcDependencyBlock(supabase, dependentId, userId, opts?.reopened ? { reopenedBlockerTitle: opts.blockerTitle } : undefined);
  }
}

// Parcours borné du graphe de dépendances pour détecter les boucles : si en
// remontant depuis "dependsOnTaskId" on retombe sur "taskId", la nouvelle
// dépendance créerait un cycle.
async function wouldCreateDependencyCycle(supabase: SupabaseClient, taskId: string, dependsOnTaskId: string) {
  let frontier = [dependsOnTaskId];
  const seen = new Set<string>();
  for (let hop = 0; hop < 25 && frontier.length > 0; hop++) {
    if (frontier.includes(taskId)) return true;
    const { data } = await supabase
      .from("client_project_task_dependencies")
      .select("depends_on_task_id")
      .in("task_id", frontier);
    const next = (data ?? []).map((r) => r.depends_on_task_id as string).filter((id) => !seen.has(id));
    next.forEach((id) => seen.add(id));
    frontier = next;
  }
  return false;
}

export async function createTaskDependency(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const dependsOnTaskId = String(formData.get("dependsOnTaskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const dependencyType = String(formData.get("dependencyType") ?? "blocks") as DependencyType;
  if (!taskId || !dependsOnTaskId) return { error: "Sélection invalide." };
  if (taskId === dependsOnTaskId) return { error: "Une tâche ne peut pas dépendre d'elle-même." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const [task, dependsOn] = await Promise.all([
    taskBelongsToWorkspace(supabase, taskId, workspace.id),
    taskBelongsToWorkspace(supabase, dependsOnTaskId, workspace.id),
  ]);
  if (!task || !dependsOn) return { error: "Tâche introuvable." };
  if (task.project_id !== dependsOn.project_id) {
    return { error: "Une dépendance ne peut être créée qu'entre tâches du même projet." };
  }

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", task.project_id);
  if (!access.ok) return { error: access.error };

  if (await wouldCreateDependencyCycle(supabase, taskId, dependsOnTaskId)) {
    return { error: "Cette dépendance créerait une boucle (dépendance circulaire) — action refusée." };
  }

  const { error } = await supabase.from("client_project_task_dependencies").insert({
    task_id: taskId,
    depends_on_task_id: dependsOnTaskId,
    dependency_type: dependencyType,
    workspace_id: workspace.id,
    project_id: task.project_id,
  });
  if (error) {
    if (error.code === "23505") return { error: "Cette dépendance existe déjà." };
    if (isMissingTableError(error.code)) {
      return { error: "Les dépendances nécessitent la migration de base de données 0019." };
    }
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: task.project_id,
    entityType: "task",
    entityId: taskId,
    eventType: "dependency_created",
    userId: user.id,
    newValue: dependsOnTaskId,
  });

  await recalcDependencyBlock(supabase, taskId, user.id);

  revalidateAll(projectId);
  return { success: true };
}

export async function removeTaskDependency(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id) return { error: "Dépendance invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: dep } = await supabase
    .from("client_project_task_dependencies")
    .select("id, project_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!dep) return { error: "Dépendance introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", dep.project_id);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_task_dependencies")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId,
    entityType: "task",
    entityId: taskId,
    eventType: "dependency_removed",
    userId: user.id,
  });

  // La suppression peut débloquer la tâche si aucune autre dépendance active
  // ne reste non satisfaite — jamais son statut métier.
  if (taskId) await recalcDependencyBlock(supabase, taskId, user.id);

  revalidateAll(projectId);
  return { success: true };
}

// Décision explicite requise quand une tâche bloquante est annulée : on ne
// considère jamais ça comme automatiquement satisfait.
export async function resolveCancelledDependency(formData: FormData) {
  const dependencyId = String(formData.get("dependencyId") ?? "");
  const decision = String(formData.get("decision") ?? "") as DependencyCancelledDecision;
  const note = String(formData.get("note") ?? "").trim();
  const projectId = String(formData.get("projectId") ?? "");
  if (!dependencyId || !["removed", "accepted", "kept_blocked"].includes(decision)) {
    return { error: "Décision invalide." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: dep } = await supabase
    .from("client_project_task_dependencies")
    .select("id, task_id, project_id")
    .eq("id", dependencyId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!dep) return { error: "Dépendance introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", dep.project_id);
  if (!access.ok) return { error: access.error };

  if (decision === "removed") {
    const { error } = await supabase.from("client_project_task_dependencies").delete().eq("id", dependencyId);
    if (error) return { error: error.message };
  } else {
    const { error } = await supabase
      .from("client_project_task_dependencies")
      .update({ cancelled_decision: decision, decision_by: user.id, decision_at: new Date().toISOString(), decision_note: note || null })
      .eq("id", dependencyId);
    if (error) return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: dep.project_id,
    entityType: "task",
    entityId: dep.task_id,
    eventType: "dependency_cancelled_decision",
    userId: user.id,
    newValue: decision,
  });

  await recalcDependencyBlock(supabase, dep.task_id, user.id);

  revalidateAll(projectId || dep.project_id);
  return { success: true };
}

// --- Blocages ---

function blockerFieldsFromForm(formData: FormData) {
  return {
    project_id: String(formData.get("projectId") ?? ""),
    task_id: nullableSelect(formData.get("taskId")),
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim() || null,
    blocker_type: String(formData.get("blockerType") ?? "other") as BlockerType,
    severity: String(formData.get("severity") ?? "medium") as BlockerSeverity,
    owner_user_id: nullableSelect(formData.get("ownerUserId")),
    resolver_user_id: nullableSelect(formData.get("resolverUserId")),
    impact: String(formData.get("impact") ?? "").trim() || null,
    next_action: String(formData.get("nextAction") ?? "").trim() || null,
    target_resolution_date: String(formData.get("targetResolutionDate") ?? "").trim() || null,
  };
}

export async function createBlocker(formData: FormData) {
  const fields = blockerFieldsFromForm(formData);
  if (!fields.project_id || !fields.title) return { error: "Le titre du blocage est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", fields.project_id);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_blockers")
    .insert({ ...fields, workspace_id: workspace.id });
  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Les blocages nécessitent la migration de base de données 0019." };
    }
    return { error: error.message };
  }

  // Si le blocage concerne une tâche, on la passe automatiquement au statut
  // "Bloquée" pour qu'elle soit immédiatement visible partout ailleurs.
  if (fields.task_id) {
    await supabase.from("client_project_tasks").update({ status: "blocked" }).eq("id", fields.task_id);
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: fields.project_id,
    entityType: fields.task_id ? "task" : "project",
    entityId: fields.task_id ?? fields.project_id,
    eventType: "blocker_declared",
    userId: user.id,
    newValue: fields.title,
  });
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.task.blocked",
    module: "client_project",
    entityType: fields.task_id ? "task" : "project",
    entityId: fields.task_id ?? fields.project_id,
    entityLabel: fields.title,
    source: "web",
  });

  revalidateAll(fields.project_id);
  return { success: true };
}

const ALLOWED_BLOCKER_STATUSES: BlockerStatus[] = [
  "open",
  "in_progress",
  "on_hold",
  "resolved",
  "accepted",
  "abandoned",
];

export async function setBlockerStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const status = String(formData.get("status") ?? "") as BlockerStatus;
  const resolution = String(formData.get("resolution") ?? "").trim();
  if (!id || !ALLOWED_BLOCKER_STATUSES.includes(status)) return { error: "Statut invalide." };
  if ((status === "resolved" || status === "accepted" || status === "abandoned") && !resolution) {
    return { error: "Une courte explication est requise pour clore ce blocage." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: before } = await supabase
    .from("client_project_blockers")
    .select("task_id, status, project_id")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!before) return { error: "Blocage introuvable." };

  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", before.project_id ?? projectId);
  if (!access.ok) return { error: access.error };

  const patch: Record<string, unknown> = { status };
  if (resolution) patch.resolution = resolution;
  const isClosing = status === "resolved" || status === "accepted" || status === "abandoned";
  if (isClosing) {
    patch.resolved_at = new Date().toISOString();
    patch.resolver_user_id = user.id;
  }

  const { error } = await supabase.from("client_project_blockers").update(patch).eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId,
    entityType: before.task_id ? "task" : "project",
    entityId: before.task_id ?? projectId,
    eventType: isClosing ? "blocker_resolved" : "blocker_status_changed",
    userId: user.id,
    oldValue: before.status,
    newValue: status,
  });
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: isClosing ? "client_project.task.unblocked" : "client_project.task.blocker_status_changed",
    module: "client_project",
    entityType: before.task_id ? "task" : "project",
    entityId: before.task_id ?? projectId,
    changes: [{ field: "status", oldValue: before.status, newValue: status }],
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

// --- Commentaires de tâche ---

export async function addTaskComment(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  const parentCommentId = nullableSelect(formData.get("parentCommentId"));
  const mentionedRaw = String(formData.get("mentionedUserIds") ?? "");
  const mentionedUserIds = mentionedRaw ? mentionedRaw.split(",").filter(Boolean) : [];
  if (!taskId || !content) return { error: "Le commentaire ne peut pas être vide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const task = await taskBelongsToWorkspace(supabase, taskId, workspace.id);
  if (!task) return { error: "Tâche introuvable." };
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.comment", task.project_id);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase.from("client_project_task_comments").insert({
    task_id: taskId,
    // Dérivé de la tâche réelle, jamais du `projectId` du formulaire — même
    // classe de bug que l'IDOR corrigé côté portail (postPortalComment).
    project_id: task.project_id,
    parent_comment_id: parentCommentId,
    user_id: user.id,
    content,
    mentioned_user_ids: mentionedUserIds,
    workspace_id: workspace.id,
  });
  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "Les commentaires nécessitent la migration de base de données 0019." };
    }
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId,
    entityType: "task",
    entityId: taskId,
    eventType: "comment_added",
    userId: user.id,
  });

  // Pas de centre de notifications dans l'app pour l'instant : une mention
  // est tracée dans l'activité de la tâche plutôt que perdue silencieusement.
  for (const mentionedId of mentionedUserIds) {
    await logActivity(supabase, {
      workspaceId: workspace.id,
      projectId,
      entityType: "task",
      entityId: taskId,
      eventType: "mention",
      userId: user.id,
      newValue: mentionedId,
    });
  }

  revalidateAll(projectId);
  return { success: true };
}

export async function updateTaskComment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!id || !content) return { error: "Le commentaire ne peut pas être vide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("client_project_task_comments")
    .update({ content })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

export async function deleteTaskComment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id) return { error: "Commentaire invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("client_project_task_comments")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

// --- Documents de tâche (upload réel + liaison) ---

const ALLOWED_UPLOAD_TYPES: Record<string, true> = {
  "image/jpeg": true,
  "image/png": true,
  "image/webp": true,
  "image/gif": true,
  "application/pdf": true,
  "application/msword": true,
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": true,
  "application/vnd.ms-excel": true,
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": true,
  "application/vnd.ms-powerpoint": true,
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": true,
  "text/csv": true,
  "application/zip": true,
};
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export async function uploadTaskDocument(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const taskId = nullableSelect(formData.get("taskId"));
  const name = String(formData.get("name") ?? "").trim();
  const documentType = String(formData.get("documentType") ?? "other") as DocumentType;
  const file = formData.get("file");

  if (!projectId || !name) return { error: "Le nom du document est requis." };
  if (!(file instanceof File) || file.size === 0) return { error: "Aucun fichier sélectionné." };
  if (!ALLOWED_UPLOAD_TYPES[file.type]) return { error: "Ce type de fichier n'est pas autorisé." };
  if (file.size > MAX_UPLOAD_BYTES) return { error: "Le fichier dépasse la taille maximale (25 Mo)." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.upload", projectId);
  if (!access.ok) return { error: access.error };

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const path = `${workspace.id}/${projectId}/${taskId ?? "project"}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from("client-project-files")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: uploadError.message };

  const { error } = await supabase.from("client_project_documents").insert({
    project_id: projectId,
    task_id: taskId,
    document_type: documentType,
    name,
    file_reference: path,
    mime_type: file.type,
    size_bytes: file.size,
    source_type: "upload",
    created_by: user.id,
    workspace_id: workspace.id,
  });
  if (error) {
    await supabase.storage.from("client-project-files").remove([path]);
    return { error: error.message };
  }

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId,
    entityType: taskId ? "task" : "document",
    entityId: taskId ?? projectId,
    eventType: "document_added",
    userId: user.id,
    newValue: name,
  });

  revalidateAll(projectId);
  return { success: true };
}

export async function getDocumentSignedUrl(documentId: string) {
  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: doc } = await supabase
    .from("client_project_documents")
    .select("file_reference, workspace_id")
    .eq("id", documentId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!doc?.file_reference) return { error: "Document introuvable." };

  const { data, error } = await supabase.storage
    .from("client-project-files")
    .createSignedUrl(doc.file_reference, 60);
  if (error) return { error: error.message };

  return { success: true, url: data.signedUrl };
}

export async function linkExistingDocumentToTask(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!documentId || !taskId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.upload", projectId);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_documents")
    .update({ task_id: taskId })
    .eq("id", documentId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

export async function removeTaskDocumentLink(formData: FormData) {
  const documentId = String(formData.get("documentId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!documentId || !projectId) return { error: "Document invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "document.upload", projectId);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_documents")
    .update({ task_id: null })
    .eq("id", documentId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

// --- Réorganisation (glisser-déposer + alternative) ---

// Réordonne les sections d'un projet (glisser-déposer sur les en-têtes de
// section). Reçoit la liste complète des id dans le nouvel ordre.
export async function reorderSections(projectId: string, orderedSectionIds: string[]) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.update", projectId);
  if (!access.ok) return { error: access.error };

  await Promise.all(
    orderedSectionIds.map((id, index) =>
      supabase
        .from("client_project_sections")
        .update({ position: index })
        .eq("id", id)
        .eq("project_id", projectId)
        .eq("workspace_id", workspace.id)
    )
  );

  revalidateAll(projectId);
  return { success: true };
}

// Réordonne des tâches de même profondeur et, si la section change, met à
// jour section_id — jamais le parent_task_id (le passage en sous-tâche reste
// une action explicite distincte, voir convertToSubtask/promoteTaskOneLevel).
export async function reorderTasks(
  projectId: string,
  updates: { id: string; sectionId: string | null; position: number }[]
) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", projectId);
  if (!access.ok) return { error: access.error };

  await Promise.all(
    updates.map(({ id, sectionId, position }) =>
      supabase
        .from("client_project_tasks")
        .update({ section_id: sectionId, position })
        .eq("id", id)
        .eq("project_id", projectId)
        .eq("workspace_id", workspace.id)
    )
  );

  revalidateAll(projectId);
  return { success: true };
}

// Transforme une tâche en sous-tâche d'une autre (menu "Déplacer vers…" ou
// action explicite) — vérifie profondeur, projet et absence de boucle.
export async function convertToSubtask(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const newParentId = String(formData.get("newParentId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!taskId || !newParentId || !projectId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", projectId);
  if (!access.ok) return { error: access.error };
  // Moteur de hiérarchie partagé avec projets-internes : vérification complète
  // des descendants (pas seulement les enfants directs), profondeur, cross-projet, cross-workspace.
  const result = await validateReparent(supabase, "client_project_tasks", {
    taskId,
    newParentId,
    workspaceId: workspace.id,
    maxDepth: 2,
  });
  if ("error" in result) return result;

  const { error } = await supabase
    .from("client_project_tasks")
    .update({ parent_task_id: newParentId, depth: result.newDepth as 0 | 1 | 2, section_id: null })
    .eq("id", taskId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "client_project.task.parent_changed",
    module: "client_project",
    entityType: "task",
    entityId: taskId,
    changes: [{ field: "parent_task_id", oldValue: null, newValue: newParentId }],
    source: "web",
  });

  revalidateAll(projectId);
  return { success: true };
}

// Remonte une sous-tâche d'un niveau (redevient une tâche du parent de son
// parent, ou une tâche de premier niveau si son parent était déjà top-level).
export async function promoteTaskOneLevel(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!taskId) return { error: "Tâche invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: task } = await supabase
    .from("client_project_tasks")
    .select("id, parent_task_id, depth, project_id")
    .eq("id", taskId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!task) return { error: "Tâche introuvable." };
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", task.project_id);
  if (!access.ok) return { error: access.error };
  if (!task.parent_task_id) return { error: "Cette tâche est déjà de premier niveau." };

  const { data: currentParent } = await supabase
    .from("client_project_tasks")
    .select("parent_task_id, section_id")
    .eq("id", task.parent_task_id)
    .maybeSingle();

  const { error } = await supabase
    .from("client_project_tasks")
    .update({
      parent_task_id: currentParent?.parent_task_id ?? null,
      depth: Math.max(0, task.depth - 1) as 0 | 1 | 2,
      section_id: currentParent?.section_id ?? null,
    })
    .eq("id", taskId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

// --- Participants de tâche (distincts du responsable principal) ---

const ALLOWED_MEMBER_ROLES: TaskMemberRole[] = ["contributor", "consulted", "observer", "validator"];

export async function addTaskParticipant(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const role = String(formData.get("role") ?? "contributor") as TaskMemberRole;
  if (!taskId || !userId || !ALLOWED_MEMBER_ROLES.includes(role)) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const task = await taskBelongsToWorkspace(supabase, taskId, workspace.id);
  if (!task) return { error: "Tâche introuvable." };
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.participant.manage", task.project_id);
  if (!access.ok) return { error: access.error };
  if (!(await isActiveWorkspaceMember(supabase, userId, workspace.id))) {
    return { error: "Ce membre n'appartient pas à ce workspace." };
  }

  const { error } = await supabase.from("client_project_task_members").insert({
    task_id: taskId,
    project_id: task.project_id,
    user_id: userId,
    role,
    workspace_id: workspace.id,
  });
  if (error) {
    if (error.code === "23505") return { error: "Ce membre participe déjà à cette tâche." };
    if (isMissingTableError(error.code)) return { error: "Les participants nécessitent la migration de base de données 0021." };
    return { error: error.message };
  }

  // Notification plus légère qu'une attribution de responsable : simple trace
  // d'activité, pas d'alerte "tâche attribuée".
  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId: task.project_id,
    entityType: "task",
    entityId: taskId,
    eventType: "participant_added",
    userId: user.id,
    newValue: userId,
  });

  revalidateAll(projectId);
  return { success: true };
}

export async function removeTaskParticipant(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const taskId = String(formData.get("taskId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id || !projectId) return { error: "Participant invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.participant.manage", projectId);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase.from("client_project_task_members").delete().eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    workspaceId: workspace.id,
    projectId,
    entityType: "task",
    entityId: taskId,
    eventType: "participant_removed",
    userId: user.id,
  });

  revalidateAll(projectId);
  return { success: true };
}

export async function updateTaskParticipantRole(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const role = String(formData.get("role") ?? "") as TaskMemberRole;
  if (!id || !projectId || !ALLOWED_MEMBER_ROLES.includes(role)) return { error: "Rôle invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.participant.manage", projectId);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_task_members")
    .update({ role })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

// --- Champs personnalisés ---

export async function createCustomField(formData: FormData) {
  const projectId = String(formData.get("projectId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const fieldType = String(formData.get("fieldType") ?? "") as CustomFieldType;
  const description = String(formData.get("description") ?? "").trim() || null;
  const optionsRaw = String(formData.get("options") ?? "").trim();
  const isRequired = formData.get("isRequired") === "true";
  const showInList = formData.get("showInList") === "true";
  if (!projectId || !name || !fieldType) return { error: "Nom et type sont requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.custom_field.manage", projectId);
  if (!access.ok) return { error: access.error };

  const options = optionsRaw
    ? optionsRaw
        .split("\n")
        .map((o) => o.trim())
        .filter(Boolean)
    : [];

  const { data: existing } = await supabase
    .from("client_project_custom_fields")
    .select("position")
    .eq("project_id", projectId)
    .order("position", { ascending: false })
    .limit(1);
  const nextPosition = (existing?.[0]?.position ?? 0) + 1;

  const { error } = await supabase.from("client_project_custom_fields").insert({
    project_id: projectId,
    name,
    description,
    field_type: fieldType,
    options,
    is_required: isRequired,
    show_in_list: showInList,
    position: nextPosition,
    created_by_user_id: user.id,
    workspace_id: workspace.id,
  });
  if (error) {
    if (isMissingTableError(error.code)) return { error: "Les champs personnalisés nécessitent la migration de base de données 0021." };
    return { error: error.message };
  }

  revalidateAll(projectId);
  return { success: true };
}

export async function archiveCustomField(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  if (!id || !projectId) return { error: "Champ invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "client_project.custom_field.manage", projectId);
  if (!access.ok) return { error: access.error };

  const { error } = await supabase
    .from("client_project_custom_fields")
    .update({ is_active: false })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}

export async function setCustomFieldValue(formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const customFieldId = String(formData.get("customFieldId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const fieldType = String(formData.get("fieldType") ?? "") as CustomFieldType;
  if (!taskId || !customFieldId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const task = await taskBelongsToWorkspace(supabase, taskId, workspace.id);
  if (!task) return { error: "Tâche introuvable." };
  const access = await assertCanManageClientProject(supabase, workspace.id, user.id, workspace.role, "task.update", task.project_id);
  if (!access.ok) return { error: access.error };

  const patch: Record<string, unknown> = {
    task_id: taskId,
    project_id: task.project_id,
    custom_field_id: customFieldId,
    updated_by_user_id: user.id,
    workspace_id: workspace.id,
    value_text: null,
    value_number: null,
    value_date: null,
    value_boolean: null,
    value_json: null,
  };

  const raw = String(formData.get("value") ?? "");
  switch (fieldType) {
    case "text":
    case "long_text":
    case "user":
      patch.value_text = raw.trim() || null;
      break;
    case "number":
    case "amount":
    case "percent":
      patch.value_number = raw.trim() ? Number(raw) : null;
      break;
    case "date":
      patch.value_date = raw.trim() || null;
      break;
    case "checkbox":
      patch.value_boolean = raw === "true";
      break;
    case "select":
      patch.value_text = raw.trim() || null;
      break;
    default:
      return { error: "Type de champ invalide." };
  }

  const { error } = await supabase
    .from("client_project_task_custom_values")
    .upsert(patch, { onConflict: "task_id,custom_field_id" });
  if (error) return { error: error.message };

  revalidateAll(projectId);
  return { success: true };
}
