"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireConnectionsManager } from "./permissions";
import { encryptSecret, decryptSecret } from "./secrets";
import { getAdapter } from "./adapters/registry";
import type { AuthType, ConnectionTestResult } from "./types";

function revalidateAll() {
  revalidatePath("/parametres/connexions");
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

// Crée une connexion API et la teste réellement via l'adaptateur du
// fournisseur avant de la marquer "connectée" — jamais de statut optimiste
// (section 7/16). Ne gère ici que les méthodes testables immédiatement à la
// création (clé API, bearer token, identifiants) ; OAuth passe par un
// parcours de redirection séparé (initiateOAuth), pas cette action.
export async function createApiConnection(formData: FormData) {
  const providerId = String(formData.get("providerId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const authType = String(formData.get("authType") ?? "none") as AuthType;
  const secret = String(formData.get("secret") ?? "").trim() || null;
  const isPersonal = formData.get("isPersonal") === "true";

  if (!providerId || !name) {
    return { error: "Fournisseur et nom sont requis." };
  }
  if (authType === "oauth2") {
    return { error: "Une connexion OAuth se fait via le bouton « Connecter » dédié, pas ce formulaire." };
  }
  if (authType !== "none" && !secret) {
    return { error: "Un secret est requis pour cette méthode d'authentification." };
  }

  const { supabase, user, workspace } = await requireConnectionsManager();

  const { data: provider } = await supabase
    .from("integration_providers")
    .select("id, slug, is_available")
    .eq("id", providerId)
    .maybeSingle();
  if (!provider) return { error: "Fournisseur introuvable." };
  if (!provider.is_available) {
    return { error: "Ce fournisseur n'a pas encore d'adaptateur réel — aucune connexion réelle possible." };
  }

  const adapter = getAdapter(provider.slug);
  if (!adapter) {
    return { error: "Aucun adaptateur n'est enregistré pour ce fournisseur." };
  }

  const { data: integration, error } = await supabase
    .from("workspace_integrations")
    .insert({
      workspace_id: workspace.id,
      provider_id: providerId,
      name,
      status: "configuring",
      auth_type: authType,
      is_personal: isPersonal,
      owner_user_id: isPersonal ? user.id : null,
      created_by_user_id: user.id,
      updated_by_user_id: user.id,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  if (secret) {
    const encrypted = encryptSecret(secret);
    const { data: secretRow, error: secretError } = await supabase
      .from("integration_secrets")
      .insert({
        workspace_integration_id: integration.id,
        encrypted_value: encrypted.encryptedValue,
        iv: encrypted.iv,
        auth_tag: encrypted.authTag,
      })
      .select("id")
      .single();
    if (secretError) return { error: secretError.message };

    await supabase
      .from("workspace_integrations")
      .update({ credentials_reference: secretRow.id })
      .eq("id", integration.id);
  }

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: integration.id,
    level: "info",
    eventType: "connection_created",
    message: `Connexion « ${name} » créée.`,
    userId: user.id,
  });

  const testResult = await runConnectionTest(supabase, integration.id, workspace.id, user.id, provider.slug, secret);

  revalidateAll();
  return { success: true, integrationId: integration.id as string, testResult };
}

async function runConnectionTest(
  supabase: SupabaseClient,
  integrationId: string,
  workspaceId: string,
  userId: string,
  providerSlug: string,
  secret: string | null
): Promise<ConnectionTestResult> {
  const adapter = getAdapter(providerSlug);
  if (!adapter) {
    return {
      success: false,
      message: "Aucun adaptateur n'est enregistré pour ce fournisseur.",
      errorCode: "no_adapter",
    };
  }

  const result = await adapter.testConnection({ secret });

  const now = new Date().toISOString();
  if (result.success) {
    await supabase
      .from("workspace_integrations")
      .update({
        status: "connected",
        last_connected_at: now,
        last_checked_at: now,
        last_error_at: null,
        last_error_code: null,
        last_error_message: null,
      })
      .eq("id", integrationId);

    if (result.capabilitiesDiscovered) {
      for (const capability of result.capabilitiesDiscovered) {
        await supabase.from("integration_capabilities").upsert(
          {
            workspace_integration_id: integrationId,
            capability_key: capability.name,
            name: capability.name,
            description: capability.description,
            direction: "bidirectional",
            is_enabled: false,
            is_sensitive: false,
            discovered_at: now,
          },
          { onConflict: "workspace_integration_id,capability_key" }
        );
      }
    }

    await log(supabase, {
      workspaceId,
      workspaceIntegrationId: integrationId,
      level: "info",
      eventType: "test_succeeded",
      message: `Test réussi en ${result.responseTimeMs ?? "?"} ms.`,
      userId,
    });
  } else {
    const status = result.errorCode === "401" || result.errorCode === "403" ? "auth_expired" : "error";
    await supabase
      .from("workspace_integrations")
      .update({
        status,
        last_checked_at: now,
        last_error_at: now,
        last_error_code: result.errorCode ?? null,
        last_error_message: result.message,
      })
      .eq("id", integrationId);

    await log(supabase, {
      workspaceId,
      workspaceIntegrationId: integrationId,
      level: "error",
      eventType: "test_failed",
      message: result.message,
      userId,
      metadata: { errorCode: result.errorCode },
    });
  }

  return result;
}

// Retest à la demande — utilisé par "Tester la connexion" et "Vérifier
// toutes les connexions".
export async function testExistingConnection(id: string) {
  const { supabase, user, workspace } = await requireConnectionsManager();

  const { data: integration } = await supabase
    .from("workspace_integrations")
    .select("id, auth_type, credentials_reference, provider:integration_providers(slug)")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!integration) return { error: "Connexion introuvable." };

  const provider = Array.isArray(integration.provider) ? integration.provider[0] : integration.provider;
  if (!provider) return { error: "Fournisseur introuvable." };

  let secret: string | null = null;
  if (integration.credentials_reference) {
    const { data: secretRow } = await supabase
      .from("integration_secrets")
      .select("encrypted_value, iv, auth_tag")
      .eq("id", integration.credentials_reference)
      .maybeSingle();
    if (secretRow) {
      secret = decryptSecret({
        encryptedValue: secretRow.encrypted_value,
        iv: secretRow.iv,
        authTag: secretRow.auth_tag,
      });
    }
  }

  const testResult = await runConnectionTest(supabase, id, workspace.id, user.id, provider.slug, secret);

  revalidateAll();
  return { success: true, testResult };
}

// "Vérifier toutes les connexions" — relance un vrai test pour chaque
// connexion active du workspace (section 7), jamais un simple
// rafraîchissement d'interface.
export async function testAllConnections() {
  const { supabase, workspace } = await requireConnectionsManager();

  const { data: integrations } = await supabase
    .from("workspace_integrations")
    .select("id, status")
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .neq("status", "disabled");

  const results = await Promise.all(
    (integrations ?? []).map((i) => testExistingConnection(i.id).catch((e) => ({ error: String(e) })))
  );

  revalidateAll();
  return { success: true, tested: results.length };
}

export async function disableIntegration(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Connexion invalide." };

  const { supabase, user, workspace } = await requireConnectionsManager();
  const { error } = await supabase
    .from("workspace_integrations")
    .update({ status: "disabled", updated_by_user_id: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: id,
    level: "info",
    eventType: "connection_disabled",
    message: "Connexion désactivée.",
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}

export async function reactivateIntegration(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Connexion invalide." };

  const { supabase, user, workspace } = await requireConnectionsManager();
  const { error } = await supabase
    .from("workspace_integrations")
    .update({ status: "connected", updated_by_user_id: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: id,
    level: "info",
    eventType: "connection_reactivated",
    message: "Connexion réactivée.",
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}

// "Déconnecter" — révoque l'accès mais conserve tout l'historique et les
// données déjà importées (section 23) : jamais une suppression déguisée.
export async function disconnectIntegration(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Connexion invalide." };

  const { supabase, user, workspace } = await requireConnectionsManager();
  const { error } = await supabase
    .from("workspace_integrations")
    .update({ status: "disconnected", updated_by_user_id: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: id,
    level: "warning",
    eventType: "connection_disconnected",
    message: "Connexion déconnectée — les données déjà importées sont conservées.",
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}

// Suppression de la configuration — jamais des données déjà importées, sauf
// option explicite (non cochée par défaut, section 24). Cette tranche n'a
// pas encore de moteur de synchronisation qui importerait des données à
// effacer : le paramètre existe pour la suite du chantier.
export async function deleteIntegration(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Connexion invalide." };

  const { supabase, user, workspace } = await requireConnectionsManager();
  const { error } = await supabase
    .from("workspace_integrations")
    .update({ status: "deleting", deleted_at: new Date().toISOString(), updated_by_user_id: user.id })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: id,
    level: "warning",
    eventType: "connection_deleted",
    message: "Configuration de connexion supprimée.",
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}

export async function toggleCapability(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const enabled = formData.get("enabled") === "true";
  if (!id) return { error: "Capacité invalide." };

  const { supabase, user, workspace } = await requireConnectionsManager();

  // Vérifie que la capacité appartient bien à une connexion du workspace actif.
  const { data: capability } = await supabase
    .from("integration_capabilities")
    .select("id, workspace_integration_id, is_sensitive, workspace_integrations!inner(workspace_id)")
    .eq("id", id)
    .eq("workspace_integrations.workspace_id", workspace.id)
    .maybeSingle();
  if (!capability) return { error: "Capacité introuvable." };

  const { error } = await supabase.from("integration_capabilities").update({ is_enabled: enabled }).eq("id", id);
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: capability.workspace_integration_id,
    level: "info",
    eventType: "capability_toggled",
    message: `Capacité ${enabled ? "activée" : "désactivée"}.`,
    userId: user.id,
  });

  revalidateAll();
  return { success: true };
}
