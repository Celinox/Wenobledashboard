import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { IntegrationCapability, IntegrationLog, IntegrationProvider, WorkspaceIntegration } from "./types";

export async function getProviders(supabase: SupabaseClient): Promise<IntegrationProvider[]> {
  const { data, error } = await supabase
    .from("integration_providers")
    .select("*")
    .order("name", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as IntegrationProvider[];
}

const INTEGRATION_COLUMNS =
  "id, workspace_id, provider_id, name, status, auth_type, is_personal, owner_user_id, credentials_reference, external_account_id, external_account_name, configuration, scopes, last_connected_at, last_checked_at, last_sync_at, last_error_at, last_error_code, last_error_message, created_by_user_id, updated_by_user_id, created_at, updated_at, deleted_at, provider:integration_providers(*), owner:profiles!workspace_integrations_owner_user_id_fkey(id, full_name, email), created_by:profiles!workspace_integrations_created_by_user_id_fkey(id, full_name, email)";

export async function getWorkspaceIntegrations(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<WorkspaceIntegration[]> {
  const { data, error } = await supabase
    .from("workspace_integrations")
    .select(INTEGRATION_COLUMNS)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as WorkspaceIntegration[];
}

export async function getWorkspaceIntegrationById(
  supabase: SupabaseClient,
  id: string,
  workspaceId: string
): Promise<WorkspaceIntegration | null> {
  const { data, error } = await supabase
    .from("workspace_integrations")
    .select(INTEGRATION_COLUMNS)
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data as unknown as WorkspaceIntegration | null;
}

export async function getCapabilities(
  supabase: SupabaseClient,
  workspaceIntegrationId: string
): Promise<IntegrationCapability[]> {
  const { data, error } = await supabase
    .from("integration_capabilities")
    .select("*")
    .eq("workspace_integration_id", workspaceIntegrationId)
    .order("name", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as IntegrationCapability[];
}

export async function getLogsForIntegration(
  supabase: SupabaseClient,
  workspaceIntegrationId: string,
  limit = 50
): Promise<IntegrationLog[]> {
  const { data, error } = await supabase
    .from("integration_logs")
    .select("id, workspace_id, workspace_integration_id, level, event_type, message, metadata, created_by_user_id, created_at, created_by:profiles(id, full_name, email)")
    .eq("workspace_integration_id", workspaceIntegrationId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as IntegrationLog[];
}

export async function getLogsForWorkspace(
  supabase: SupabaseClient,
  workspaceId: string,
  limit = 100
): Promise<IntegrationLog[]> {
  const { data, error } = await supabase
    .from("integration_logs")
    .select("id, workspace_id, workspace_integration_id, level, event_type, message, metadata, created_by_user_id, created_at, created_by:profiles(id, full_name, email)")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as IntegrationLog[];
}
