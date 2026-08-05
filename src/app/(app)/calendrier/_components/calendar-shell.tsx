"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Plus, Columns3, SlidersHorizontal, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getEventDetailAction } from "@/lib/calendar/actions";
import type { Calendar, CalendarEvent, EventOccurrence, WorkingHoursConfiguration } from "@/lib/calendar/types";
import type { CalendarAccess } from "@/lib/calendar/access";
import type { ProductivityTask } from "@/lib/productivity/types";
import type { CalendarViewMode } from "../_lib/range";
import { shiftAnchor } from "../_lib/range";
import { TimeGridView } from "./time-grid-view";
import { MonthView } from "./month-view";
import { PlanningView } from "./planning-view";
import { PersonColumnsView } from "./person-columns-view";
import { TeamAvailabilityPanel } from "./team-availability-panel";
import { EventDialog } from "./event-dialog";
import { CreateSharedCalendarDialog } from "./create-shared-calendar-dialog";
import { CalendarSharingDialog } from "./calendar-sharing-dialog";
import { FindSlotDialog } from "./find-slot-dialog";
import { WorkingHoursDialog } from "./working-hours-dialog";

const VIEW_LABELS: Record<CalendarViewMode, string> = { day: "Jour", week: "Semaine", month: "Mois", planning: "Planning", availability: "Disponibilités" };

function taskToOccurrence(task: ProductivityTask): EventOccurrence | null {
  const dateStr = task.planned_date || task.due_date;
  if (!dateStr) return null;
  const start = new Date(`${dateStr}T09:00:00`);
  const end = new Date(start.getTime() + 30 * 60000);
  const fakeEvent: CalendarEvent = {
    id: `task-${task.id}`,
    workspace_id: task.workspace_id,
    calendar_id: "",
    organizer_user_id: task.owner_user_id,
    title: `${task.due_date === dateStr ? "Deadline" : "Tâche"} : ${task.title}`,
    description: null,
    location: null,
    meeting_url: null,
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
    all_day: false,
    timezone: "Europe/Paris",
    visibility: "default",
    color: "blue",
    event_kind: "event",
    absence_type: null,
    recurrence_rule: null,
    recurrence_until: null,
    recurrence_exceptions: [],
    recurrence_parent_id: null,
    occurrence_date: null,
    linked_entity_type: "productivity_task",
    linked_entity_id: task.id,
    created_at: task.created_at,
    updated_at: task.updated_at,
    cancelled_at: null,
  };
  return { event: fakeEvent, occurrenceStart: start.toISOString(), occurrenceEnd: end.toISOString(), isRecurring: false };
}

export function CalendarShell({
  view,
  anchorDateIso,
  days,
  occurrences,
  calendars,
  selectedCalendarIds,
  currentUserId,
  members,
  myPersonalCalendarId,
  boardId,
  scheduledTasks,
  snapMinutes,
  workingHours,
}: {
  view: CalendarViewMode;
  anchorDateIso: string;
  days: string[];
  occurrences: EventOccurrence[];
  calendars: { calendar: Calendar; access: CalendarAccess }[];
  selectedCalendarIds: string[];
  currentUserId: string;
  members: { id: string; name: string; avatarUrl: string | null }[];
  myPersonalCalendarId: string | null;
  boardId: string | null;
  scheduledTasks: ProductivityTask[];
  snapMinutes: number;
  workingHours: WorkingHoursConfiguration;
}) {
  const router = useRouter();
  const [dialogState, setDialogState] = useState<{ mode: "create" | "edit"; event?: CalendarEvent; defaultStart?: string; defaultEnd?: string; defaultAttendeeIds?: string[]; canEdit: boolean } | null>(null);
  const [showCreateCalendar, setShowCreateCalendar] = useState(false);
  const [sharingCalendar, setSharingCalendar] = useState<Calendar | null>(null);
  const [columnsMode, setColumnsMode] = useState(false);
  const [showFindSlot, setShowFindSlot] = useState(false);
  const [showWorkingHours, setShowWorkingHours] = useState(false);
  const [showAvailabilityPanel, setShowAvailabilityPanel] = useState(true);
  const anchorDate = new Date(anchorDateIso);
  const dayObjects = days.map((d) => new Date(d));

  const editableCalendars = calendars.filter((c) => c.access.canCreate).map((c) => c.calendar);
  // Les tâches synchronisées (§6 de la synchro Productivity↔Calendrier) ont
  // désormais une vraie ligne calendar_events (linked_entity_type =
  // "productivity_task") déjà présente dans `occurrences` — ne pas la
  // dupliquer avec la synthèse virtuelle, réservée aux tâches jamais
  // synchronisées (rétrocompatibilité, aucune donnée existante perdue).
  const linkedTaskIds = new Set(
    occurrences.filter((o) => o.event.linked_entity_type === "productivity_task").map((o) => o.event.linked_entity_id)
  );
  const taskOccurrences = scheduledTasks
    .filter((t) => !linkedTaskIds.has(t.id))
    .map(taskToOccurrence)
    .filter((o): o is EventOccurrence => Boolean(o));
  const allOccurrences = [...occurrences, ...taskOccurrences];

  function navigate(params: Record<string, string>) {
    const search = new URLSearchParams({ view, date: anchorDateIso.slice(0, 10), calendars: selectedCalendarIds.join(","), ...params });
    router.push(`/calendrier?${search.toString()}`);
  }

  function toggleCalendar(id: string) {
    const next = selectedCalendarIds.includes(id) ? selectedCalendarIds.filter((c) => c !== id) : [...selectedCalendarIds, id];
    navigate({ calendars: next.join(",") });
  }

  function openCreateDialog(start?: Date, end?: Date) {
    if (editableCalendars.length === 0) {
      toast.error("Aucun calendrier sur lequel tu peux créer un événement.");
      return;
    }
    setDialogState({ mode: "create", defaultStart: (start ?? new Date()).toISOString(), defaultEnd: (end ?? new Date(Date.now() + 3600000)).toISOString(), canEdit: true });
  }

  function openEventDetail(occurrence: EventOccurrence) {
    if (occurrence.event.linked_entity_type === "productivity_task") {
      router.push("/productivity");
      return;
    }
    const calendarEntry = calendars.find((c) => c.calendar.id === occurrence.event.calendar_id);
    const canEdit = Boolean(calendarEntry && (calendarEntry.access.canEditAll || (calendarEntry.access.canEditOwn && occurrence.event.organizer_user_id === currentUserId)));
    getEventDetailAction(occurrence.event.id).then((full) => {
      if (!full) {
        toast.error("Événement introuvable.");
        return;
      }
      setDialogState({ mode: "edit", event: { ...full, occurrence_date: occurrence.event.occurrence_date }, canEdit });
    });
  }

  const myCalendars = calendars.filter((c) => c.calendar.owner_user_id === currentUserId);
  const otherCalendars = calendars.filter((c) => c.calendar.owner_user_id !== currentUserId);
  const accessibleCalendarByUser = new Map(
    calendars.filter((c) => c.calendar.calendar_type === "personal" && c.calendar.owner_user_id).map((c) => [c.calendar.owner_user_id as string, c.calendar.id])
  );
  const shownPeople = members.filter((m) => {
    const calId = accessibleCalendarByUser.get(m.id);
    return calId && selectedCalendarIds.includes(calId);
  });

  return (
    <div className="flex h-[calc(100vh-3.5rem)]">
      <aside className="w-56 shrink-0 space-y-4 overflow-y-auto border-r border-border p-3">
        <div>
          <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mes calendriers</h2>
          <div className="space-y-1">
            {myCalendars.map(({ calendar }) => (
              <div key={calendar.id} className="flex items-center gap-2 text-sm">
                <label className="flex min-w-0 flex-1 items-center gap-2">
                  <input type="checkbox" checked={selectedCalendarIds.includes(calendar.id)} onChange={() => toggleCalendar(calendar.id)} />
                  <span className="truncate">{calendar.id === myPersonalCalendarId ? "Mon calendrier" : calendar.name}</span>
                </label>
                {calendar.calendar_type === "shared" && (
                  <button type="button" onClick={() => setSharingCalendar(calendar)} className="shrink-0 text-[10px] text-muted-foreground underline">
                    Accès
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        {otherCalendars.length > 0 && (
          <div>
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Calendriers partagés</h2>
            <div className="space-y-1">
              {otherCalendars.map(({ calendar }) => (
                <label key={calendar.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={selectedCalendarIds.includes(calendar.id)} onChange={() => toggleCalendar(calendar.id)} />
                  <span className="truncate">{calendar.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        <button type="button" onClick={() => setShowCreateCalendar(true)} className="text-xs text-accent-orange underline">
          + Nouveau calendrier partagé
        </button>
      </aside>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate({ date: new Date().toISOString().slice(0, 10) })}>
              Aujourd&apos;hui
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => navigate({ date: shiftAnchor(view, anchorDate, -1).toISOString().slice(0, 10) })} aria-label="Précédent">
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => navigate({ date: shiftAnchor(view, anchorDate, 1).toISOString().slice(0, 10) })} aria-label="Suivant">
              <ChevronRight className="size-4" />
            </Button>
            <span className="text-sm font-medium text-foreground">
              {view === "month"
                ? anchorDate.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
                : `${dayObjects[0]?.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} – ${dayObjects[dayObjects.length - 1]?.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-border">
              {(Object.keys(VIEW_LABELS) as CalendarViewMode[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => navigate({ view: v })}
                  className={`px-2.5 py-1 text-xs ${view === v ? "bg-accent-orange text-white" : "text-muted-foreground"}`}
                >
                  {VIEW_LABELS[v]}
                </button>
              ))}
            </div>
            {view === "day" && (
              <Button variant={columnsMode ? "default" : "outline"} size="icon-sm" onClick={() => setColumnsMode((v) => !v)} aria-label="Colonnes par personne" title="Colonnes par personne">
                <Columns3 className="size-4" />
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setShowFindSlot(true)}>
              Trouver un créneau
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => setShowWorkingHours(true)} aria-label="Mes horaires de travail" title="Mes horaires de travail">
              <SlidersHorizontal className="size-4" />
            </Button>
            <Button
              variant={showAvailabilityPanel ? "default" : "outline"}
              size="icon-sm"
              onClick={() => setShowAvailabilityPanel((v) => !v)}
              aria-label="Équipe et disponibilités"
              title="Équipe et disponibilités"
            >
              <Users className="size-4" />
            </Button>
            <Button size="sm" onClick={() => openCreateDialog()}>
              <Plus className="size-4" /> Créer
            </Button>
          </div>
        </div>

        {view === "month" ? (
          <MonthView
            days={dayObjects}
            anchorMonth={anchorDate.getMonth()}
            occurrences={allOccurrences}
            currentUserId={currentUserId}
            onDayClick={(d) => navigate({ view: "day", date: d.toISOString().slice(0, 10) })}
            onEventClick={openEventDetail}
          />
        ) : view === "planning" ? (
          <PlanningView days={dayObjects} occurrences={allOccurrences} currentUserId={currentUserId} onEventClick={openEventDetail} />
        ) : view === "day" && columnsMode ? (
          <PersonColumnsView day={dayObjects[0]} people={shownPeople.length > 0 ? shownPeople : members.slice(0, 6)} occurrences={allOccurrences} currentUserId={currentUserId} onEventClick={openEventDetail} />
        ) : (
          <TimeGridView
            days={dayObjects}
            occurrences={allOccurrences}
            currentUserId={currentUserId}
            boardId={boardId}
            snapMinutes={snapMinutes}
            availabilityOnly={view === "availability"}
            onSlotClick={openCreateDialog}
            onEventClick={openEventDetail}
          />
        )}
      </div>

      {showAvailabilityPanel && (
        <aside className="fixed inset-y-0 right-0 z-30 w-72 shrink-0 overflow-y-auto border-l border-border bg-background p-3 shadow-lg lg:static lg:z-auto lg:shadow-none">
          <div className="mb-2 flex items-center justify-between lg:hidden">
            <h2 className="text-sm font-semibold text-foreground">Équipe et disponibilités</h2>
            <button type="button" onClick={() => setShowAvailabilityPanel(false)} aria-label="Fermer">
              <X className="size-4" />
            </button>
          </div>
          <TeamAvailabilityPanel
            members={members}
            currentUserId={currentUserId}
            accessibleCalendarByUser={accessibleCalendarByUser}
            selectedCalendarIds={selectedCalendarIds}
            onToggleCalendar={toggleCalendar}
          />
          <div className="mt-3">
            <Button variant="outline" size="sm" onClick={() => setShowFindSlot(true)} className="w-full">
              Trouver un créneau
            </Button>
          </div>
        </aside>
      )}

      {dialogState && (
        <EventDialog
          mode={dialogState.mode}
          event={dialogState.event}
          defaultStart={dialogState.defaultStart}
          defaultEnd={dialogState.defaultEnd}
          defaultAttendeeIds={dialogState.defaultAttendeeIds}
          calendars={dialogState.mode === "create" ? editableCalendars : calendars.map((c) => c.calendar)}
          members={members}
          currentUserId={currentUserId}
          canEdit={dialogState.canEdit}
          onClose={() => setDialogState(null)}
        />
      )}

      {showCreateCalendar && <CreateSharedCalendarDialog onClose={() => setShowCreateCalendar(false)} />}

      {sharingCalendar && (
        <CalendarSharingDialog calendarId={sharingCalendar.id} calendarName={sharingCalendar.name} members={members} onClose={() => setSharingCalendar(null)} />
      )}

      {showFindSlot && (
        <FindSlotDialog
          members={members}
          currentUserId={currentUserId}
          workingHours={workingHours}
          onClose={() => setShowFindSlot(false)}
          onUseSlot={(start, end, attendeeIds) => {
            setShowFindSlot(false);
            if (editableCalendars.length === 0) {
              toast.error("Aucun calendrier sur lequel tu peux créer un événement.");
              return;
            }
            setDialogState({ mode: "create", defaultStart: start, defaultEnd: end, defaultAttendeeIds: attendeeIds, canEdit: true });
          }}
        />
      )}

      {showWorkingHours && <WorkingHoursDialog workingHours={workingHours} onClose={() => setShowWorkingHours(false)} />}
    </div>
  );
}
