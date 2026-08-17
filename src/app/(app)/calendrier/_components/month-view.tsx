"use client";

import { COLOR_CLASSES } from "@/lib/calendar/types";
import type { CalendarColor, EventOccurrence } from "@/lib/calendar/types";

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function MonthView({
  days,
  anchorMonth,
  occurrences,
  currentUserId,
  onDayClick,
  onEventClick,
}: {
  days: Date[];
  anchorMonth: number;
  occurrences: EventOccurrence[];
  currentUserId: string;
  onDayClick: (day: Date) => void;
  onEventClick: (occurrence: EventOccurrence) => void;
}) {
  const weeks: Date[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  // En dessous de 640px (~7 colonnes trop compressées pour rester lisibles),
  // la grille conserve une largeur minimale et défile horizontalement plutôt
  // que d'écraser les cellules jusqu'à l'illisible (responsive corrigé, cf.
  // audit — le module Calendrier n'avait quasiment aucune classe responsive).
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <div className="min-w-[560px]">
      <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
        {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((d) => (
          <div key={d} className="px-2 py-1.5 text-center">
            {d}
          </div>
        ))}
      </div>
      {weeks.map((week, wi) => (
        <div key={wi} className="grid grid-cols-7 border-b border-border last:border-b-0">
          {week.map((day) => {
            const dayOccurrences = occurrences.filter((o) => sameDay(new Date(o.occurrenceStart), day)).slice(0, 3);
            const total = occurrences.filter((o) => sameDay(new Date(o.occurrenceStart), day)).length;
            const isOtherMonth = day.getMonth() !== anchorMonth;
            return (
              <button
                key={day.toISOString()}
                type="button"
                onClick={() => onDayClick(day)}
                className={`min-h-24 border-r border-border p-1 text-left last:border-r-0 hover:bg-muted/40 ${isOtherMonth ? "bg-muted/20 text-muted-foreground/50" : ""}`}
              >
                <span className="text-xs font-medium">{day.getDate()}</span>
                <div className="mt-1 space-y-0.5">
                  {dayOccurrences.map((o) => {
                    const isPrivateToOthers = o.event.visibility === "private" && o.event.organizer_user_id !== currentUserId;
                    const colorKey: CalendarColor = (o.event.color ?? "orange") as CalendarColor;
                    const colors = isPrivateToOthers ? COLOR_CLASSES.gray : (COLOR_CLASSES[colorKey] ?? COLOR_CLASSES.orange);
                    return (
                      <div
                        key={`${o.event.id}-${o.occurrenceStart}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEventClick(o);
                        }}
                        className={`truncate rounded px-1 py-0.5 text-[10px] ${colors.bg} ${colors.text}`}
                      >
                        {isPrivateToOthers ? "Occupé" : o.event.title}
                      </div>
                    );
                  })}
                  {total > 3 && <p className="text-[10px] text-muted-foreground">+{total - 3} de plus</p>}
                </div>
              </button>
            );
          })}
        </div>
      ))}
      </div>
    </div>
  );
}
