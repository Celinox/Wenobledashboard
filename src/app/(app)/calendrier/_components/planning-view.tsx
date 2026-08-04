"use client";

import type { EventOccurrence } from "@/lib/calendar/types";

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

export function PlanningView({
  days,
  occurrences,
  currentUserId,
  onEventClick,
}: {
  days: Date[];
  occurrences: EventOccurrence[];
  currentUserId: string;
  onEventClick: (occurrence: EventOccurrence) => void;
}) {
  const daysWithEvents = days.filter((d) => occurrences.some((o) => sameDay(new Date(o.occurrenceStart), d)));

  return (
    <div className="space-y-4">
      {daysWithEvents.map((day) => {
        const dayOccurrences = occurrences.filter((o) => sameDay(new Date(o.occurrenceStart), day)).sort((a, b) => a.occurrenceStart.localeCompare(b.occurrenceStart));
        return (
          <div key={day.toISOString()}>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {day.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
            </h3>
            <div className="space-y-1">
              {dayOccurrences.map((o) => {
                const isPrivateToOthers = o.event.visibility === "private" && o.event.organizer_user_id !== currentUserId;
                return (
                  <button
                    key={`${o.event.id}-${o.occurrenceStart}`}
                    type="button"
                    onClick={() => onEventClick(o)}
                    className="flex w-full items-center gap-3 rounded-lg border border-border p-2 text-left text-sm hover:bg-muted/40"
                  >
                    <span className="w-28 shrink-0 text-xs text-muted-foreground">
                      {o.event.all_day ? "Toute la journée" : `${formatTime(o.occurrenceStart)} – ${formatTime(o.occurrenceEnd)}`}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground">{isPrivateToOthers ? "Occupé" : o.event.title}</span>
                    {o.event.calendar && o.event.calendar.calendar_type === "shared" && (
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">{o.event.calendar.name}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      {daysWithEvents.length === 0 && <p className="text-sm text-muted-foreground">Aucun événement sur cette période.</p>}
    </div>
  );
}
