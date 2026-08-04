import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import type { Approval, ApprovalResponse, PortalConfig, PortalMember, TimelineEvent } from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export async function getPortalConfig(supabase: SupabaseClient, projectId: string): Promise<PortalConfig | null> {
  const { data, error } = await supabase.from("client_project_portals").select("*").eq("project_id", projectId).maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data as PortalConfig | null;
}

export async function getPortalMembers(supabase: SupabaseClient, projectId: string): Promise<PortalMember[]> {
  const { data, error } = await supabase
    .from("client_project_portal_members")
    .select("*, portal_user:portal_users(id, email, first_name, last_name, status)")
    .eq("project_id", projectId)
    .neq("status", "removed")
    .order("invited_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as PortalMember),
    portal_user: unwrapRef(row.portal_user as PortalMember["portal_user"] | PortalMember["portal_user"][] | null),
  }));
}

export async function getTimelineEvents(supabase: SupabaseClient, projectId: string): Promise<TimelineEvent[]> {
  const { data, error } = await supabase
    .from("client_project_timeline_events")
    .select("*")
    .eq("project_id", projectId)
    .order("position", { ascending: true })
    .order("event_date", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as TimelineEvent[];
}

export async function getApprovals(supabase: SupabaseClient, projectId: string): Promise<Approval[]> {
  const { data, error } = await supabase
    .from("client_project_approvals")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as Approval[];
}

export async function getApprovalResponses(supabase: SupabaseClient, approvalId: string): Promise<ApprovalResponse[]> {
  const { data, error } = await supabase
    .from("client_project_approval_responses")
    .select("*, portal_user:portal_users(id, email, first_name, last_name, status)")
    .eq("approval_id", approvalId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as ApprovalResponse),
    portal_user: unwrapRef(row.portal_user as ApprovalResponse["portal_user"] | ApprovalResponse["portal_user"][] | null),
  }));
}

export type ShareableTask = {
  id: string;
  title: string;
  status: string;
  due_date: string | null;
  client_visibility: "internal" | "client";
  publication_status: "draft" | "published";
  client_title: string | null;
  client_description: string | null;
  client_status_label: string | null;
  client_action_needed: string | null;
};

export async function getShareableTasks(supabase: SupabaseClient, projectId: string): Promise<ShareableTask[]> {
  const { data, error } = await supabase
    .from("client_project_tasks")
    .select("id, title, status, due_date, client_visibility, publication_status, client_title, client_description, client_status_label, client_action_needed")
    .eq("project_id", projectId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ShareableTask[];
}

export type ShareableMilestone = {
  id: string;
  name: string;
  status: string;
  due_date: string | null;
  client_visibility: "internal" | "client";
  publication_status: "draft" | "published";
  client_title: string | null;
  client_description: string | null;
};

export async function getShareableMilestones(supabase: SupabaseClient, projectId: string): Promise<ShareableMilestone[]> {
  const { data, error } = await supabase
    .from("client_project_milestones")
    .select("id, name, status, due_date, client_visibility, publication_status, client_title, client_description")
    .eq("project_id", projectId)
    .order("position", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ShareableMilestone[];
}

export type ShareableDocument = {
  id: string;
  name: string;
  document_type: string;
  client_visibility: "internal" | "client";
  publication_status: "draft" | "published";
};

export async function getShareableDocuments(supabase: SupabaseClient, projectId: string): Promise<ShareableDocument[]> {
  const { data, error } = await supabase
    .from("client_project_documents")
    .select("id, name, document_type, client_visibility, publication_status")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code) || isMissingColumnError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as ShareableDocument[];
}
