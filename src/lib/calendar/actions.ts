"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getCalendarAccess } from "./access";
import { getAvailabilityForUsers, getCalendarById, getCalendarPermissions, getEventAttendees, getEventById } from "./queries";
import type { CalendarDefaultVisibility, EventVisibility } from "./types";

function revalidateCalendar() {
  revalidatePath("/calendrier");
}

async function requireCalendarAccess(supabase: SupabaseClient, viewerId: string, calendarId: string) {
  const calendar = await getCalendarById(supabase, calendarId);
  if (!calendar) return { error: "Calendrier introuvable." } as const;
  const access = await getCalendarAccess(supabase, viewerId, calendar);
  return { calendar, access } as const;
}

export async function getCalendarPermissionsAction(calendarId: string) {
  const { supabase } = await requireActiveWorkspace();
  return getCalendarPermissions(supabase, calendarId);
}

export async function getEventDetailAction(eventId: string) {
  const { supabase } = await requireActiveWorkspace();
  const event = await getEventById(supabase, eventId);
  if (!event) return null;
  const attendees = await getEventAttendees(supabase, eventId);
  return { ...event, attendees };
}

export async function saveUserPreferences(formData: FormData) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const workingDays = formData.getAll("workingDays").map(Number);
  const values = {
    workspace_id: workspace.id,
    user_id: user.id,
    time_grid_step_minutes: Number(formData.get("timeGridStepMinutes") ?? 15),
    visual_density: String(formData.get("visualDensity") ?? "standard"),
    working_hours_configuration: {
      days: workingDays.length ? workingDays : [1, 2, 3, 4, 5],
      start: String(formData.get("workStart") ?? "09:00"),
      end: String(formData.get("workEnd") ?? "18:00"),
    },
    timezone: String(formData.get("timezone") ?? "Europe/Paris"),
  };
  const { error } = await supabase.from("calendar_user_preferences").upsert(values, { onConflict: "workspace_id,user_id" });
  if (error) return { error: error.message };
  revalidateCalendar();
  return { success: true };
}

export async function findAvailableSlotsAction(userIds: string[], durationMinutes: number, fromIso: string, toIso: string) {
  const { supabase, workspace } = await requireActiveWorkspace();
  const { data, error } = await supabase
    .from("calendar_event_attendees")
    .select("user_id, event:calendar_events!inner(starts_at, ends_at, cancelled_at, workspace_id)")
    .in("user_id", userIds)
    .in("attendee_status", ["accepted", "tentative", "pending"]);
  if (error) return [];

  const busyIntervals: { start: number; end: number }[] = [];
  for (const row of (data ?? []) as unknown as { user_id: string; event: { starts_at: string; ends_at: string; cancelled_at: string | null; workspace_id: string } | { starts_at: string; ends_at: string; cancelled_at: string | null; workspace_id: string }[] }[]) {
    const event = Array.isArray(row.event) ? row.event[0] : row.event;
    if (!event || event.cancelled_at || event.workspace_id !== workspace.id) continue;
    busyIntervals.push({ start: new Date(event.starts_at).getTime(), end: new Date(event.ends_at).getTime() });
  }
  busyIntervals.sort((a, b) => a.start - b.start);

  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();
  const durationMs = durationMinutes * 60000;
  const slots: { start: string; end: string }[] = [];
  let cursor = from;
  for (const interval of busyIntervals) {
    if (interval.start - cursor >= durationMs) {
      slots.push({ start: new Date(cursor).toISOString(), end: new Date(cursor + durationMs).toISOString() });
    }
    cursor = Math.max(cursor, interval.end);
  }
  if (to - cursor >= durationMs) slots.push({ start: new Date(cursor).toISOString(), end: new Date(cursor + durationMs).toISOString() });

  return slots.slice(0, 8);
}

export async function checkAvailabilityAction(userIds: string[], startsAt: string, endsAt: string) {
  const { supabase, workspace } = await requireActiveWorkspace();
  return getAvailabilityForUsers(supabase, workspace.id, userIds, new Date(startsAt).toISOString(), new Date(endsAt).toISOString());
}

export async function createSharedCalendar(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Nom requis." };
  const description = String(formData.get("description") ?? "").trim() || null;
  const defaultVisibility = (String(formData.get("defaultVisibility") ?? "detailed") as CalendarDefaultVisibility) || "detailed";

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const { error } = await supabase.from("calendars").insert({
    workspace_id: workspace.id,
    owner_user_id: user.id,
    name,
    description,
    calendar_type: "shared",
    default_visibility: defaultVisibility,
  });
  if (error) return { error: error.message };

  revalidateCalendar();
  return { success: true };
}

export async function grantCalendarPermission(formData: FormData) {
  const calendarId = String(formData.get("calendarId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  const permission = String(formData.get("permission") ?? "view_availability");
  if (!calendarId || !userId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireCalendarAccess(supabase, user.id, calendarId);
  if ("error" in check) return check;
  if (!check.access.canManage) return { error: "Tu ne peux pas gérer ce calendrier." };

  const { error } = await supabase
    .from("calendar_permissions")
    .upsert({ workspace_id: workspace.id, calendar_id: calendarId, user_id: userId, permission, granted_by_user_id: user.id }, { onConflict: "calendar_id,user_id,permission" });
  if (error) return { error: error.message };

  revalidateCalendar();
  return { success: true };
}

export async function revokeCalendarPermission(formData: FormData) {
  const calendarId = String(formData.get("calendarId") ?? "");
  const userId = String(formData.get("userId") ?? "");
  if (!calendarId || !userId) return { error: "Requête invalide." };

  const { supabase, user } = await requireActiveWorkspace();
  const check = await requireCalendarAccess(supabase, user.id, calendarId);
  if ("error" in check) return check;
  if (!check.access.canManage) return { error: "Tu ne peux pas gérer ce calendrier." };

  const { error } = await supabase.from("calendar_permissions").delete().eq("calendar_id", calendarId).eq("user_id", userId);
  if (error) return { error: error.message };

  revalidateCalendar();
  return { success: true };
}

function buildRecurrenceRule(formData: FormData): string | null {
  const freq = String(formData.get("recurrenceFreq") ?? "");
  if (!freq || freq === "none") return null;
  if (freq === "WEEKLY_CUSTOM") {
    const days = formData.getAll("recurrenceDays").map(String);
    if (days.length === 0) return "FREQ=WEEKLY";
    return `FREQ=WEEKLY;BYDAY=${days.join(",")}`;
  }
  return `FREQ=${freq}`;
}

export async function createEvent(formData: FormData) {
  const calendarId = String(formData.get("calendarId") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  const startsAt = String(formData.get("startsAt") ?? "");
  const endsAt = String(formData.get("endsAt") ?? "");
  if (!calendarId || !title || !startsAt || !endsAt) return { error: "Titre, début et fin sont requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const check = await requireCalendarAccess(supabase, user.id, calendarId);
  if ("error" in check) return check;
  if (!check.access.canCreate) return { error: "Tu n'as pas l'autorisation de créer un événement sur ce calendrier." };

  const attendeeIds = formData.getAll("attendeeUserIds").map(String).filter(Boolean);
  const visibility = (String(formData.get("visibility") ?? "default") as EventVisibility) || "default";

  const { data: event, error } = await supabase
    .from("calendar_events")
    .insert({
      workspace_id: workspace.id,
      calendar_id: calendarId,
      organizer_user_id: user.id,
      title,
      description: String(formData.get("description") ?? "").trim() || null,
      location: String(formData.get("location") ?? "").trim() || null,
      meeting_url: String(formData.get("meetingUrl") ?? "").trim() || null,
      starts_at: new Date(startsAt).toISOString(),
      ends_at: new Date(endsAt).toISOString(),
      all_day: formData.get("allDay") === "true",
      visibility,
      color: String(formData.get("color") ?? "") || null,
      event_kind: String(formData.get("eventKind") ?? "event"),
      absence_type: String(formData.get("absenceType") ?? "") || null,
      recurrence_rule: buildRecurrenceRule(formData),
      recurrence_until: String(formData.get("recurrenceUntil") ?? "") || null,
      linked_entity_type: String(formData.get("linkedEntityType") ?? "").trim() || null,
      linked_entity_id: String(formData.get("linkedEntityId") ?? "").trim() || null,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const attendeeRows = [
    { workspace_id: workspace.id, event_id: event.id as string, user_id: user.id, attendee_status: "accepted", attendee_role: "organizer", responded_at: new Date().toISOString() },
    ...attendeeIds.filter((id) => id !== user.id).map((id) => ({ workspace_id: workspace.id, event_id: event.id as string, user_id: id, attendee_status: "pending", attendee_role: "required" })),
  ];
  await supabase.from("calendar_event_attendees").insert(attendeeRows);

  const reminderMinutes = formData.getAll("reminderMinutes").map(Number).filter((n) => !Number.isNaN(n));
  if (reminderMinutes.length > 0) {
    await supabase.from("calendar_event_reminders").insert(
      reminderMinutes.map((minutes) => ({ workspace_id: workspace.id, event_id: event.id as string, user_id: user.id, minutes_before: minutes }))
    );
  }

  revalidateCalendar();
  return { success: true, eventId: event.id as string };
}

/**
 * Modifie un événement, avec gestion de la portée pour un événement récurrent
 * (cf. section 34) : cet événement seul (override), celui-ci et les suivants
 * (scission de la série), ou toute la série (édition de l'événement de base).
 */
export async function updateEvent(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const scope = String(formData.get("scope") ?? "all") as "this" | "following" | "all";
  const occurrenceDate = String(formData.get("occurrenceDate") ?? "") || null;
  const startsAt = String(formData.get("startsAt") ?? "");
  const endsAt = String(formData.get("endsAt") ?? "");
  if (!eventId || !startsAt || !endsAt) return { error: "Requête invalide." };

  const { supabase, user } = await requireActiveWorkspace();
  const event = await getEventById(supabase, eventId);
  if (!event) return { error: "Événement introuvable." };
  const check = await requireCalendarAccess(supabase, user.id, event.calendar_id);
  if ("error" in check) return check;
  const isOrganizer = event.organizer_user_id === user.id;
  if (!check.access.canEditAll && !(isOrganizer && check.access.canEditOwn)) return { error: "Tu ne peux pas modifier cet événement." };

  const fields: Record<string, unknown> = {
    title: String(formData.get("title") ?? event.title),
    description: String(formData.get("description") ?? "").trim() || null,
    location: String(formData.get("location") ?? "").trim() || null,
    meeting_url: String(formData.get("meetingUrl") ?? "").trim() || null,
    starts_at: new Date(startsAt).toISOString(),
    ends_at: new Date(endsAt).toISOString(),
    visibility: String(formData.get("visibility") ?? event.visibility),
    color: formData.has("color") ? String(formData.get("color") ?? "") || null : event.color,
  };

  const isRecurringBase = Boolean(event.recurrence_rule) && !event.recurrence_parent_id;

  if (!isRecurringBase || scope === "all") {
    const { error } = await supabase.from("calendar_events").update(fields).eq("id", eventId);
    if (error) return { error: error.message };
    revalidateCalendar();
    return { success: true };
  }

  if (scope === "this") {
    if (!occurrenceDate) return { error: "Date d'occurrence requise." };
    const { error } = await supabase.from("calendar_events").insert({
      workspace_id: event.workspace_id,
      calendar_id: event.calendar_id,
      organizer_user_id: event.organizer_user_id,
      recurrence_parent_id: event.id,
      occurrence_date: occurrenceDate,
      ...fields,
    });
    if (error) return { error: error.message };
    revalidateCalendar();
    return { success: true };
  }

  // scope === "following" : on termine la série actuelle la veille de l'occurrence modifiée
  // et on démarre une nouvelle série à partir de cette occurrence.
  if (!occurrenceDate) return { error: "Date d'occurrence requise." };
  const dayBefore = new Date(occurrenceDate);
  dayBefore.setDate(dayBefore.getDate() - 1);
  await supabase.from("calendar_events").update({ recurrence_until: dayBefore.toISOString().slice(0, 10) }).eq("id", eventId);

  const { error } = await supabase.from("calendar_events").insert({
    workspace_id: event.workspace_id,
    calendar_id: event.calendar_id,
    organizer_user_id: event.organizer_user_id,
    recurrence_rule: event.recurrence_rule,
    recurrence_until: event.recurrence_until,
    ...fields,
  });
  if (error) return { error: error.message };

  revalidateCalendar();
  return { success: true };
}

export async function cancelEvent(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const scope = String(formData.get("scope") ?? "all") as "this" | "following" | "all";
  const occurrenceDate = String(formData.get("occurrenceDate") ?? "") || null;
  if (!eventId) return { error: "Requête invalide." };

  const { supabase, user } = await requireActiveWorkspace();
  const event = await getEventById(supabase, eventId);
  if (!event) return { error: "Événement introuvable." };
  const check = await requireCalendarAccess(supabase, user.id, event.calendar_id);
  if ("error" in check) return check;
  const isOrganizer = event.organizer_user_id === user.id;
  if (!check.access.canEditAll && !(isOrganizer && check.access.canEditOwn)) return { error: "Tu ne peux pas annuler cet événement." };

  const isRecurringBase = Boolean(event.recurrence_rule) && !event.recurrence_parent_id;

  if (!isRecurringBase || scope === "all") {
    const { error } = await supabase.from("calendar_events").update({ cancelled_at: new Date().toISOString() }).eq("id", eventId);
    if (error) return { error: error.message };
    revalidateCalendar();
    return { success: true };
  }

  if (scope === "this") {
    if (!occurrenceDate) return { error: "Date d'occurrence requise." };
    const nextExceptions = [...event.recurrence_exceptions, occurrenceDate];
    const { error } = await supabase.from("calendar_events").update({ recurrence_exceptions: nextExceptions }).eq("id", eventId);
    if (error) return { error: error.message };
    revalidateCalendar();
    return { success: true };
  }

  if (!occurrenceDate) return { error: "Date d'occurrence requise." };
  const dayBefore = new Date(occurrenceDate);
  dayBefore.setDate(dayBefore.getDate() - 1);
  const { error } = await supabase.from("calendar_events").update({ recurrence_until: dayBefore.toISOString().slice(0, 10) }).eq("id", eventId);
  if (error) return { error: error.message };

  revalidateCalendar();
  return { success: true };
}

export async function respondToEvent(formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const status = String(formData.get("status") ?? "") as "accepted" | "declined" | "tentative";
  if (!eventId || !status) return { error: "Requête invalide." };

  const { supabase, user } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("calendar_event_attendees")
    .update({ attendee_status: status, responded_at: new Date().toISOString() })
    .eq("event_id", eventId)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  revalidateCalendar();
  return { success: true };
}
