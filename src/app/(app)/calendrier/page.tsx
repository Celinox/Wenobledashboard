import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getCalendarAccess } from "@/lib/calendar/access";
import { getCalendarsForWorkspace, getEventOccurrences, getMyPersonalCalendar, getUserPreferences } from "@/lib/calendar/queries";
import { getWorkspaceMembersFull } from "@/lib/permissions/queries";
import { getOrCreateBoard, getTasksForBoard } from "@/lib/productivity/queries";
import { computeRange, type CalendarViewMode } from "./_lib/range";
import { CalendarShell } from "./_components/calendar-shell";

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const { supabase, user, workspace } = await requireActiveWorkspace();

  // `preferences` conditionne la vue par défaut et doit donc être connu avant
  // de calculer `view`/`from`/`to`, mais le panneau Productivity (board+tasks)
  // ne dépend de rien de ce qui suit : il part en parallèle du reste plutôt
  // que d'attendre toute la chaîne calendrier (cf. audit SSR).
  const [preferences, allCalendars, myPersonalCalendar, members, board] = await Promise.all([
    getUserPreferences(supabase, workspace.id, user.id),
    getCalendarsForWorkspace(supabase, workspace.id),
    getMyPersonalCalendar(supabase, workspace.id, user.id),
    getWorkspaceMembersFull(supabase, workspace.id),
    getOrCreateBoard(supabase, workspace.id, user.id),
  ]);

  const view = (params.view as CalendarViewMode) || (preferences?.default_view as CalendarViewMode) || "week";
  const anchorDate = params.date ? new Date(params.date) : new Date(todayIso());
  const { from, to, days } = computeRange(view, anchorDate);

  const [calendarsWithAccess, tasks] = await Promise.all([
    Promise.all(allCalendars.map(async (calendar) => ({ calendar, access: await getCalendarAccess(supabase, user.id, calendar) }))),
    board ? getTasksForBoard(supabase, board.id) : Promise.resolve([]),
  ]);
  const visibleCalendars = calendarsWithAccess.filter((c) => c.access.canViewAvailability);
  const scheduledTasks = tasks.filter((t) => (t.planned_date || t.due_date) && t.status !== "cancelled");

  const selectedParam = params.calendars ? params.calendars.split(",").filter(Boolean) : null;
  const selectedCalendarIds = selectedParam ?? visibleCalendars.map((c) => c.calendar.id);

  const occurrences = await getEventOccurrences(supabase, selectedCalendarIds, from.toISOString(), to.toISOString());

  return (
    <CalendarShell
      view={view}
      anchorDateIso={anchorDate.toISOString()}
      days={days.map((d) => d.toISOString())}
      occurrences={occurrences}
      calendars={visibleCalendars.map((c) => ({ calendar: c.calendar, access: c.access }))}
      selectedCalendarIds={selectedCalendarIds}
      currentUserId={user.id}
      members={members.map((m) => ({ id: m.user_id, name: m.profile?.full_name || m.profile?.email || "Membre", avatarUrl: m.profile?.avatar_url ?? null }))}
      myPersonalCalendarId={myPersonalCalendar?.id ?? null}
      boardId={board?.id ?? null}
      scheduledTasks={scheduledTasks}
      snapMinutes={preferences?.time_grid_step_minutes ?? 15}
      workingHours={preferences?.working_hours_configuration ?? { days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" }}
    />
  );
}
