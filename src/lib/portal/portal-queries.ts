import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import {
  CLIENT_MILESTONE_STATUS_LABELS,
  CLIENT_TASK_STATUS_LABELS,
  type Approval,
  type TimelineEvent,
} from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export type PortalProjectSummary = {
  id: string;
  name: string;
  status: string;
  client_company: string | null;
  portal_status: string;
  portal_title: string | null;
};

export async function getPortalProjectsForUser(supabase: SupabaseClient, portalUserId: string): Promise<PortalProjectSummary[]> {
  const { data, error } = await supabase
    .from("client_project_portal_members")
    .select(
      "project:client_projects(id, name, status, client:prospects!client_projects_client_id_fkey(company)), portal:client_project_portals(status, title)"
    )
    .eq("portal_user_id", portalUserId)
    .eq("status", "active");
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[])
    .map((row) => {
      const project = unwrapRef(row.project as Record<string, unknown> | Record<string, unknown>[] | null);
      const portal = unwrapRef(row.portal as Record<string, unknown> | Record<string, unknown>[] | null);
      if (!project) return null;
      const client = unwrapRef(project.client as Record<string, unknown> | Record<string, unknown>[] | null);
      const portalStatus = (portal?.status as string) ?? "not_activated";
      if (portalStatus !== "active" && portalStatus !== "archived") return null;
      return {
        id: project.id as string,
        name: project.name as string,
        status: project.status as string,
        client_company: (client?.company as string | null) ?? null,
        portal_status: portalStatus,
        portal_title: (portal?.title as string | null) ?? null,
      };
    })
    .filter((p): p is PortalProjectSummary => Boolean(p));
}

export async function getPortalProjectOverview(supabase: SupabaseClient, projectId: string) {
  const { data: project } = await supabase
    .from("client_projects")
    .select(
      "id, name, status, due_date, client:prospects!client_projects_client_id_fkey(company), owner:profiles!client_projects_project_owner_user_id_fkey(full_name)"
    )
    .eq("id", projectId)
    .maybeSingle();
  const { data: portal } = await supabase.from("client_project_portals").select("*").eq("project_id", projectId).maybeSingle();

  const projectRow = project as unknown as Record<string, unknown> | null;
  const client = projectRow ? unwrapRef(projectRow.client as Record<string, unknown> | Record<string, unknown>[] | null) : null;
  const owner = projectRow ? unwrapRef(projectRow.owner as Record<string, unknown> | Record<string, unknown>[] | null) : null;

  return {
    project: projectRow
      ? {
          id: projectRow.id as string,
          name: projectRow.name as string,
          status: projectRow.status as string,
          due_date: projectRow.due_date as string | null,
          client_company: (client?.company as string | null) ?? null,
          owner_name: (owner?.full_name as string | null) ?? null,
        }
      : null,
    portal,
  };
}

export async function getPortalTimeline(supabase: SupabaseClient, projectId: string): Promise<TimelineEvent[]> {
  const { data, error } = await supabase
    .from("client_project_timeline_events")
    .select("*")
    .eq("project_id", projectId)
    .eq("publication_status", "published")
    .order("position", { ascending: true })
    .order("event_date", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as TimelineEvent[];
}

export type PortalMilestone = {
  id: string;
  name: string;
  due_date: string | null;
  status_label: string;
  description: string | null;
};

export async function getPortalMilestones(supabase: SupabaseClient, projectId: string): Promise<PortalMilestone[]> {
  const { data, error } = await supabase
    .from("client_project_milestones")
    .select("id, name, status, due_date, client_title, client_description")
    .eq("project_id", projectId)
    .eq("client_visibility", "client")
    .eq("publication_status", "published")
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    name: (row.client_title as string | null) || (row.name as string),
    due_date: row.due_date as string | null,
    status_label: CLIENT_MILESTONE_STATUS_LABELS[row.status as string] ?? (row.status as string),
    description: row.client_description as string | null,
  }));
}

export type PortalTask = {
  id: string;
  title: string;
  status_label: string;
  due_date: string | null;
  description: string | null;
  action_needed: string | null;
};

export async function getPortalTasks(supabase: SupabaseClient, projectId: string): Promise<PortalTask[]> {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select("id, title, status, due_date, client_title, client_description, client_status_label, client_action_needed")
    .eq("project_id", projectId)
    .eq("client_visibility", "client")
    .eq("publication_status", "published")
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    title: (row.client_title as string | null) || (row.title as string),
    status_label: (row.client_status_label as string | null) || CLIENT_TASK_STATUS_LABELS[row.status as string] || (row.status as string),
    due_date: row.due_date as string | null,
    description: row.client_description as string | null,
    action_needed: row.client_action_needed as string | null,
  }));
}

export type PortalDocument = {
  id: string;
  name: string;
  document_type: string;
  external_url: string | null;
  file_reference: string | null;
  created_at: string;
};

export async function getPortalDocuments(supabase: SupabaseClient, projectId: string): Promise<PortalDocument[]> {
  const { data, error } = await supabase
    .from("client_project_documents")
    .select("id, name, document_type, external_url, file_reference, created_at")
    .eq("project_id", projectId)
    .eq("client_visibility", "client")
    .eq("publication_status", "published")
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as PortalDocument[];
}

export async function getPortalApprovals(supabase: SupabaseClient, projectId: string): Promise<Approval[]> {
  const { data, error } = await supabase
    .from("client_project_approvals")
    .select("*")
    .eq("project_id", projectId)
    .neq("status", "draft")
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as Approval[];
}

export type PortalComment = {
  id: string;
  task_id: string;
  content: string;
  created_at: string;
  author_name: string;
  author_is_client: boolean;
};

export async function getPortalTaskComments(supabase: SupabaseClient, taskId: string): Promise<PortalComment[]> {
  const { data, error } = await supabase
    .from("client_project_task_comments")
    .select(
      "id, task_id, content, created_at, author_type, user:profiles(full_name), portal_user:portal_users(first_name, last_name, email)"
    )
    .eq("task_id", taskId)
    .eq("visibility", "client")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => {
    const isClient = row.author_type === "portal_user";
    const user = unwrapRef(row.user as Record<string, unknown> | Record<string, unknown>[] | null);
    const portalUser = unwrapRef(row.portal_user as Record<string, unknown> | Record<string, unknown>[] | null);
    const authorName = isClient
      ? [portalUser?.first_name, portalUser?.last_name].filter(Boolean).join(" ") || (portalUser?.email as string) || "Vous"
      : (user?.full_name as string | null) || "Équipe Wenoble";
    return {
      id: row.id as string,
      task_id: row.task_id as string,
      content: row.content as string,
      created_at: row.created_at as string,
      author_name: authorName,
      author_is_client: isClient,
    };
  });
}
