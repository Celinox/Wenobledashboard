import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";
import type {
  InternalProject,
  InternalProjectMember,
  InternalTask,
  ProjectMemberRole,
  ProjectStatus,
} from "./types";

const PROJECT_COLUMNS =
  "id, workspace_id, name, description, objective, expected_outcome, status, priority, dri_user_id, backup_dri_user_id, start_date, due_date, completed_at, confidentiality_level, created_by, updated_by, created_at, updated_at, archived_at, " +
  "dri:profiles!internal_projects_dri_user_id_fkey(id, full_name, email, avatar_url), " +
  "backup_dri:profiles!internal_projects_backup_dri_user_id_fkey(id, full_name, email, avatar_url)";

function unwrapRef<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function normalizeProject(row: Record<string, unknown>): InternalProject {
  return {
    ...(row as Omit<InternalProject, "dri" | "backup_dri">),
    dri: unwrapRef(row.dri as InternalProject["dri"] | InternalProject["dri"][] | null),
    backup_dri: unwrapRef(row.backup_dri as InternalProject["backup_dri"] | InternalProject["backup_dri"][] | null),
  } as InternalProject;
}

// Un projet confidentiel n'est visible que par son DRI/DRI suppléant, ses
// membres (internal_project_members), ou un owner/admin du workspace — filtré
// ici plutôt qu'en RLS (RLS reste permissive comme partout ailleurs dans
// l'app ; voir commentaire de migration 0017).
async function filterVisibleProjects(
  supabase: SupabaseClient,
  projects: InternalProject[],
  userId: string,
  canSeeAllConfidential: boolean
) {
  if (canSeeAllConfidential) return projects;

  const confidentialIds = projects.filter((p) => p.confidentiality_level === "confidential").map((p) => p.id);
  if (confidentialIds.length === 0) return projects;

  const { data: memberships } = await supabase
    .from("internal_project_members")
    .select("project_id")
    .in("project_id", confidentialIds)
    .eq("user_id", userId);
  const visibleConfidentialIds = new Set((memberships ?? []).map((m) => m.project_id as string));

  return projects.filter(
    (p) =>
      p.confidentiality_level === "standard" ||
      p.dri_user_id === userId ||
      p.backup_dri_user_id === userId ||
      visibleConfidentialIds.has(p.id)
  );
}

export async function getInternalProjects(
  supabase: SupabaseClient,
  workspaceId: string,
  userId: string,
  canSeeAllConfidential: boolean,
  options?: { includeArchived?: boolean }
) {
  let query = supabase.from("internal_projects").select(PROJECT_COLUMNS).eq("workspace_id", workspaceId);
  if (!options?.includeArchived) query = query.neq("status", "archived");

  const { data, error } = await query.order("updated_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }

  const projects = ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeProject);
  return filterVisibleProjects(supabase, projects, userId, canSeeAllConfidential);
}

export async function getInternalProjectById(supabase: SupabaseClient, workspaceId: string, projectId: string) {
  const { data, error } = await supabase
    .from("internal_projects")
    .select(PROJECT_COLUMNS)
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data ? normalizeProject(data as unknown as Record<string, unknown>) : null;
}

export async function getProjectMembers(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("internal_project_members")
    .select("id, project_id, user_id, role, profile:profiles(id, full_name, email, avatar_url)")
    .eq("project_id", projectId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...row,
    profile: unwrapRef(row.profile as InternalProjectMember["profile"] | InternalProjectMember["profile"][] | null),
  })) as unknown as InternalProjectMember[];
}

const TASK_COLUMNS =
  "id, workspace_id, project_id, parent_task_id, title, description, status, priority, assignee_user_id, created_by, start_date, due_date, personal_planned_date, completed_at, effort_estimate, created_at, updated_at, " +
  "assignee:profiles!internal_tasks_assignee_user_id_fkey(id, full_name, email, avatar_url), " +
  "project:internal_projects(id, name)";

function normalizeTask(row: Record<string, unknown>): InternalTask {
  return {
    ...(row as Omit<InternalTask, "assignee" | "project">),
    assignee: unwrapRef(row.assignee as InternalTask["assignee"] | InternalTask["assignee"][] | null),
    project: unwrapRef(row.project as InternalTask["project"] | InternalTask["project"][] | null),
  } as InternalTask;
}

export async function getProjectTasks(supabase: SupabaseClient, projectId: string) {
  const { data, error } = await supabase
    .from("internal_tasks")
    .select(TASK_COLUMNS)
    .eq("project_id", projectId)
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTask);
}

export async function getMyTasks(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase
    .from("internal_tasks")
    .select(TASK_COLUMNS)
    .eq("workspace_id", workspaceId)
    .eq("assignee_user_id", userId)
    .neq("status", "cancelled")
    .order("due_date", { ascending: true, nullsFirst: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTask);
}

export async function getTasksByAssignees(supabase: SupabaseClient, workspaceId: string) {
  const { data, error } = await supabase
    .from("internal_tasks")
    .select(TASK_COLUMNS)
    .eq("workspace_id", workspaceId)
    .neq("status", "cancelled")
    .not("assignee_user_id", "is", null);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(normalizeTask);
}

export type ProjectActivityEntry = {
  id: string;
  entity_type: "project" | "task";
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
    .from("internal_activity_logs")
    .select("id, entity_type, entity_id, event_type, user_id, old_value, new_value, created_at, actor:profiles(id, full_name, email)")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) {
    if (isMissingTableError(error.code)) return [];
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
  })) as unknown as ProjectActivityEntry[];
}

export const OWNER_ADMIN_ROLES = ["owner", "admin"];

export function projectsAtRisk(projects: InternalProject[]): InternalProject[] {
  return projects.filter((p) => p.status === "at_risk" || p.status === "blocked");
}

export function projectsByDri(projects: InternalProject[], userId: string): InternalProject[] {
  return projects.filter((p) => p.dri_user_id === userId);
}

export type { ProjectStatus, ProjectMemberRole };
