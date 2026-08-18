import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingColumnError, isMissingTableError } from "@/lib/supabase/errors";
import { assertCanAccessClientProject } from "./permissions";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";
import type {
  ClientProject,
  ClientProjectBlocker,
  ClientProjectCustomField,
  ClientProjectDocument,
  ClientProjectMilestone,
  ClientProjectSection,
  ClientProjectTask,
  ClientProjectTaskComment,
  ClientProjectTaskCustomValue,
  ClientProjectTaskMember,
  ClientTaskStatus,
  DependencyCancelledDecision,
} from "./types";

const PROJECT_COLUMNS =
  "id, workspace_id, client_id, deal_id, proposal_id, quote_id, subscription_id, template_id, name, description, objective, expected_outcome, status, priority, project_owner_user_id, client_contact_id, start_date, due_date, completed_at, visibility, created_by, updated_by, created_at, updated_at, archived_at, " +
  "owner:profiles!client_projects_project_owner_user_id_fkey(id, full_name, email, avatar_url), " +
  "client:prospects!client_projects_client_id_fkey(id, first_name, last_name, company)";

function unwrapRef<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function normalizeProject(row: Record<string, unknown>): ClientProject {
  return {
    ...(row as Omit<ClientProject, "owner" | "client">),
    owner: unwrapRef(row.owner as ClientProject["owner"] | ClientProject["owner"][] | null),
    client: unwrapRef(row.client as ClientProject["client"] | ClientProject["client"][] | null),
  } as ClientProject;
}

async function filterVisibleProjects(
  supabase: SupabaseClient,
  projects: ClientProject[],
  userId: string,
  canSeeAllConfidential: boolean
) {
  if (canSeeAllConfidential) return projects;

  const confidentialIds = projects.filter((p) => p.visibility === "confidential").map((p) => p.id);
  if (confidentialIds.length === 0) return projects;

  const { data: memberships } = await supabase
    .from("client_project_members")
    .select("project_id")
    .in("project_id", confidentialIds)
    .eq("user_id", userId);
  const visibleIds = new Set((memberships ?? []).map((m) => m.project_id as string));

  return projects.filter(
    (p) => p.visibility === "standard" || p.project_owner_user_id === userId || visibleIds.has(p.id)
  );
}

export async function getClientProjects(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  canSeeAllConfidential: boolean,
  options?: { includeArchived?: boolean }
) {
  let query = supabase.from("client_projects").select(PROJECT_COLUMNS).eq("workspace_id", workspaceId);
  if (!options?.includeArchived) query = query.neq("status", "archived");

  const { data, error } = await query.order("updated_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }

  const projects = ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeProject);
  return filterVisibleProjects(supabase, projects, userId, canSeeAllConfidential);
}

export async function getClientProjectById(
  supabase: SupabaseClient,
  workspaceId: string,
  projectId: string,
  viewer: { userId: string; role: WorkspaceMemberRole }
) {
  const { data, error } = await supabase
    .from("client_projects")
    .select(PROJECT_COLUMNS)
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return null;
    throw error;
  }
  if (!data) return null;

  const project = normalizeProject(data as unknown as Record<string, unknown>);
  const allowed = await assertCanAccessClientProject(supabase, workspaceId, viewer.userId, viewer.role, project);
  return allowed ? project : null;
}

export async function getProjectSections(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_sections")
    .select("id, project_id, name, description, position, due_date, created_at, updated_at")
    .eq("project_id", projectId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ClientProjectSection[];
}

const TASK_COLUMNS =
  "id, workspace_id, project_id, section_id, parent_task_id, title, description, validation_criteria, depth, status, priority, assignee_user_id, created_by, start_date, due_date, completed_at, position, weight, created_at, updated_at, dependency_blocked, needs_dependency_review, force_started_at, force_started_by, force_start_reason, " +
  "assignee:profiles!client_project_tasks_assignee_user_id_fkey(id, full_name, email, avatar_url), " +
  "project:client_projects(id, name)";

function normalizeTask(row: Record<string, unknown>): ClientProjectTask {
  return {
    ...(row as Omit<ClientProjectTask, "assignee" | "project">),
    assignee: unwrapRef(row.assignee as ClientProjectTask["assignee"] | ClientProjectTask["assignee"][] | null),
    project: unwrapRef(row.project as ClientProjectTask["project"] | ClientProjectTask["project"][] | null),
  } as ClientProjectTask;
}

export async function getProjectTasks(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select(TASK_COLUMNS)
    .eq("project_id", projectId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTask);
}

export async function getMyClientTasks(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select(TASK_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("assignee_user_id", userId)
    .neq("status", "cancelled")
    .order("due_date", { ascending: true, nullsFirst: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTask);
}

export type ClientTaskBreadcrumb = ClientProjectTask & {
  clientLabel: string | null;
  sectionName: string | null;
  parentTaskTitle: string | null;
};

const TASK_BREADCRUMB_COLUMNS =
  "id, workspace_id, project_id, section_id, parent_task_id, title, description, validation_criteria, depth, status, priority, assignee_user_id, created_by, start_date, due_date, completed_at, position, weight, created_at, updated_at, dependency_blocked, needs_dependency_review, force_started_at, force_started_by, force_start_reason, " +
  "assignee:profiles!client_project_tasks_assignee_user_id_fkey(id, full_name, email, avatar_url), " +
  "project:client_projects(id, name, client:prospects!client_projects_client_id_fkey(id, first_name, last_name, company)), " +
  "section:client_project_sections(name)";

export async function getMyClientTasksWithBreadcrumb(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select(TASK_BREADCRUMB_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("assignee_user_id", userId)
    .neq("status", "cancelled")
    .order("due_date", { ascending: true, nullsFirst: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }

  const rows = (data ?? []) as unknown as Record<string, unknown>[];
  const parentIds = [...new Set(rows.map((r) => r.parent_task_id as string | null).filter((id): id is string => !!id))];
  let parentTitleById = new Map<string, string>();
  if (parentIds.length > 0) {
    const { data: parents } = await supabase.from("client_project_tasks").select("id, title").in("id", parentIds);
    parentTitleById = new Map((parents ?? []).map((p) => [p.id as string, p.title as string]));
  }

  return rows.map((row) => {
    const project = unwrapRef(row.project as { id: string; name: string; client: unknown } | { id: string; name: string; client: unknown }[] | null);
    const clientRow = project
      ? (unwrapRef(project.client as { first_name?: string; last_name?: string; company?: string | null } | { first_name?: string; last_name?: string; company?: string | null }[] | null))
      : null;
    const section = unwrapRef(row.section as { name: string } | { name: string }[] | null);
    const parentTaskId = row.parent_task_id as string | null;
    return {
      ...(row as Omit<ClientProjectTask, "assignee" | "project">),
      assignee: unwrapRef(row.assignee as ClientProjectTask["assignee"] | ClientProjectTask["assignee"][] | null),
      project: project ? { id: project.id, name: project.name } : null,
      clientLabel: clientRow ? clientRow.company || `${clientRow.first_name ?? ""} ${clientRow.last_name ?? ""}`.trim() : null,
      sectionName: section?.name ?? null,
      parentTaskTitle: parentTaskId ? (parentTitleById.get(parentTaskId) ?? null) : null,
    } as unknown as ClientTaskBreadcrumb;
  });
}

export async function getMyClientMentionedComments(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase
    .from("client_project_task_comments")
    .select(
      "id, task_id, project_id, content, created_at, mentioned_user_ids, author:profiles(id, full_name, email), task:client_project_tasks(id, title)"
    )
    .eq("workspace_id", workspaceId)
    .contains("mentioned_user_ids", [userId])
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    author: unwrapRef(row.author as { id: string; full_name: string | null; email: string | null } | null),
    task: unwrapRef(row.task as { id: string; title: string } | null),
  })) as {
    id: string;
    task_id: string;
    project_id: string;
    content: string;
    created_at: string;
    author: { id: string; full_name: string | null; email: string | null } | null;
    task: { id: string; title: string } | null;
  }[];
}

export async function getMyClientUnblockedTasks(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase
    .from("client_project_task_dependencies")
    .select(
      "id, task:client_project_tasks!client_project_task_dependencies_task_id_fkey(id, title, status, assignee_user_id, project:client_projects(id, name)), blocker:client_project_tasks!client_project_task_dependencies_depends_on_task_id_fkey(status)"
    )
    .eq("workspace_id", workspaceId);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  type TaskRef = { id: string; title: string; status: string; assignee_user_id: string | null; project: { id: string; name: string } | null };
  type BlockerRef = { status: string };

  return ((data ?? []) as unknown as Record<string, unknown>[])
    .map((row) => ({
      task: unwrapRef(row.task as TaskRef | TaskRef[] | null),
      blocker: unwrapRef(row.blocker as BlockerRef | BlockerRef[] | null),
    }))
    .filter(
      (r): r is { task: TaskRef; blocker: BlockerRef } =>
        !!r.task && !!r.blocker && r.task.assignee_user_id === userId && r.task.status !== "done" && r.blocker.status === "done"
    )
    .map((r) => r.task);
}

export async function getDocumentsToValidateForOwner(supabase: SupabaseClient, workspaceId: string, projectIds: string[]) {
  if (projectIds.length === 0) return [];
  const { data, error } = await supabase
    .from("client_project_documents")
    .select(DOCUMENT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .in("project_id", projectIds)
    .eq("status", "to_validate")
    .is("archived_at", null);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeDocument);
}

export async function getMyClientMilestones(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase
    .from("client_project_milestones")
    .select(MILESTONE_COLUMNS + ", project:client_projects(id, name)")
    .eq("workspace_id", workspaceId)
    .eq("owner_user_id", userId)
    .not("status", "in", "(reached,abandoned)")
    .order("due_date", { ascending: true, nullsFirst: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    owner: unwrapRef(row.owner as ClientProjectMilestone["owner"] | ClientProjectMilestone["owner"][] | null),
    project: unwrapRef(row.project as { id: string; name: string } | { id: string; name: string }[] | null),
    taskIds: ((row.tasks as { task_id: string }[] | null) ?? []).map((t) => t.task_id),
  })) as unknown as (ClientProjectMilestone & { project: { id: string; name: string } | null })[];
}

const DOCUMENT_COLUMNS =
  "id, project_id, task_id, document_type, name, description, file_reference, external_url, mime_type, size_bytes, source_type, status, is_pinned, created_by, created_at, updated_at, archived_at, author:profiles!client_project_documents_created_by_fkey(id, full_name, email, avatar_url)";

function normalizeDocument(row: Record<string, unknown>): ClientProjectDocument {
  return {
    ...row,
    author: unwrapRef(row.author as ClientProjectDocument["author"] | ClientProjectDocument["author"][] | null),
  } as unknown as ClientProjectDocument;
}

export async function getProjectDocuments(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_documents")
    .select(DOCUMENT_COLUMNS)
    .eq("project_id", projectId)
    .is("archived_at", null)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeDocument);
}

export async function getTaskDocuments(supabase: SupabaseClient, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_documents")
    .select(DOCUMENT_COLUMNS)
    .eq("task_id", taskId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeDocument);
}

// Documents rattachés au projet (pas à une tâche précise) — utilisables pour
// "relier un document déjà présent dans le projet" à une tâche.
export async function getUnattachedProjectDocuments(supabase: SupabaseClient, projectId: string) {
  const docs = await getProjectDocuments(supabase, projectId);
  return docs.filter((d) => !d.task_id);
}

export type ClientProjectActivityEntry = {
  id: string;
  entity_type: "project" | "section" | "task" | "document";
  entity_id: string;
  event_type: string;
  user_id: string;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  actor: { id: string; full_name: string | null; email: string | null } | null;
};

export async function getProjectActivity(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_activity_logs")
    .select("id, entity_type, entity_id, event_type, user_id, old_value, new_value, created_at, actor:profiles(id, full_name, email)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    actor: unwrapRef(
      row.actor as
        | { id: string; full_name: string | null; email: string | null }
        | { id: string; full_name: string | null; email: string | null }[]
        | null
    ),
  })) as unknown as ClientProjectActivityEntry[];
}

export function projectsByOwner(projects: ClientProject[], userId: string): ClientProject[] {
  return projects.filter((p) => p.project_owner_user_id === userId);
}

export type ClientProjectTemplate = {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  status: string;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export async function getClientProjectTaskById(supabase: SupabaseClient, workspaceId: string, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select(TASK_COLUMNS)
    .eq("id", taskId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return null;
    throw error;
  }
  return data ? normalizeTask(data as unknown as Record<string, unknown>) : null;
}

export async function getChildTasks(supabase: SupabaseClient, parentTaskId: string) {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select(TASK_COLUMNS)
    .eq("parent_task_id", parentTaskId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTask);
}

const MILESTONE_COLUMNS =
  "id, project_id, section_id, name, description, owner_user_id, status, due_date, completed_at, validation_comment, position, created_at, updated_at, " +
  "owner:profiles!client_project_milestones_owner_user_id_fkey(id, full_name, email, avatar_url), " +
  "tasks:client_project_milestone_tasks(task_id)";

export async function getProjectMilestones(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_milestones")
    .select(MILESTONE_COLUMNS)
    .eq("project_id", projectId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    owner: unwrapRef(row.owner as ClientProjectMilestone["owner"] | ClientProjectMilestone["owner"][] | null),
    taskIds: ((row.tasks as { task_id: string }[] | null) ?? []).map((t) => t.task_id),
  })) as unknown as ClientProjectMilestone[];
}

export type DependencyTaskRef = {
  id: string;
  title: string;
  status: ClientTaskStatus;
  due_date: string | null;
  assignee: { id: string; full_name: string | null; email: string | null } | null;
};

export async function getTaskDependencies(supabase: SupabaseClient, taskId: string) {
  const [{ data: blockedByRows, error: e1 }, { data: blocksRows, error: e2 }] = await Promise.all([
    supabase
      .from("client_project_task_dependencies")
      .select(
        "id, task_id, depends_on_task_id, dependency_type, cancelled_decision, created_at, blocker:client_project_tasks!client_project_task_dependencies_depends_on_task_id_fkey(id, title, status, due_date, assignee:profiles!client_project_tasks_assignee_user_id_fkey(id, full_name, email))"
      )
      .eq("task_id", taskId),
    supabase
      .from("client_project_task_dependencies")
      .select(
        "id, task_id, depends_on_task_id, dependency_type, cancelled_decision, created_at, blocked:client_project_tasks!client_project_task_dependencies_task_id_fkey(id, title, status, due_date, assignee:profiles!client_project_tasks_assignee_user_id_fkey(id, full_name, email))"
      )
      .eq("depends_on_task_id", taskId),
  ]);

  if (e1 || e2) {
    if (isMissingTableError(e1?.code ?? e2?.code) || isMissingColumnError(e1?.code ?? e2?.code)) return { blockedBy: [], blocks: [] };
    throw e1 ?? e2;
  }

  return {
    // Tâches qui bloquent CETTE tâche (doivent être terminées avant).
    blockedBy: ((blockedByRows ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
      dependencyId: row.id as string,
      cancelledDecision: row.cancelled_decision as DependencyCancelledDecision | null,
      task: unwrapRef(row.blocker as DependencyTaskRef | DependencyTaskRef[] | null),
    })),
    // Tâches que CETTE tâche bloque.
    blocks: ((blocksRows ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
      dependencyId: row.id as string,
      cancelledDecision: row.cancelled_decision as DependencyCancelledDecision | null,
      task: unwrapRef(row.blocked as DependencyTaskRef | DependencyTaskRef[] | null),
    })),
  };
}

const BLOCKER_COLUMNS =
  "id, project_id, task_id, title, description, blocker_type, severity, status, owner_user_id, resolver_user_id, impact, next_action, detected_at, target_resolution_date, resolved_at, resolution, created_at, updated_at, " +
  "owner:profiles!client_project_blockers_owner_user_id_fkey(id, full_name, email, avatar_url), " +
  "resolver:profiles!client_project_blockers_resolver_user_id_fkey(id, full_name, email, avatar_url), " +
  "task:client_project_tasks(id, title)";

function normalizeBlocker(row: Record<string, unknown>): ClientProjectBlocker {
  return {
    ...row,
    owner: unwrapRef(row.owner as ClientProjectBlocker["owner"] | ClientProjectBlocker["owner"][] | null),
    resolver: unwrapRef(row.resolver as ClientProjectBlocker["resolver"] | ClientProjectBlocker["resolver"][] | null),
    task: unwrapRef(row.task as ClientProjectBlocker["task"] | ClientProjectBlocker["task"][] | null),
  } as unknown as ClientProjectBlocker;
}

export async function getTaskBlockers(supabase: SupabaseClient, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_blockers")
    .select(BLOCKER_COLUMNS)
    .eq("task_id", taskId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeBlocker);
}

export async function getProjectBlockers(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_blockers")
    .select(BLOCKER_COLUMNS)
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeBlocker);
}

export async function getTaskComments(supabase: SupabaseClient, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_task_comments")
    .select(
      "id, task_id, project_id, user_id, parent_comment_id, content, mentioned_user_ids, created_at, updated_at, deleted_at, author:profiles(id, full_name, email, avatar_url)"
    )
    .eq("task_id", taskId)
    // Pas de filtre deleted_at ici : un commentaire supprimé (soft-delete)
    // doit rester récupérable pour que ses réponses (parent_comment_id)
    // gardent leur contexte — masquer plutôt que retirer, cf. P9 solidification.
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    author: unwrapRef(row.author as ClientProjectTaskComment["author"] | ClientProjectTaskComment["author"][] | null),
  })) as unknown as ClientProjectTaskComment[];
}

export async function getTaskActivity(supabase: SupabaseClient, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_activity_logs")
    .select("id, entity_type, entity_id, event_type, user_id, old_value, new_value, created_at, actor:profiles(id, full_name, email)")
    .eq("entity_id", taskId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    actor: unwrapRef(
      row.actor as
        | { id: string; full_name: string | null; email: string | null }
        | { id: string; full_name: string | null; email: string | null }[]
        | null
    ),
  })) as unknown as ClientProjectActivityEntry[];
}

export async function getClientProjectTemplates(supabase: SupabaseClient, workspaceId: string) {
  const { data, error } = await supabase
    .from("client_project_templates")
    .select("id, workspace_id, name, description, status, created_by, created_at, updated_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ClientProjectTemplate[];
}

// --- Participants de tâche (distincts du responsable principal) ---

const TASK_MEMBER_COLUMNS = "id, task_id, user_id, role, created_at, user:profiles(id, full_name, email, avatar_url)";

function normalizeTaskMember(row: Record<string, unknown>): ClientProjectTaskMember {
  return {
    ...row,
    user: unwrapRef(row.user as ClientProjectTaskMember["user"] | ClientProjectTaskMember["user"][] | null),
  } as unknown as ClientProjectTaskMember;
}

export async function getTaskMembers(supabase: SupabaseClient, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_task_members")
    .select(TASK_MEMBER_COLUMNS)
    .eq("task_id", taskId)
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTaskMember);
}

// Charge les participants de TOUTES les tâches d'un projet en une requête,
// pour l'affichage en liste (évite un aller-retour par ligne).
export async function getProjectTaskMembers(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase.from("client_project_task_members").select(TASK_MEMBER_COLUMNS).eq("project_id", projectId);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTaskMember);
}

// --- Champs personnalisés ---

const CUSTOM_FIELD_COLUMNS =
  "id, project_id, template_id, name, description, field_type, options, default_value, is_required, position, show_in_list, show_in_detail, is_active, created_by_user_id, created_at, updated_at";

export async function getProjectCustomFields(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_custom_fields")
    .select(CUSTOM_FIELD_COLUMNS)
    .eq("project_id", projectId)
    .eq("is_active", true)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ClientProjectCustomField[];
}

const CUSTOM_VALUE_COLUMNS =
  "id, task_id, custom_field_id, value_text, value_number, value_date, value_boolean, value_json";

export async function getTaskCustomValues(supabase: SupabaseClient, taskId: string) {
  const { data, error } = await supabase
    .from("client_project_task_custom_values")
    .select(CUSTOM_VALUE_COLUMNS)
    .eq("task_id", taskId);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ClientProjectTaskCustomValue[];
}

export async function getProjectCustomValues(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("client_project_task_custom_values")
    .select(CUSTOM_VALUE_COLUMNS)
    .eq("project_id", projectId);
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ClientProjectTaskCustomValue[];
}
