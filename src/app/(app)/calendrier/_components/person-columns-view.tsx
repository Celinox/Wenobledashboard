"use client";

import { COLOR_CLASSES } from "@/lib/calendar/types";
import type { CalendarColor, EventOccurrence } from "@/lib/calendar/types";

const HOUR_HEIGHT = 48;

function minutesSinceMidnight(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

/**
 * Une colonne par personne (regroupée par organisateur de l'événement) pour
 * un même jour — utile pour trouver un créneau commun (cf. section 17).
 * Simplification assumée : les événements d'un calendrier partagé sont
 * rattachés à leur organisateur, pas à chaque participant.
 */
export function PersonColumnsView({
  day,
  people,
  occurrences,
  currentUserId,
  onEventClick,
}: {
  day: Date;
  people: { id: string; name: string }[];
  occurrences: EventOccurrence[];
  currentUserId: string;
  onEventClick: (occurrence: EventOccurrence) => void;
}) {
  function sameDay(a: Date, b: Date) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  const dayOccurrences = occurrences.filter((o) => sameDay(new Date(o.occurrenceStart), day));

  return (
    <div className="flex overflow-hidden rounded-lg border border-border">
      <div className="w-14 shrink-0 border-r border-border">
        <div className="h-8 border-b border-border" />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} style={{ height: HOUR_HEIGHT }} className="border-b border-border/50 px-1 text-right text-[10px] text-muted-foreground">
            {String(h).padStart(2, "0")}:00
          </div>
        ))}
      </div>
      <div className="flex flex-1 overflow-x-auto">
        {people.map((person) => {
          const personOccurrences = dayOccurrences.filter((o) => o.event.organizer_user_id === person.id);
          return (
            <div key={person.id} className="relative min-w-[130px] flex-1 border-r border-border last:border-r-0">
              <div className="h-8 truncate border-b border-border p-1 text-center text-xs font-medium text-foreground">
                {person.name}
                {person.id === currentUserId && " (toi)"}
              </div>
              <div className="relative" style={{ height: HOUR_HEIGHT * 24 }}>
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} style={{ height: HOUR_HEIGHT }} className="border-b border-border/30" />
                ))}
                {personOccurrences.map((o) => {
                  const startMin = minutesSinceMidnight(o.occurrenceStart);
                  const endMin = minutesSinceMidnight(o.occurrenceEnd) || 24 * 60;
                  const top = (startMin * HOUR_HEIGHT) / 60;
                  const height = Math.max(16, ((endMin - startMin) * HOUR_HEIGHT) / 60);
                  const isPrivateToOthers = o.event.visibility === "private" && o.event.organizer_user_id !== currentUserId;
                  const colorKey: CalendarColor = (o.event.color ?? "orange") as CalendarColor;
                  const colors = isPrivateToOthers ? COLOR_CLASSES.gray : (COLOR_CLASSES[colorKey] ?? COLOR_CLASSES.orange);
                  return (
                    <button
                      key={`${o.event.id}-${o.occurrenceStart}`}
                      type="button"
                      onClick={() => onEventClick(o)}
                      style={{ top, height }}
                      className={`absolute inset-x-0.5 overflow-hidden rounded border px-1 py-0.5 text-left text-[11px] leading-tight ${colors.bg} ${colors.border} ${colors.text}`}
                    >
                      {isPrivateToOthers ? "Occupé" : o.event.title}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
