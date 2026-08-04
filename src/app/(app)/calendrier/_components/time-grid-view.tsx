"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateEvent } from "@/lib/calendar/actions";
import { COLOR_CLASSES } from "@/lib/calendar/types";
import type { CalendarColor, EventOccurrence } from "@/lib/calendar/types";

const MINUTES_IN_DAY = 24 * 60;

function minutesSinceMidnight(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function formatHour(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

export function TimeGridView({
  days,
  occurrences,
  currentUserId,
  snapMinutes = 5,
  hourHeight = 56,
  availabilityOnly = false,
  onSlotClick,
  onEventClick,
}: {
  days: Date[];
  occurrences: EventOccurrence[];
  currentUserId: string;
  snapMinutes?: number;
  hourHeight?: number;
  availabilityOnly?: boolean;
  onSlotClick: (start: Date, end: Date) => void;
  onEventClick: (occurrence: EventOccurrence) => void;
}) {
  const router = useRouter();
  const minuteHeight = hourHeight / 60;
  const [dragState, setDragState] = useState<{
    occurrence: EventOccurrence;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    originalDayIndex: number;
    originalStartMin: number;
    originalEndMin: number;
    previewDayIndex: number;
    previewStartMin: number;
    previewEndMin: number;
  } | null>(null);
  const [selectState, setSelectState] = useState<{ dayIndex: number; anchorMin: number; currentMin: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  function snap(minutes: number): number {
    return Math.round(minutes / snapMinutes) * snapMinutes;
  }

  function occurrencesForDay(day: Date) {
    return occurrences.filter((o) => sameDay(new Date(o.occurrenceStart), day));
  }

  function handlePointerDown(e: React.PointerEvent, occurrence: EventOccurrence, mode: "move" | "resize") {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    const startMin = minutesSinceMidnight(occurrence.occurrenceStart);
    const endMin = minutesSinceMidnight(occurrence.occurrenceEnd) || MINUTES_IN_DAY;
    const dayIndex = days.findIndex((d) => sameDay(d, new Date(occurrence.occurrenceStart)));
    setDragState({
      occurrence,
      mode,
      startX: e.clientX,
      startY: e.clientY,
      originalDayIndex: dayIndex,
      originalStartMin: startMin,
      originalEndMin: endMin,
      previewDayIndex: dayIndex,
      previewStartMin: startMin,
      previewEndMin: endMin,
    });
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragState) return;
    const deltaY = e.clientY - dragState.startY;
    const deltaMin = snap(deltaY / minuteHeight);
    if (dragState.mode === "move") {
      const columnWidth = (containerRef.current?.getBoundingClientRect().width ?? days.length * 120) / days.length;
      const deltaX = e.clientX - dragState.startX;
      const deltaDays = Math.round(deltaX / columnWidth);
      const previewDayIndex = Math.min(days.length - 1, Math.max(0, dragState.originalDayIndex + deltaDays));
      const duration = dragState.originalEndMin - dragState.originalStartMin;
      const newStart = Math.max(0, Math.min(MINUTES_IN_DAY - duration, dragState.originalStartMin + deltaMin));
      setDragState({ ...dragState, previewDayIndex, previewStartMin: newStart, previewEndMin: newStart + duration });
    } else {
      const newEnd = Math.max(dragState.originalStartMin + snapMinutes, Math.min(MINUTES_IN_DAY, dragState.originalEndMin + deltaMin));
      setDragState({ ...dragState, previewEndMin: newEnd });
    }
  }

  function handleSlotPointerDown(e: React.PointerEvent, dayIndex: number) {
    if (dragState) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const anchorMin = Math.max(0, Math.min(MINUTES_IN_DAY, snap((e.clientY - rect.top) / minuteHeight)));
    setSelectState({ dayIndex, anchorMin, currentMin: anchorMin });
  }

  function handleSlotPointerMove(e: React.PointerEvent) {
    if (!selectState) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const currentMin = Math.max(0, Math.min(MINUTES_IN_DAY, snap((e.clientY - rect.top) / minuteHeight)));
    setSelectState({ ...selectState, currentMin });
  }

  function handleSlotPointerUp(day: Date) {
    if (!selectState) return;
    const { anchorMin, currentMin } = selectState;
    setSelectState(null);
    const rawStart = Math.min(anchorMin, currentMin);
    const rawEnd = Math.max(anchorMin, currentMin);
    // Un simple clic (sans glissement) crée un créneau d'une heure par défaut ; un glissement conserve la plage exacte choisie.
    const hasDragged = rawEnd - rawStart >= snapMinutes;
    const startMin = rawStart;
    const endMin = hasDragged ? rawEnd : Math.min(MINUTES_IN_DAY, rawStart + 60);
    const dayBase = new Date(day);
    dayBase.setHours(0, 0, 0, 0);
    const start = new Date(dayBase.getTime() + startMin * 60000);
    const end = new Date(dayBase.getTime() + endMin * 60000);
    onSlotClick(start, end);
  }

  function handlePointerUp() {
    if (!dragState) return;
    const { occurrence, previewDayIndex, previewStartMin, previewEndMin } = dragState;
    if (previewDayIndex === dragState.originalDayIndex && previewStartMin === dragState.originalStartMin && previewEndMin === dragState.originalEndMin) {
      setDragState(null);
      return;
    }
    const dayBase = new Date(days[previewDayIndex]);
    dayBase.setHours(0, 0, 0, 0);
    const newStart = new Date(dayBase.getTime() + previewStartMin * 60000);
    const newEnd = new Date(dayBase.getTime() + previewEndMin * 60000);
    setDragState(null);

    const isRecurringBase = Boolean(occurrence.event.recurrence_rule) && !occurrence.event.recurrence_parent_id;
    let scope: "this" | "following" | "all" = "all";
    if (isRecurringBase) {
      const choice = window.prompt("Déplacer : tape 1 pour cet événement, 2 pour celui-ci et les suivants, 3 pour toute la série", "1");
      if (choice === "2") scope = "following";
      else if (choice === "3") scope = "all";
      else if (choice === "1") scope = "this";
      else return;
    }

    const fd = new FormData();
    fd.set("eventId", occurrence.event.id);
    fd.set("scope", scope);
    fd.set("occurrenceDate", occurrence.event.occurrence_date ?? occurrence.occurrenceStart.slice(0, 10));
    fd.set("title", occurrence.event.title);
    fd.set("description", occurrence.event.description ?? "");
    fd.set("location", occurrence.event.location ?? "");
    fd.set("meetingUrl", occurrence.event.meeting_url ?? "");
    fd.set("visibility", occurrence.event.visibility);
    fd.set("startsAt", newStart.toISOString());
    fd.set("endsAt", newEnd.toISOString());

    updateEvent(fd).then((result) => {
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex rounded-lg border border-border" onPointerMove={handlePointerMove} onPointerUp={handlePointerUp}>
      <div className="w-14 shrink-0 border-r border-border">
        <div className="h-8 border-b border-border" />
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} style={{ height: hourHeight }} className="border-b border-border/50 px-1 text-right text-[10px] text-muted-foreground">
            {formatHour(h)}
          </div>
        ))}
      </div>
      <div ref={containerRef} className="flex flex-1 overflow-x-auto">
        {days.map((day, dayIndex) => {
          const dayOccurrences = occurrencesForDay(day).filter((o) => !(dragState?.occurrence === o && dragState.previewDayIndex !== dayIndex));
          const draggedIntoThisDay = dragState && dragState.previewDayIndex === dayIndex && dragState.originalDayIndex !== dayIndex ? dragState.occurrence : null;
          return (
            <div key={day.toISOString()} className="relative min-w-[120px] flex-1 border-r border-border last:border-r-0">
              <div className="h-8 border-b border-border p-1 text-center text-xs font-medium text-foreground">
                {day.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}
              </div>
              <div
                className="relative"
                style={{ height: hourHeight * 24 }}
                onPointerDown={(e) => handleSlotPointerDown(e, dayIndex)}
                onPointerMove={handleSlotPointerMove}
                onPointerUp={() => handleSlotPointerUp(day)}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} style={{ height: hourHeight }} className="border-b border-border/30" />
                ))}
                {selectState && selectState.dayIndex === dayIndex && (
                  <div
                    className="pointer-events-none absolute inset-x-0.5 rounded border border-accent-orange bg-accent-orange/20"
                    style={{
                      top: Math.min(selectState.anchorMin, selectState.currentMin) * minuteHeight,
                      height: Math.max(snapMinutes, Math.abs(selectState.currentMin - selectState.anchorMin)) * minuteHeight,
                    }}
                  />
                )}
                {[...dayOccurrences, ...(draggedIntoThisDay ? [draggedIntoThisDay] : [])].map((o) => {
                  const isDragging = dragState?.occurrence === o;
                  const startMin = isDragging ? dragState.previewStartMin : minutesSinceMidnight(o.occurrenceStart);
                  const endMin = isDragging ? dragState.previewEndMin : minutesSinceMidnight(o.occurrenceEnd) || MINUTES_IN_DAY;
                  const top = startMin * minuteHeight;
                  const height = Math.max(16, (endMin - startMin) * minuteHeight);
                  const isPrivateToOthers = o.event.visibility === "private" && o.event.organizer_user_id !== currentUserId;
                  const colorKey: CalendarColor = (o.event.color ?? "orange") as CalendarColor;
                  const colors = o.event.linked_entity_type ? COLOR_CLASSES.blue : isPrivateToOthers ? COLOR_CLASSES.gray : COLOR_CLASSES[colorKey] ?? COLOR_CLASSES.orange;
                  return (
                    <div
                      key={`${o.event.id}-${o.occurrenceStart}`}
                      onPointerDown={availabilityOnly ? undefined : (e) => handlePointerDown(e, o, "move")}
                      onClick={
                        availabilityOnly
                          ? undefined
                          : (e) => {
                              e.stopPropagation();
                              if (!dragState) onEventClick(o);
                            }
                      }
                      style={{ top, height }}
                      className={`absolute inset-x-0.5 overflow-hidden rounded border px-1 py-0.5 text-[11px] leading-tight ${availabilityOnly ? "cursor-default" : "cursor-grab"} ${colors.bg} ${colors.border} ${colors.text} ${isDragging ? "opacity-70 shadow-md" : ""}`}
                    >
                      <span className="flex items-center gap-1 font-medium">
                        <span className={`size-1.5 shrink-0 rounded-full ${colors.dot}`} />
                        {availabilityOnly || isPrivateToOthers ? "Occupé" : o.event.title}
                      </span>
                      {!availabilityOnly && (
                        <div
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            handlePointerDown(e, o, "resize");
                          }}
                          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize"
                        />
                      )}
                    </div>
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
