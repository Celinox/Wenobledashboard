"use client";

import { useEffect, useState } from "react";
import { checkAvailabilityAction } from "@/lib/calendar/actions";
import type { Availability } from "@/lib/calendar/queries";

const STATUS_LABELS: Record<Availability, string> = { free: "Disponible", busy: "Occupé", tentative: "Peut-être" };
const STATUS_DOT: Record<Availability, string> = { free: "bg-success", busy: "bg-destructive", tentative: "bg-warning" };

export function TeamAvailabilityPanel({
  members,
  currentUserId,
  accessibleCalendarByUser,
  selectedCalendarIds,
  onToggleCalendar,
}: {
  members: { id: string; name: string; avatarUrl: string | null }[];
  currentUserId: string;
  accessibleCalendarByUser: Map<string, string>;
  selectedCalendarIds: string[];
  onToggleCalendar: (calendarId: string) => void;
}) {
  const [statusByUser, setStatusByUser] = useState<Record<string, Availability>>({});

  useEffect(() => {
    const now = new Date();
    const soon = new Date(now.getTime() + 30 * 60000);
    checkAvailabilityAction(
      members.map((m) => m.id),
      now.toISOString(),
      soon.toISOString()
    ).then(setStatusByUser);
  }, [members]);

  return (
    <div className="rounded-lg border border-border p-3">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Disponibilités de l&apos;équipe</h2>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
        {members.map((m) => {
          const status = statusByUser[m.id] ?? "free";
          const calendarId = accessibleCalendarByUser.get(m.id);
          const shown = calendarId ? selectedCalendarIds.includes(calendarId) : false;
          return (
            <button
              key={m.id}
              type="button"
              disabled={!calendarId}
              onClick={() => calendarId && onToggleCalendar(calendarId)}
              className={`flex items-center gap-2 rounded-lg border p-1.5 text-left text-xs disabled:cursor-not-allowed disabled:opacity-50 ${shown ? "border-accent-orange bg-accent-orange/5" : "border-border"}`}
              title={calendarId ? undefined : "Pas d'accès à ce calendrier"}
            >
              <span className={`size-2 shrink-0 rounded-full ${STATUS_DOT[status]}`} />
              <span className="min-w-0 flex-1 truncate text-foreground">
                {m.name}
                {m.id === currentUserId && " (toi)"}
              </span>
              <span className="shrink-0 text-[10px] text-muted-foreground">{STATUS_LABELS[status]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
