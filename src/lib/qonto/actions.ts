"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { encryptSecret } from "@/lib/integrations/secrets";
import { fetchQontoOrganizationId } from "./client";
import { syncQontoForConnection } from "./sync";
import { buildQontoAuthHeader, type QontoApiKeyCredential } from "./credentials";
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

// Un seul secret JSON par connexion (pas de colonnes dédiées, réutilise le
// modèle générique integration_secrets), quel que soit le mode
// d'authentification. Enregistre aussi l'identifiant d'organisation Qonto
// (external_account_id) pour que le webhook entrant retrouve le bon
// workspace sans deviner.
async function upsertQontoConnection(
  supabase: SupabaseClient,
  workspaceId: string,
  authType: "oauth2" | "api_key",
  organizationId: string,
  credential: QontoTokens | QontoApiKeyCredential
) {
  const providerId = await getQontoProviderId(supabase);
  if (!providerId) throw new Error("Fournisseur Qonto introuvable dans le catalogue.");

  // Pas de contrainte unique (workspace_id, provider_id) sur cette table —
  // upsert(onConflict:...) échoue donc systématiquement ("no unique or
  // exclusion constraint matching"). On cherche la connexion existante à la
  // main plutôt que de dépendre d'une contrainte qui n'existe pas.
  const { data: existing } = await supabase
    .from("workspace_integrations")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("provider_id", providerId)
    .is("deleted_at", null)
    .maybeSingle();

  const fields = {
    workspace_id: workspaceId,
    provider_id: providerId,
    name: "Qonto",
    status: "connected",
    auth_type: authType,
    external_account_id: organizationId,
    last_connected_at: new Date().toISOString(),
    last_error_at: null,
    last_error_code: null,
    last_error_message: null,
  };

  const { data: integration, error: integrationError } = existing
    ? await supabase.from("workspace_integrations").update(fields).eq("id", existing.id).select("id").single()
    : await supabase.from("workspace_integrations").insert(fields).select("id").single();
  if (integrationError) throw new Error(integrationError.message);

  const encrypted = encryptSecret(JSON.stringify(credential));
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

/**
 * Stocke les tokens Qonto — un seul secret JSON par connexion (pas de
 * colonnes dédiées, réutilise le modèle générique integration_secrets).
 * Enregistre aussi l'identifiant d'organisation Qonto (external_account_id)
 * pour que le webhook entrant puisse retrouver le bon workspace sans deviner.
 */
export async function storeQontoTokens(supabase: SupabaseClient, workspaceId: string, tokens: QontoTokens) {
  const organizationId = await fetchQontoOrganizationId(buildQontoAuthHeader(tokens));
  return upsertQontoConnection(supabase, workspaceId, "oauth2", organizationId, tokens);
}

/**
 * Connexion Qonto par clé API classique (Paramètres > API du dashboard
 * Qonto) — utilisable immédiatement, sans que Qonto ait approuvé une app
 * Partner OAuth. Teste réellement la clé avant de la considérer valide
 * (jamais de succès optimiste) : une clé invalide fait échouer l'appel
 * `/organization` avec une vraie erreur HTTP, remontée telle quelle.
 */
export async function connectQontoApiKeyAction(formData: FormData) {
  const login = String(formData.get("login") ?? "").trim();
  const secretKey = String(formData.get("secretKey") ?? "").trim();
  if (!login || !secretKey) return { error: "Identifiant et clé secrète sont requis." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const credential: QontoApiKeyCredential = { mode: "api_key", login, secretKey };

  let organizationId: string;
  try {
    organizationId = await fetchQontoOrganizationId(buildQontoAuthHeader(credential));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Connexion à Qonto impossible.";
    return { error: `Clé API invalide ou refusée par Qonto : ${message}` };
  }

  const connectionId = await upsertQontoConnection(supabase, workspace.id, "api_key", organizationId, credential);

  const syncResult = await syncQontoForConnection(supabase, workspace.id, connectionId);
  revalidatePath("/finance");
  revalidatePath("/finance/parametres");
  if ("error" in syncResult) {
    return { success: true, warning: `Connecté, mais la première synchronisation a échoué : ${syncResult.error}` };
  }
  return { success: true };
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

function parseMonthValue(month: string): { from: Date; to: Date } | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  const [y, m] = month.split("-").map(Number);
  return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1) };
}

/** Synchronise un mois précis, intégralement pagine — jamais juste la première page Qonto. */
export async function syncQontoMonthAction(formData: FormData) {
  const month = String(formData.get("month") ?? "");
  const range = parseMonthValue(month);
  if (!range) return { error: "Mois invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const connection = await getQontoConnection(supabase, workspace.id);
  if (!connection) return { error: "Qonto n'est pas connecté." };

  const result = await syncQontoForConnection(supabase, workspace.id, connection.id as string, range);
  if ("error" in result) return result;

  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/historique");
  revalidatePath("/finance/analyse-mensuelle");
  return { success: true, month, fetched: result.fetched, created: result.created, known: result.known };
}

export type SyncHistoryPreset = "this_month" | "3m" | "6m" | "12m" | "year" | "custom";

function monthsForPreset(preset: SyncHistoryPreset, customFrom?: string, customTo?: string): Date[] {
  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  function lastNMonths(n: number): Date[] {
    return Array.from({ length: n }, (_, i) => new Date(thisMonthStart.getFullYear(), thisMonthStart.getMonth() - (n - 1 - i), 1));
  }

  if (preset === "this_month") return [thisMonthStart];
  if (preset === "3m") return lastNMonths(3);
  if (preset === "6m") return lastNMonths(6);
  if (preset === "12m") return lastNMonths(12);
  if (preset === "year") {
    return Array.from({ length: now.getMonth() + 1 }, (_, i) => new Date(now.getFullYear(), i, 1));
  }
  // custom : toutes les premières-de-mois entre customFrom et customTo (inclus)
  if (customFrom && customTo) {
    const from = parseMonthValue(customFrom)?.from;
    const to = parseMonthValue(customTo)?.from;
    if (!from || !to) return [];
    const months: Date[] = [];
    const cursor = new Date(from);
    while (cursor.getTime() <= to.getTime()) {
      months.push(new Date(cursor));
      cursor.setMonth(cursor.getMonth() + 1);
    }
    return months;
  }
  return [];
}

export type SyncHistoryMonthResult = { month: string; fetched: number; created: number; known: number } | { month: string; error: string };

/**
 * Synchronise plusieurs mois — découpés en appels séquentiels mensuels
 * (jamais un seul appel géant sur toute la période, jamais parallèle pour
 * ne pas bombarder l'API Qonto).
 */
export async function syncQontoHistoryAction(formData: FormData) {
  const preset = String(formData.get("preset") ?? "") as SyncHistoryPreset;
  const customFrom = String(formData.get("customFrom") ?? "") || undefined;
  const customTo = String(formData.get("customTo") ?? "") || undefined;

  const { supabase, workspace } = await requireActiveWorkspace();
  const connection = await getQontoConnection(supabase, workspace.id);
  if (!connection) return { error: "Qonto n'est pas connecté." };

  const months = monthsForPreset(preset, customFrom, customTo);
  if (months.length === 0) return { error: "Période invalide." };

  const results: SyncHistoryMonthResult[] = [];
  for (const monthStart of months) {
    const monthKey = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}`;
    const range = { from: monthStart, to: new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1) };
    const result = await syncQontoForConnection(supabase, workspace.id, connection.id as string, range);
    results.push("error" in result ? { month: monthKey, error: result.error } : { month: monthKey, fetched: result.fetched, created: result.created, known: result.known });
  }

  revalidatePath("/finance");
  revalidatePath("/finance/transactions");
  revalidatePath("/finance/historique");
  revalidatePath("/finance/analyse-mensuelle");
  return { success: true, results };
}

export async function disconnectQontoAction() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const connection = await getQontoConnection(supabase, workspace.id);
  if (!connection) return { error: "Qonto n'est pas connecté." };

  await supabase.from("workspace_integrations").update({ status: "disconnected", deleted_at: new Date().toISOString() }).eq("id", connection.id);
  revalidatePath("/finance");
  return { success: true };
}
