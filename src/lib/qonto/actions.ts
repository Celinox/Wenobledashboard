"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { encryptSecret } from "@/lib/integrations/secrets";
import { fetchQontoOrganizationId } from "./client";
import { syncQontoForConnection } from "./sync";
import type { QontoTokens } from "./oauth";

async function getQontoProviderId(supabase: SupabaseClient) {
  const { data } = await supabase.from("integration_providers").select("id").eq("slug", "qonto").maybeSingle();
  return data?.id as string | undefined;
}

export async function getQontoConnection(supabase: SupabaseClient, workspaceId: string) {
  const providerId = await getQontoProviderId(supabase);
  if (!providerId) return null;
  const { data } = await supabase
    .from("workspace_integrations")
    .select("id, status, external_account_name, last_sync_at, last_error_message, credentials_reference")
    .eq("workspace_id", workspaceId)
    .eq("provider_id", providerId)
    .is("deleted_at", null)
    .maybeSingle();
  return data ?? null;
}

/**
 * Stocke les tokens Qonto — un seul secret JSON par connexion (pas de
 * colonnes dédiées, réutilise le modèle générique integration_secrets).
 * Enregistre aussi l'identifiant d'organisation Qonto (external_account_id)
 * pour que le webhook entrant puisse retrouver le bon workspace sans deviner.
 */
export async function storeQontoTokens(supabase: SupabaseClient, workspaceId: string, tokens: QontoTokens) {
  const providerId = await getQontoProviderId(supabase);
  if (!providerId) throw new Error("Fournisseur Qonto introuvable dans le catalogue.");

  const organizationId = await fetchQontoOrganizationId(tokens.accessToken);

  const { data: integration, error: integrationError } = await supabase
    .from("workspace_integrations")
    .upsert(
      {
        workspace_id: workspaceId,
        provider_id: providerId,
        name: "Qonto",
        status: "connected",
        connection_type: "api",
        auth_type: "oauth",
        external_account_id: organizationId,
        last_connected_at: new Date().toISOString(),
        last_error_at: null,
        last_error_code: null,
        last_error_message: null,
      },
      { onConflict: "workspace_id,provider_id" }
    )
    .select("id")
    .single();
  if (integrationError) throw new Error(integrationError.message);

  const encrypted = encryptSecret(JSON.stringify(tokens));
  const { error: secretError } = await supabase.from("integration_secrets").upsert(
    {
      workspace_integration_id: integration.id,
      encrypted_value: encrypted.encryptedValue,
      iv: encrypted.iv,
      auth_tag: encrypted.authTag,
    },
    { onConflict: "workspace_integration_id" }
  );
  if (secretError) throw new Error(secretError.message);

  await supabase.from("workspace_integrations").update({ credentials_reference: integration.id }).eq("id", integration.id);

  return integration.id as string;
}

export async function syncQontoAction() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const connection = await getQontoConnection(supabase, workspace.id);
  if (!connection) return { error: "Qonto n'est pas connecté." };

  const result = await syncQontoForConnection(supabase, workspace.id, connection.id as string);
  if ("error" in result) return result;

  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  return { success: true };
}

export async function disconnectQontoAction() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const connection = await getQontoConnection(supabase, workspace.id);
  if (!connection) return { error: "Qonto n'est pas connecté." };

  await supabase.from("workspace_integrations").update({ status: "disconnected", deleted_at: new Date().toISOString() }).eq("id", connection.id);
  revalidatePath("/finance");
  return { success: true };
}
