import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError, isMissingColumnError } from "@/lib/supabase/errors";
import { parseRecurrenceRule } from "./types";
import type { Calendar, CalendarEvent, CalendarEventAttendee, EventOccurrence, ProfileRef } from "./types";

function unwrapRef<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

const CALENDAR_SELECT = "*, owner:profiles!calendars_owner_user_id_fkey(id, full_name, email, avatar_url)";
const EVENT_SELECT =
  "*, organizer:profiles!calendar_events_organizer_user_id_fkey(id, full_name, email, avatar_url), calendar:calendars(id, name, calendar_type)";

function mapCalendar(row: Record<string, unknown>): Calendar {
  return { ...(row as unknown as Calendar), owner: unwrapRef(row.owner as ProfileRef | ProfileRef[] | null) };
}

function mapEvent(row: Record<string, unknown>): CalendarEvent {
  return {
    ...(row as unknown as CalendarEvent),
    organizer: unwrapRef(row.organizer as ProfileRef | ProfileRef[] | null),
    calendar: unwrapRef(row.calendar as { id: string; name: string; calendar_type: "personal" | "shared" } | { id: string; name: string; calendar_type: "personal" | "shared" }[] | null),
    recurrence_exceptions: (row.recurrence_exceptions as string[] | null) ?? [],
  };
}

export async function getMyPersonalCalendar(supabase: SupabaseClient, workspaceId: string, userId: string): Promise<Calendar | null> {
  const { data, error } = await supabase.from("calendars").select(CALENDAR_SELECT).eq("workspace_id", workspaceId).eq("owner_user_id", userId).eq("calendar_type", "personal").maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data ? mapCalendar(data as unknown as Record<string, unknown>) : null;
}

export async function getCalendarsForWorkspace(supabase: SupabaseClient, workspaceId: string): Promise<Calendar[]> {
  const { data, error } = await supabase.from("calendars").select(CALENDAR_SELECT).eq("workspace_id", workspaceId).is("archived_at", null);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapCalendar);
}

export async function getCalendarById(supabase: SupabaseClient, calendarId: string): Promise<Calendar | null> {
  const { data, error } = await supabase.from("calendars").select(CALENDAR_SELECT).eq("id", calendarId).maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data ? mapCalendar(data as unknown as Record<string, unknown>) : null;
}

export async function getCalendarPermissions(supabase: SupabaseClient, calendarId: string): Promise<{ id: string; user_id: string; permission: string; user?: ProfileRef | null }[]> {
  const { data, error } = await supabase
    .from("calendar_permissions")
    .select("id, user_id, permission, user:profiles!calendar_permissions_user_id_fkey(id, full_name, email, avatar_url)")
    .eq("calendar_id", calendarId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as { id: string; user_id: string; permission: string }),
    user: unwrapRef(row.user as ProfileRef | ProfileRef[] | null),
  }));
}

export async function getEventAttendees(supabase: SupabaseClient, eventId: string): Promise<CalendarEventAttendee[]> {
  const { data, error } = await supabase
    .from("calendar_event_attendees")
    .select("*, user:profiles!calendar_event_attendees_user_id_fkey(id, full_name, email, avatar_url)")
    .eq("event_id", eventId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    ...(row as unknown as CalendarEventAttendee),
    user: unwrapRef(row.user as ProfileRef | ProfileRef[] | null),
  }));
}

function generateOccurrenceDates(rule: string, startAt: Date, rangeFrom: Date, rangeTo: Date, until: Date | null): Date[] {
  const parsed = parseRecurrenceRule(rule);
  if (!parsed) return [];
  const dates: Date[] = [];
  const cursor = new Date(startAt);
  const hardEnd = until && until.getTime() < rangeTo.getTime() ? until : rangeTo;
  let guard = 0;
  while (cursor.getTime() <= hardEnd.getTime() && guard < 730) {
    guard += 1;
    if (cursor.getTime() >= rangeFrom.getTime()) {
      if (parsed.freq === "DAILY") dates.push(new Date(cursor));
      else if (parsed.freq === "WEEKDAYS") {
        if (cursor.getDay() !== 0 && cursor.getDay() !== 6) dates.push(new Date(cursor));
      } else if (parsed.freq === "WEEKLY") {
        if (!parsed.byDay || parsed.byDay.includes(cursor.getDay())) dates.push(new Date(cursor));
      } else if (parsed.freq === "MONTHLY") {
        dates.push(new Date(cursor));
      }
    }
    if (parsed.freq === "MONTHLY") cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

/** Développe les événements (simples + récurrents, avec exceptions/overrides) en occurrences pour une plage donnée. */
export async function getEventOccurrences(supabase: SupabaseClient, calendarIds: string[], fromIso: string, toIso: string): Promise<EventOccurrence[]> {
  if (calendarIds.length === 0) return [];
  const from = new Date(fromIso);
  const to = new Date(toIso);
  const fromDateOnly = fromIso.slice(0, 10);

  // Filtrée en base plutôt qu'en JS après un chargement complet de la table
  // (faille de performance corrigée, cf. audit) : deux requêtes bornées au
  // lieu d'un unique `.or()` à trois niveaux d'imbrication, plus sûr à écrire
  // correctement et à faire évoluer.
  // 1) Événements simples + occurrences override : bornés par chevauchement
  //    réel avec la plage demandée.
  const simpleEvents = supabase
    .from("calendar_events")
    .select(EVENT_SELECT)
    .in("calendar_id", calendarIds)
    .is("cancelled_at", null)
    .is("recurrence_rule", null)
    .lte("starts_at", toIso)
    .gte("ends_at", fromIso);
  // 2) Séries récurrentes : la série ne peut produire d'occurrence dans la
  //    plage que si elle a commencé avant la fin de la plage et n'est pas
  //    terminée (recurrence_until) avant son début.
  const recurringSeries = supabase
    .from("calendar_events")
    .select(EVENT_SELECT)
    .in("calendar_id", calendarIds)
    .is("cancelled_at", null)
    .not("recurrence_rule", "is", null)
    .lte("starts_at", toIso)
    .or(`recurrence_until.is.null,recurrence_until.gte.${fromDateOnly}`);

  const [simpleResult, recurringResult] = await Promise.all([simpleEvents, recurringSeries]);
  if (simpleResult.error) {
    if (isMissingTableError(simpleResult.error.code) || isMissingColumnError(simpleResult.error.code)) return [];
    throw simpleResult.error;
  }
  if (recurringResult.error) {
    if (isMissingTableError(recurringResult.error.code) || isMissingColumnError(recurringResult.error.code)) return [];
    throw recurringResult.error;
  }
  const events = ([...(simpleResult.data ?? []), ...(recurringResult.data ?? [])] as unknown as Record<string, unknown>[]).map(mapEvent);

  const overridesByParent = new Map<string, CalendarEvent[]>();
  const baseEvents: CalendarEvent[] = [];
  for (const e of events) {
    if (e.recurrence_parent_id) {
      if (!overridesByParent.has(e.recurrence_parent_id)) overridesByParent.set(e.recurrence_parent_id, []);
      overridesByParent.get(e.recurrence_parent_id)!.push(e);
    } else {
      baseEvents.push(e);
    }
  }

  const occurrences: EventOccurrence[] = [];

  for (const e of baseEvents) {
    const durationMs = new Date(e.ends_at).getTime() - new Date(e.starts_at).getTime();
    const overrides = overridesByParent.get(e.id) ?? [];
    const overriddenDates = new Set(overrides.map((o) => o.occurrence_date));

    // Occurrences en écart (dates modifiées individuellement) : affichées avec leur propre horaire.
    for (const o of overrides) {
      const oStart = new Date(o.starts_at);
      if (oStart.getTime() < to.getTime() && new Date(o.ends_at).getTime() > from.getTime()) {
        occurrences.push({ event: o, occurrenceStart: o.starts_at, occurrenceEnd: o.ends_at, isRecurring: true });
      }
    }

    if (!e.recurrence_rule) {
      const startsAt = new Date(e.starts_at);
      const endsAt = new Date(e.ends_at);
      if (startsAt.getTime() < to.getTime() && endsAt.getTime() > from.getTime()) {
        occurrences.push({ event: e, occurrenceStart: e.starts_at, occurrenceEnd: e.ends_at, isRecurring: false });
      }
      continue;
    }

    const until = e.recurrence_until ? new Date(e.recurrence_until) : null;
    const dates = generateOccurrenceDates(e.recurrence_rule, new Date(e.starts_at), from, to, until);
    for (const d of dates) {
      const dayKey = d.toISOString().slice(0, 10);
      if (e.recurrence_exceptions.includes(dayKey) || overriddenDates.has(dayKey)) continue;
      const occStart = new Date(d);
      const occEnd = new Date(d.getTime() + durationMs);
      occurrences.push({ event: e, occurrenceStart: occStart.toISOString(), occurrenceEnd: occEnd.toISOString(), isRecurring: true });
    }
  }

  occurrences.sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
  return occurrences;
}

export type Availability = "free" | "busy" | "tentative";

/**
 * Disponibilité simplifiée d'un membre interne sur une plage donnée — jamais
 * les détails d'un événement privé, seulement occupé/disponible (cf. section 33).
 */
export async function getAvailabilityForUsers(
  supabase: SupabaseClient,
  workspaceId: string,
  userIds: string[],
  fromIso: string,
  toIso: string
): Promise<Record<string, Availability>> {
  if (userIds.length === 0) return {};
  const { data, error } = await supabase
    .from("calendar_event_attendees")
    .select("user_id, attendee_status, event:calendar_events!inner(starts_at, ends_at, cancelled_at, workspace_id)")
    .in("user_id", userIds)
    .in("attendee_status", ["accepted", "tentative", "pending"]);
  if (error) {
    if (isMissingTableError(error.code)) return {};
    throw error;
  }

  const from = new Date(fromIso).getTime();
  const to = new Date(toIso).getTime();
  const result: Record<string, Availability> = {};
  for (const id of userIds) result[id] = "free";

  for (const row of (data ?? []) as unknown as { user_id: string; attendee_status: string; event: { starts_at: string; ends_at: string; cancelled_at: string | null; workspace_id: string } | { starts_at: string; ends_at: string; cancelled_at: string | null; workspace_id: string }[] }[]) {
    const event = unwrapRef(row.event as { starts_at: string; ends_at: string; cancelled_at: string | null; workspace_id: string } | { starts_at: string; ends_at: string; cancelled_at: string | null; workspace_id: string }[] | null);
    if (!event || event.cancelled_at || event.workspace_id !== workspaceId) continue;
    const start = new Date(event.starts_at).getTime();
    const end = new Date(event.ends_at).getTime();
    if (start < to && end > from) {
      result[row.user_id] = row.attendee_status === "tentative" ? "tentative" : "busy";
    }
  }
  return result;
}

export async function getUserPreferences(supabase: SupabaseClient, workspaceId: string, userId: string) {
  const { data, error } = await supabase.from("calendar_user_preferences").select("*").eq("workspace_id", workspaceId).eq("user_id", userId).maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data as { id: string; default_view: string; time_grid_step_minutes: number; visual_density: string; working_hours_configuration: { days: number[]; start: string; end: string }; timezone: string } | null;
}

export async function getEventById(supabase: SupabaseClient, eventId: string): Promise<CalendarEvent | null> {
  const { data, error } = await supabase.from("calendar_events").select(EVENT_SELECT).eq("id", eventId).maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data ? mapEvent(data as unknown as Record<string, unknown>) : null;
}
