"use server";

import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { encryptSecret, decryptSecret } from "@/lib/integrations/secrets";
import { refreshGoogleAccessToken } from "./oauth";
import { listGoogleCalendars, queryGoogleFreeBusy, listGoogleEvents } from "./client";

function revalidateGoogleCalendar() {
  revalidatePath("/profil");
  revalidatePath("/calendrier");
}

async function getValidAccessToken(connection: {
  id: string;
  encrypted_access_token: string | null;
  access_token_iv: string | null;
  access_token_auth_tag: string | null;
  encrypted_refresh_token: string | null;
  refresh_token_iv: string | null;
  refresh_token_auth_tag: string | null;
  expires_at: string | null;
}): Promise<{ accessToken: string; refreshed: { encrypted: string; iv: string; authTag: string; expiresAt: string } | null }> {
  const stillValid = connection.expires_at && new Date(connection.expires_at).getTime() - Date.now() > 60_000;
  if (stillValid && connection.encrypted_access_token && connection.access_token_iv && connection.access_token_auth_tag) {
    return {
      accessToken: decryptSecret({ encryptedValue: connection.encrypted_access_token, iv: connection.access_token_iv, authTag: connection.access_token_auth_tag }),
      refreshed: null,
    };
  }
  if (!connection.encrypted_refresh_token || !connection.refresh_token_iv || !connection.refresh_token_auth_tag) {
    throw new Error("Connexion Google expirée — reconnecte ton compte.");
  }
  const refreshToken = decryptSecret({ encryptedValue: connection.encrypted_refresh_token, iv: connection.refresh_token_iv, authTag: connection.refresh_token_auth_tag });
  const { accessToken, expiresAt } = await refreshGoogleAccessToken(refreshToken);
  const encrypted = encryptSecret(accessToken);
  return { accessToken, refreshed: { encrypted: encrypted.encryptedValue, iv: encrypted.iv, authTag: encrypted.authTag, expiresAt } };
}

export async function getMyGoogleConnection() {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data } = await supabase
    .from("external_calendar_connections")
    .select("id, status, granted_scopes, expires_at, last_synced_at, last_error, created_at")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("provider", "google")
    .maybeSingle();
  return data;
}

export async function getMyExternalCalendars() {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: connection } = await supabase
    .from("external_calendar_connections")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("provider", "google")
    .maybeSingle();
  if (!connection) return [];
  const { data } = await supabase.from("external_calendars").select("*").eq("connection_id", connection.id as string);
  return data ?? [];
}

export async function listAvailableGoogleCalendars() {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: connection } = await supabase
    .from("external_calendar_connections")
    .select("*")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("provider", "google")
    .maybeSingle();
  if (!connection) return { error: "Aucune connexion Google active." };

  try {
    const { accessToken, refreshed } = await getValidAccessToken(connection);
    if (refreshed) {
      await supabase
        .from("external_calendar_connections")
        .update({ encrypted_access_token: refreshed.encrypted, access_token_iv: refreshed.iv, access_token_auth_tag: refreshed.authTag, expires_at: refreshed.expiresAt, status: "connected" })
        .eq("id", connection.id as string);
    }
    const calendars = await listGoogleCalendars(accessToken);
    return { calendars };
  } catch (err) {
    await supabase.from("external_calendar_connections").update({ status: "error", last_error: err instanceof Error ? err.message : "Erreur inconnue" }).eq("id", connection.id as string);
    return { error: err instanceof Error ? err.message : "Erreur inconnue." };
  }
}

export async function connectGoogleCalendar(formData: FormData) {
  const externalCalendarId = String(formData.get("externalCalendarId") ?? "");
  const name = String(formData.get("name") ?? "");
  const syncMode = String(formData.get("syncMode") ?? "availability_only") as "availability_only" | "read_only" | "bidirectional";
  const accessRole = String(formData.get("accessRole") ?? "");
  if (!externalCalendarId || !name) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: connection } = await supabase
    .from("external_calendar_connections")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("provider", "google")
    .maybeSingle();
  if (!connection) return { error: "Aucune connexion Google active." };

  // Le calendrier interne cible est le calendrier personnel — la synchro ne
  // duplique jamais un calendrier partagé Wenoble (cf. contre-indications).
  const { data: personalCalendar } = await supabase
    .from("calendars")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("owner_user_id", user.id)
    .eq("calendar_type", "personal")
    .maybeSingle();
  if (!personalCalendar) return { error: "Calendrier personnel introuvable." };

  const { error } = await supabase.from("external_calendars").upsert(
    {
      workspace_id: workspace.id,
      connection_id: connection.id as string,
      internal_calendar_id: personalCalendar.id as string,
      external_calendar_id: externalCalendarId,
      name,
      sync_mode: syncMode,
      sync_direction: syncMode === "bidirectional" ? "bidirectional" : "google_to_wenoble",
      access_role: accessRole || null,
      is_enabled: true,
    },
    { onConflict: "connection_id,external_calendar_id" }
  );
  if (error) return { error: error.message };

  revalidateGoogleCalendar();
  return { success: true };
}

export async function disableExternalCalendar(formData: FormData) {
  const externalCalendarId = String(formData.get("id") ?? "");
  if (!externalCalendarId) return { error: "Requête invalide." };
  const { supabase } = await requireActiveWorkspace();
  const { error } = await supabase.from("external_calendars").update({ is_enabled: false }).eq("id", externalCalendarId);
  if (error) return { error: error.message };
  revalidateGoogleCalendar();
  return { success: true };
}

/**
 * Synchronisation manuelle (déclenchée par l'utilisateur ou à l'ouverture du
 * calendrier) — ce projet n'a pas d'infrastructure de tâches planifiées en
 * arrière-plan, donc pas de polling automatique périodique réel (disclosed).
 * Mode "disponibilités uniquement" : interroge freebusy, ne stocke aucun
 * événement, juste utilisé en direct pour l'affichage (pas de persistance).
 * Mode "lecture seule" : importe les événements avec anti-doublon par
 * external_event_id, jamais d'écriture vers Google.
 */
export async function syncExternalCalendarNow(formData: FormData) {
  const externalCalendarId = String(formData.get("id") ?? "");
  if (!externalCalendarId) return { error: "Requête invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: externalCalendar } = await supabase.from("external_calendars").select("*").eq("id", externalCalendarId).maybeSingle();
  if (!externalCalendar) return { error: "Calendrier externe introuvable." };
  const { data: connection } = await supabase.from("external_calendar_connections").select("*").eq("id", externalCalendar.connection_id as string).maybeSingle();
  if (!connection) return { error: "Connexion introuvable." };

  try {
    const { accessToken, refreshed } = await getValidAccessToken(connection);
    if (refreshed) {
      await supabase
        .from("external_calendar_connections")
        .update({ encrypted_access_token: refreshed.encrypted, access_token_iv: refreshed.iv, access_token_auth_tag: refreshed.authTag, expires_at: refreshed.expiresAt })
        .eq("id", connection.id as string);
    }

    if (externalCalendar.sync_mode === "read_only") {
      const from = new Date();
      const to = new Date(Date.now() + 60 * 86400000);
      const { events } = await listGoogleEvents(accessToken, externalCalendar.external_calendar_id as string, from.toISOString(), to.toISOString());
      let imported = 0;
      for (const ev of events) {
        if (ev.status === "cancelled" || !ev.start) continue;
        const startsAt = ev.start.dateTime ?? `${ev.start.date}T00:00:00Z`;
        const endsAt = ev.end.dateTime ?? `${ev.end.date}T00:00:00Z`;
        const { data: existingLink } = await supabase
          .from("calendar_event_external_links")
          .select("id, event_id")
          .eq("external_calendar_id", externalCalendarId)
          .eq("external_event_id", ev.id)
          .maybeSingle();

        if (existingLink?.event_id) {
          await supabase
            .from("calendar_events")
            .update({ title: ev.summary || "(sans titre)", description: ev.description ?? null, location: ev.location ?? null, starts_at: startsAt, ends_at: endsAt })
            .eq("id", existingLink.event_id as string);
          await supabase.from("calendar_event_external_links").update({ last_external_update_at: ev.updated ?? new Date().toISOString(), external_etag: ev.etag ?? null }).eq("id", existingLink.id as string);
        } else {
          const { data: newEvent } = await supabase
            .from("calendar_events")
            .insert({
              workspace_id: workspace.id,
              calendar_id: externalCalendar.internal_calendar_id as string,
              organizer_user_id: null,
              title: ev.summary || "(sans titre)",
              description: ev.description ?? null,
              location: ev.location ?? null,
              starts_at: startsAt,
              ends_at: endsAt,
              all_day: !ev.start.dateTime,
              visibility: "default",
              color: "gray",
            })
            .select("id")
            .single();
          if (newEvent) {
            await supabase.from("calendar_event_external_links").insert({
              workspace_id: workspace.id,
              event_id: newEvent.id as string,
              external_calendar_id: externalCalendarId,
              external_event_id: ev.id,
              external_ical_uid: ev.iCalUID ?? null,
              external_etag: ev.etag ?? null,
              source_system: "google",
              last_external_update_at: ev.updated ?? new Date().toISOString(),
            });
          }
        }
        imported++;
      }
      await supabase.from("external_calendars").update({ last_synced_at: new Date().toISOString() }).eq("id", externalCalendarId);
      await supabase.from("external_calendar_connections").update({ last_synced_at: new Date().toISOString(), status: "connected", last_error: null }).eq("id", connection.id as string);
      return { success: true, imported };
    }

    // Mode disponibilités uniquement : simple vérification que l'accès fonctionne, rien à persister.
    await queryGoogleFreeBusy(accessToken, [externalCalendar.external_calendar_id as string], new Date().toISOString(), new Date(Date.now() + 86400000).toISOString());
    await supabase.from("external_calendars").update({ last_synced_at: new Date().toISOString() }).eq("id", externalCalendarId);
    await supabase.from("external_calendar_connections").update({ last_synced_at: new Date().toISOString(), status: "connected", last_error: null }).eq("id", connection.id as string);
    return { success: true, imported: 0 };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue.";
    await supabase.from("external_calendar_connections").update({ status: "error", last_error: message }).eq("id", connection.id as string);
    return { error: message };
  }
}

export async function disconnectGoogleCalendar(formData: FormData) {
  const keepImported = String(formData.get("keepImported") ?? "true") === "true";
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { data: connection } = await supabase
    .from("external_calendar_connections")
    .select("id")
    .eq("workspace_id", workspace.id)
    .eq("user_id", user.id)
    .eq("provider", "google")
    .maybeSingle();
  if (!connection) return { error: "Aucune connexion active." };

  if (!keepImported) {
    const { data: externalCalendars } = await supabase.from("external_calendars").select("id").eq("connection_id", connection.id as string);
    for (const ec of externalCalendars ?? []) {
      const { data: links } = await supabase.from("calendar_event_external_links").select("event_id").eq("external_calendar_id", ec.id as string);
      const eventIds = (links ?? []).map((l) => l.event_id).filter(Boolean) as string[];
      if (eventIds.length) await supabase.from("calendar_events").delete().in("id", eventIds);
    }
  }

  await supabase.from("external_calendars").delete().eq("connection_id", connection.id as string);
  const { error } = await supabase.from("external_calendar_connections").delete().eq("id", connection.id as string);
  if (error) return { error: error.message };

  revalidateGoogleCalendar();
  return { success: true };
}
