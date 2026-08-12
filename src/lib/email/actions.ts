"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireEmailManager } from "./permissions";
import { encryptSecret, decryptSecret } from "@/lib/integrations/secrets";
import { ResendEmailAdapter } from "./adapters/resend";

const adapter = new ResendEmailAdapter();

function revalidateAll() {
  revalidatePath("/parametres/email");
}

async function log(
  supabase: SupabaseClient,
  params: {
    workspaceId: string;
    workspaceIntegrationId?: string | null;
    level: "info" | "warning" | "error";
    eventType: string;
    message: string;
    userId: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  await supabase.from("integration_logs").insert({
    workspace_id: params.workspaceId,
    workspace_integration_id: params.workspaceIntegrationId ?? null,
    level: params.level,
    event_type: params.eventType,
    message: params.message,
    metadata: params.metadata ?? {},
    created_by_user_id: params.userId,
  });
}

// Connecte (ou reconfigure) le fournisseur Resend du workspace — clé API
// testée réellement avant d'être marquée "connectée", jamais de statut
// optimiste (même garde que src/lib/integrations/actions.ts).
export async function connectEmailProvider(formData: FormData) {
  const secret = String(formData.get("secret") ?? "").trim();
  if (!secret) return { error: "Une clé API Resend est requise." };

  const { supabase, user, workspace } = await requireEmailManager();

  const { data: provider } = await supabase
    .from("integration_providers")
    .select("id, is_available")
    .eq("slug", "resend")
    .maybeSingle();
  if (!provider) return { error: "Fournisseur Resend introuvable — la migration 0045 a-t-elle été appliquée ?" };
  if (!provider.is_available) return { error: "Le fournisseur Resend n'est pas disponible." };

  const testResult = await adapter.testConnection({ secret });
  if (!testResult.success) {
    return { error: testResult.message };
  }

  const { data: existing } = await supabase
    .from("workspace_integrations")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("provider_id", provider.id)
    .is("deleted_at", null)
    .maybeSingle();

  const now = new Date().toISOString();
  let integrationId: string;

  if (existing) {
    integrationId = existing.id as string;
    await supabase
      .from("workspace_integrations")
      .update({ status: "connected", last_connected_at: now, last_checked_at: now, last_error_at: null, last_error_code: null, last_error_message: null, updated_by_user_id: user.id })
      .eq("id", integrationId);
  } else {
    const { data: integration, error } = await supabase
      .from("workspace_integrations")
      .insert({
        workspace_id: workspace.id,
        provider_id: provider.id,
        name: "Resend",
        status: "connected",
        auth_type: "api_key",
        is_personal: false,
        created_by_user_id: user.id,
        updated_by_user_id: user.id,
        last_connected_at: now,
        last_checked_at: now,
      })
      .select("id")
      .single();
    if (error) return { error: error.message };
    integrationId = integration.id as string;
  }

  const encrypted = encryptSecret(secret);
  const { data: secretRow, error: secretError } = await supabase
    .from("integration_secrets")
    .insert({ workspace_integration_id: integrationId, encrypted_value: encrypted.encryptedValue, iv: encrypted.iv, auth_tag: encrypted.authTag })
    .select("id")
    .single();
  if (secretError) return { error: secretError.message };

  await supabase.from("workspace_integrations").update({ credentials_reference: secretRow.id }).eq("id", integrationId);

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: integrationId,
    level: "info",
    eventType: "email_provider_connected",
    message: "Fournisseur e-mail Resend connecté.",
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}

async function getResendKeyForWorkspace(supabase: SupabaseClient, workspaceId: string) {
  const { data: integration } = await supabase
    .from("workspace_integrations")
    .select("id, credentials_reference, status, provider:integration_providers!inner(slug)")
    .eq("workspace_id", workspaceId)
    .eq("provider.slug", "resend")
    .is("deleted_at", null)
    .maybeSingle();

  if (!integration || !integration.credentials_reference) {
    return { error: "Connecte d'abord Resend avant de configurer un domaine." } as const;
  }
  if (integration.status !== "connected") {
    return { error: "La connexion Resend n'est pas active — reconnecte-la." } as const;
  }

  const { data: secretRow } = await supabase
    .from("integration_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("id", integration.credentials_reference)
    .maybeSingle();
  if (!secretRow) return { error: "Clé API introuvable — reconnecte Resend." } as const;

  const apiKey = decryptSecret({ encryptedValue: secretRow.encrypted_value, iv: secretRow.iv, authTag: secretRow.auth_tag });
  return { apiKey, workspaceIntegrationId: integration.id as string } as const;
}

// Ajoute un domaine — jamais de statut "vérifié" inventé : les
// enregistrements DNS stockés sont exactement ceux renvoyés par Resend.
export async function addEmailDomain(formData: FormData) {
  const domain = String(formData.get("domain") ?? "").trim().toLowerCase();
  if (!domain) return { error: "Un domaine est requis." };

  const { supabase, user, workspace } = await requireEmailManager();

  const keyResult = await getResendKeyForWorkspace(supabase, workspace.id);
  if ("error" in keyResult) return { error: keyResult.error };

  const created = await adapter.createDomain(keyResult.apiKey, domain);
  if (!created.ok) {
    await log(supabase, {
      workspaceId: workspace.id,
      workspaceIntegrationId: keyResult.workspaceIntegrationId,
      level: "error",
      eventType: "email_domain_add_failed",
      message: created.message,
      userId: user.id,
    });
    return { error: created.message };
  }

  const { error } = await supabase.from("email_domains").insert({
    workspace_id: workspace.id,
    workspace_integration_id: keyResult.workspaceIntegrationId,
    domain,
    provider_domain_id: created.result.id,
    region: created.result.region,
    status: created.result.status,
    dns_records: created.result.records,
    last_checked_at: new Date().toISOString(),
    verified_at: created.result.status === "verified" ? new Date().toISOString() : null,
    created_by_user_id: user.id,
  });
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: keyResult.workspaceIntegrationId,
    level: "info",
    eventType: "email_domain_added",
    message: `Domaine « ${domain} » ajouté — en attente de vérification DNS.`,
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}

// "Vérifier la configuration DNS" — force un appel réel à Resend, jamais un
// simple rafraîchissement d'interface. Utilisé aussi bien manuellement que
// depuis un futur déclenchement automatique.
export async function verifyEmailDomain(formData: FormData) {
  const domainId = String(formData.get("domainId") ?? "");
  if (!domainId) return { error: "Domaine invalide." };

  const { supabase, user, workspace } = await requireEmailManager();

  const { data: domainRow } = await supabase
    .from("email_domains")
    .select("id, domain, provider_domain_id, workspace_integration_id")
    .eq("id", domainId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!domainRow) return { error: "Domaine introuvable." };
  if (!domainRow.provider_domain_id) return { error: "Ce domaine n'a pas d'identifiant Resend — recrée-le." };

  const keyResult = await getResendKeyForWorkspace(supabase, workspace.id);
  if ("error" in keyResult) return { error: keyResult.error };

  const result = await adapter.getDomainStatus(keyResult.apiKey, domainRow.provider_domain_id);
  const now = new Date().toISOString();

  if (!result.ok) {
    await supabase.from("email_domains").update({ last_checked_at: now, last_check_error: result.message }).eq("id", domainId);
    await log(supabase, {
      workspaceId: workspace.id,
      workspaceIntegrationId: domainRow.workspace_integration_id,
      level: "error",
      eventType: "email_domain_verify_failed",
      message: result.message,
      userId: user.id,
    });
    revalidateAll();
    return { error: result.message };
  }

  await supabase
    .from("email_domains")
    .update({
      status: result.result.status,
      dns_records: result.result.records,
      last_checked_at: now,
      last_check_error: null,
      verified_at: result.result.status === "verified" ? now : null,
    })
    .eq("id", domainId);

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: domainRow.workspace_integration_id,
    level: result.result.status === "verified" ? "info" : "warning",
    eventType: "email_domain_verified",
    message: `Vérification DNS de « ${domainRow.domain} » : ${result.result.status}.`,
    userId: user.id,
  });

  revalidateAll();
  return { success: true, status: result.result.status };
}

export async function removeEmailDomain(formData: FormData) {
  const domainId = String(formData.get("domainId") ?? "");
  if (!domainId) return { error: "Domaine invalide." };

  const { supabase, user, workspace } = await requireEmailManager();
  const { error } = await supabase.from("email_domains").delete().eq("id", domainId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await log(supabase, { workspaceId: workspace.id, level: "warning", eventType: "email_domain_removed", message: "Domaine e-mail supprimé.", userId: user.id });

  revalidateAll();
  return { success: true };
}

export async function addEmailSender(formData: FormData) {
  const domainId = String(formData.get("domainId") ?? "");
  const localPart = String(formData.get("localPart") ?? "").trim().toLowerCase();
  const displayName = String(formData.get("displayName") ?? "").trim() || null;
  const isDefault = formData.get("isDefault") === "true";
  if (!domainId || !localPart) return { error: "Domaine et adresse sont requis." };

  const { supabase, user, workspace } = await requireEmailManager();

  const { data: domainRow } = await supabase.from("email_domains").select("id, status").eq("id", domainId).eq("workspace_id", workspace.id).maybeSingle();
  if (!domainRow) return { error: "Domaine introuvable." };
  if (domainRow.status !== "verified") return { error: "Le domaine doit être vérifié avant d'y ajouter une adresse d'envoi." };

  if (isDefault) {
    await supabase.from("email_senders").update({ is_default: false }).eq("email_domain_id", domainId);
  }

  const { error } = await supabase.from("email_senders").insert({
    workspace_id: workspace.id,
    email_domain_id: domainId,
    local_part: localPart,
    display_name: displayName,
    is_default: isDefault,
    created_by_user_id: user.id,
  });
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function removeEmailSender(formData: FormData) {
  const senderId = String(formData.get("senderId") ?? "");
  if (!senderId) return { error: "Adresse invalide." };

  const { supabase, workspace } = await requireEmailManager();
  const { error } = await supabase.from("email_senders").delete().eq("id", senderId).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
