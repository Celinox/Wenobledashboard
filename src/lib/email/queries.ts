import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { EmailDomain, EmailSender } from "./types";

export async function getEmailProviderConnection(supabase: SupabaseClient, workspaceId: string) {
  const { data, error } = await supabase
    .from("workspace_integrations")
    .select("id, status, external_account_name, last_connected_at, last_error_message, credentials_reference, provider:integration_providers!inner(slug)")
    .eq("workspace_id", workspaceId)
    .eq("provider.slug", "resend")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data;
}

export async function getEmailDomains(supabase: SupabaseClient, workspaceId: string): Promise<EmailDomain[]> {
  const { data, error } = await supabase
    .from("email_domains")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as EmailDomain[];
}

export async function getEmailSendersForDomain(supabase: SupabaseClient, emailDomainId: string): Promise<EmailSender[]> {
  const { data, error } = await supabase
    .from("email_senders")
    .select("*")
    .eq("email_domain_id", emailDomainId)
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as EmailSender[];
}

export type SendableEmailSender = EmailSender & { domain: string };

// Adresses réellement utilisables pour composer un e-mail — uniquement
// celles dont le domaine est vérifié (jamais une adresse sur un domaine
// pending/failed, même si la ligne existe).
export async function getSendableEmailSenders(supabase: SupabaseClient, workspaceId: string): Promise<SendableEmailSender[]> {
  const { data, error } = await supabase
    .from("email_senders")
    .select("*, email_domain:email_domains!inner(domain, status, workspace_id)")
    .eq("workspace_id", workspaceId)
    .eq("email_domain.status", "verified")
    .order("is_default", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown[]).map((row) => {
    const r = row as EmailSender & { email_domain: { domain: string } | { domain: string }[] };
    const domain = Array.isArray(r.email_domain) ? r.email_domain[0]?.domain : r.email_domain?.domain;
    return { ...r, domain } as SendableEmailSender;
  });
}
