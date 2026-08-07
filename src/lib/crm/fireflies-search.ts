"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { decryptSecret } from "@/lib/integrations/secrets";
import { FirefliesApiAdapter, type FirefliesMeeting } from "@/lib/integrations/adapters/fireflies";

const SEARCH_WINDOW_DAYS = 365;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

async function getFirefliesApiKey(supabase: SupabaseClient, workspaceId: string): Promise<
  { ok: true; apiKey: string } | { ok: false; reason: "not_connected" }
> {
  const { data: provider } = await supabase.from("integration_providers").select("id").eq("slug", "fireflies").maybeSingle();
  if (!provider) return { ok: false, reason: "not_connected" };

  const { data: integration } = await supabase
    .from("workspace_integrations")
    .select("credentials_reference, status")
    .eq("workspace_id", workspaceId)
    .eq("provider_id", provider.id as string)
    .is("deleted_at", null)
    .maybeSingle();
  if (!integration || integration.status === "disabled" || !integration.credentials_reference) {
    return { ok: false, reason: "not_connected" };
  }

  const { data: secretRow } = await supabase
    .from("integration_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("id", integration.credentials_reference as string)
    .maybeSingle();
  if (!secretRow) return { ok: false, reason: "not_connected" };

  const apiKey = decryptSecret({ encryptedValue: secretRow.encrypted_value, iv: secretRow.iv, authTag: secretRow.auth_tag });
  return { ok: true, apiKey };
}

export type FirefliesCandidate = {
  meeting: FirefliesMeeting;
  status: "new" | "already_linked" | "linked_to_other_prospect";
};

export type FirefliesSearchResult =
  | { status: "no_email" }
  | { status: "not_connected" }
  | { status: "error"; message: string }
  | { status: "empty" }
  | { status: "found"; candidates: FirefliesCandidate[] };

async function gatherFirefliesCandidates(
  supabase: SupabaseClient,
  workspaceId: string,
  prospectId: string
): Promise<FirefliesSearchResult> {
  const [{ data: prospect }, { data: secondaryEmails }] = await Promise.all([
    supabase.from("prospects").select("id, email, workspace_id").eq("id", prospectId).eq("workspace_id", workspaceId).maybeSingle(),
    supabase.from("prospect_emails").select("email").eq("prospect_id", prospectId),
  ]);
  if (!prospect) return { status: "error", message: "Prospect introuvable." };

  const emails = [prospect.email, ...(secondaryEmails ?? []).map((r) => r.email as string)]
    .filter((e): e is string => Boolean(e && e.trim()))
    .map(normalizeEmail);
  const uniqueEmails = Array.from(new Set(emails));
  if (uniqueEmails.length === 0) return { status: "no_email" };

  const keyResult = await getFirefliesApiKey(supabase, workspaceId);
  if (!keyResult.ok) return { status: "not_connected" };

  const adapter = new FirefliesApiAdapter();
  const toDate = new Date();
  const fromDate = new Date(toDate.getTime() - SEARCH_WINDOW_DAYS * 24 * 60 * 60 * 1000);

  const byExternalId = new Map<string, FirefliesMeeting>();
  for (const email of uniqueEmails) {
    const result = await adapter.searchTranscriptsByParticipant(keyResult.apiKey, email, fromDate.toISOString(), toDate.toISOString());
    if (!result.ok) {
      return { status: "error", message: result.message };
    }
    for (const meeting of result.meetings) byExternalId.set(meeting.externalId, meeting);
  }

  if (byExternalId.size === 0) return { status: "empty" };

  const externalIds = Array.from(byExternalId.keys());
  const { data: existingLinks } = await supabase
    .from("communication_meetings")
    .select("external_id, prospect_id")
    .eq("source", "fireflies")
    .in("external_id", externalIds);

  const linkByExternalId = new Map((existingLinks ?? []).map((l) => [l.external_id as string, l.prospect_id as string]));

  const candidates: FirefliesCandidate[] = Array.from(byExternalId.values())
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())
    .map((meeting) => {
      const linkedProspectId = linkByExternalId.get(meeting.externalId);
      const status: FirefliesCandidate["status"] =
        !linkedProspectId ? "new" : linkedProspectId === prospectId ? "already_linked" : "linked_to_other_prospect";
      return { meeting, status };
    });

  return { status: "found", candidates };
}

/**
 * Recherche des réunions Fireflies pour un prospect à partir de ses e-mails
 * (principal + secondaires), sans jamais rattacher automatiquement — le
 * rattachement est une action séparée et explicite (attachFirefliesMeetings).
 * Utilisée par le bouton manuel (l'utilisateur choisit quoi rattacher).
 */
export async function searchFirefliesMeetingsForProspect(prospectId: string): Promise<FirefliesSearchResult> {
  const { supabase, workspace } = await requireActiveWorkspace();
  return gatherFirefliesCandidates(supabase, workspace.id, prospectId);
}

function toMeetingRow(workspaceId: string, prospectId: string, m: FirefliesMeeting) {
  return {
    workspace_id: workspaceId,
    source: "fireflies" as const,
    external_id: m.externalId,
    sync_status: "synced" as const,
    synced_at: new Date().toISOString(),
    title: m.title,
    meeting_date: m.startedAt,
    duration_minutes: m.durationMinutes,
    organizer_name: m.organizerEmail,
    // Fireflies ne renvoie que des adresses e-mail dans la recherche par
    // participant (pas de nom affiché) — on utilise l'e-mail comme nom
    // faute de mieux plutôt que de laisser le champ vide (bug corrigé :
    // le composant d'affichage attend `{name, email}`, pas `{email}` seul).
    participants: m.participants.map((email) => ({ name: email, email })),
    summary: m.summary,
    // Le composant d'affichage attend `{title, assignee, dueDate}` par
    // action détectée (bug corrigé : on stockait `{text}`, jamais lu nulle part).
    action_items: m.actionItems.map((text) => ({ title: text, assignee: null, dueDate: null })),
    transcript_url: m.transcriptUrl,
    prospect_id: prospectId,
    // `deal_id`/`deal_association_status` ne sont JAMAIS écrits ici, à la
    // création comme à la resynchronisation — ce sont la propriété
    // exclusive de `associateMeetingWithDeal` (association manuelle). Bug
    // corrigé : cette fonction remettait "unconfirmed" à chaque resynchro
    // Fireflies, écrasant silencieusement une confirmation manuelle déjà
    // faite par un utilisateur (le lien lui-même survivait car `deal_id`
    // n'était pas dans ce payload, mais son statut "confirmé" disparaissait).
  };
}

const AUTO_SYNC_FRESHNESS_MINUTES = 20;

export type AutoSyncResult =
  | { status: "skipped_fresh" }
  | { status: "skipped_no_email" }
  | { status: "skipped_not_connected" }
  | { status: "error"; message: string }
  | { status: "done"; newCount: number; updatedCount: number };

/**
 * Synchronisation ciblée et discrète, déclenchée à l'ouverture réelle d'une
 * fiche prospect (jamais au préchargement — c'est le composant client qui
 * décide quand appeler ceci, après affichage effectif). Respecte une règle
 * de fraîcheur : ignore si une synchro a eu lieu il y a moins de
 * AUTO_SYNC_FRESHNESS_MINUTES, sauf `force`. L'horodatage est écrit AVANT
 * l'appel Fireflies (verrou optimiste) pour qu'un double appel concurrent
 * (React Strict Mode, double ouverture rapide) voie la donnée "fraîche" et
 * s'arrête sans lancer un second appel réseau.
 */
export async function autoSyncFirefliesForProspect(prospectId: string, options?: { force?: boolean }): Promise<AutoSyncResult> {
  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: prospect, error: prospectError } = await supabase
    .from("prospects")
    .select("id, fireflies_synced_at")
    .eq("id", prospectId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  // Erreur distincte de "aucune ligne" — sinon une colonne manquante
  // (migration 0034 non appliquée) s'affiche comme "Prospect introuvable",
  // un message trompeur qui ne dit rien de la vraie cause.
  if (prospectError) {
    return {
      status: "error",
      message:
        prospectError.code === "42703"
          ? "Cette fonctionnalité nécessite la migration 0034_prospects_fireflies_sync.sql — applique-la dans le SQL Editor Supabase."
          : prospectError.message,
    };
  }
  if (!prospect) return { status: "error", message: "Prospect introuvable." };

  const syncedAt = prospect.fireflies_synced_at as string | null;
  if (!options?.force && syncedAt) {
    const ageMinutes = (Date.now() - new Date(syncedAt).getTime()) / 60000;
    if (ageMinutes < AUTO_SYNC_FRESHNESS_MINUTES) return { status: "skipped_fresh" };
  }

  // Verrou optimiste : posé avant l'appel réseau (pas après), pour qu'un
  // double appel concurrent (React Strict Mode, double ouverture rapide) le
  // voie tout de suite. En cas d'échec réel (pas "aucune réunion", pas "pas
  // d'e-mail"), on le restaure à sa valeur précédente : une erreur
  // transitoire ne doit jamais se faire passer pour une synchro réussie
  // pendant 20 minutes — c'est ce qui causait "Fireflies indisponible" en
  // automatique alors que la recherche manuelle (qui ignore la fraîcheur)
  // trouvait bien des réunions.
  await supabase.from("prospects").update({ fireflies_synced_at: new Date().toISOString() }).eq("id", prospectId);

  const result = await gatherFirefliesCandidates(supabase, workspace.id, prospectId);
  if (result.status === "no_email") return { status: "skipped_no_email" };
  if (result.status === "not_connected") {
    await supabase.from("prospects").update({ fireflies_synced_at: syncedAt }).eq("id", prospectId);
    return { status: "skipped_not_connected" };
  }
  if (result.status === "error") {
    await supabase.from("prospects").update({ fireflies_synced_at: syncedAt }).eq("id", prospectId);
    return { status: "error", message: result.message };
  }
  if (result.status === "empty") return { status: "done", newCount: 0, updatedCount: 0 };

  const newOnes = result.candidates.filter((c) => c.status === "new").map((c) => c.meeting);
  const alreadyLinked = result.candidates.filter((c) => c.status === "already_linked").map((c) => c.meeting);
  // "linked_to_other_prospect" n'est jamais touché ici — cas ambigu laissé
  // à validation humaine via le bouton manuel (§9.9).

  const rows = [...newOnes, ...alreadyLinked].map((m) => toMeetingRow(workspace.id, prospectId, m));
  if (rows.length > 0) {
    const { error } = await supabase.from("communication_meetings").upsert(rows, { onConflict: "source,external_id" });
    if (error) return { status: "error", message: error.message };
  }

  revalidatePath("/crm/prospects");
  return { status: "done", newCount: newOnes.length, updatedCount: alreadyLinked.length };
}

/**
 * Rattache manuellement les réunions choisies par l'utilisateur — jamais de
 * rattachement silencieux, jamais de doublon (contrainte unique
 * (source, external_id) déjà en place, § prévention des doublons).
 */
export async function attachFirefliesMeetings(prospectId: string, meetings: FirefliesMeeting[]) {
  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: prospect } = await supabase.from("prospects").select("id").eq("id", prospectId).eq("workspace_id", workspace.id).maybeSingle();
  if (!prospect) return { error: "Prospect introuvable." };
  if (meetings.length === 0) return { error: "Aucune réunion sélectionnée." };

  const rows = meetings.map((m) => toMeetingRow(workspace.id, prospectId, m));

  const { error } = await supabase.from("communication_meetings").upsert(rows, { onConflict: "source,external_id" });
  if (error) return { error: error.message };

  revalidatePath("/crm/prospects");
  revalidatePath("/crm/affaires");
  return { success: true, count: rows.length };
}
