"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateEvent } from "@/lib/calendar/actions";
import { moveTaskDate } from "@/lib/productivity/actions";
import { COLOR_CLASSES } from "@/lib/calendar/types";
import type { CalendarColor, EventOccurrence } from "@/lib/calendar/types";
import { layoutOverlaps } from "../_lib/overlap-layout";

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
  boardId = null,
  snapMinutes = 5,
  hourHeight = 56,
  availabilityOnly = false,
  onSlotClick,
  onEventClick,
}: {
  days: Date[];
  occurrences: EventOccurrence[];
  currentUserId: string;
  boardId?: string | null;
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
  // Mise à jour optimiste : dès le relâchement, la nouvelle position est
  // conservée ici et affichée immédiatement, avant même que la sauvegarde
  // serveur ne parte. Sans ça, `dragState` repasse à null et le rendu
  // retombe un instant sur la position d'origine (les `occurrences` du
  // parent n'ont pas encore été rafraîchies) avant de sauter à la nouvelle
  // position une fois `router.refresh()` résolu — c'est le "retour temporaire
  // à l'ancienne position" du diagnostic. Effacé au succès (le refresh a
  // alors la bonne donnée) ou restauré à l'ancienne position en cas d'échec.
  const [optimisticMoves, setOptimisticMoves] = useState<Map<string, { dayIndex: number; startMin: number; endMin: number; savedAt: "saving" | "saved" | "error" }>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);
  // Le navigateur émet toujours un `click` juste après le `pointerup` qui
  // termine un glisser-déposer, même sur le même élément — sans ce garde-fou,
  // ce clic fantôme rouvrait la fiche (ou, pour une tâche, redirigeait vers
  // Productivity) juste après chaque déplacement. Positionné en ref (pas en
  // state) car il doit être lu de façon synchrone par le handler `onClick`
  // qui suit immédiatement le `pointerup` dans la même passe du navigateur.
  const justDraggedRef = useRef(false);

  function snap(minutes: number): number {
    return Math.round(minutes / snapMinutes) * snapMinutes;
  }

  function occurrencesForDay(day: Date) {
    return occurrences.filter((o) => sameDay(new Date(o.occurrenceStart), day));
  }

  function handlePointerDown(e: React.PointerEvent, occurrence: EventOccurrence, mode: "move" | "resize") {
    e.stopPropagation();
    e.preventDefault();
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
    // Un vrai déplacement a eu lieu : le `click` natif que le navigateur va
    // émettre juste après ce `pointerup` (sur le même élément) ne doit pas
    // rouvrir la fiche ni naviguer — voir `justDraggedRef`.
    justDraggedRef.current = true;
    const dayBase = new Date(days[previewDayIndex]);
    dayBase.setHours(0, 0, 0, 0);
    const newStart = new Date(dayBase.getTime() + previewStartMin * 60000);
    const newEnd = new Date(dayBase.getTime() + previewEndMin * 60000);
    setDragState(null);

    // Une tâche affichée dans le calendrier est un pseudo-événement (id
    // `task-<uuid>`, jamais une ligne réelle de `calendar_events`) — l'écrire
    // via `updateEvent` échouerait systématiquement. Elle n'a pas d'horaire
    // propre (seulement une date), donc seul un changement de JOUR est
    // persisté ; un simple réajustement vertical/de durée ne modifie rien de
    // réel et est silencieusement ignoré plutôt que de prétendre sauvegarder.
    if (occurrence.event.linked_entity_type === "productivity_task") {
      const taskId = occurrence.event.linked_entity_id;
      const originalDayIso = days[dragState.originalDayIndex].toISOString().slice(0, 10);
      const newDayIso = newStart.toISOString().slice(0, 10);
      if (!taskId || !boardId || newDayIso === originalDayIso) return;

      const eventKey = occurrence.event.id;
      setOptimisticMoves((prev) => {
        const next = new Map(prev);
        next.set(eventKey, { dayIndex: previewDayIndex, startMin: previewStartMin, endMin: previewEndMin, savedAt: "saving" });
        return next;
      });

      const fd = new FormData();
      fd.set("taskId", taskId);
      fd.set("boardId", boardId);
      fd.set("plannedDate", newDayIso);

      moveTaskDate(fd).then((result) => {
        if (result?.error) {
          toast.error(result.error || "Le déplacement n'a pas pu être enregistré. La tâche a été remise à son ancienne position.");
          setOptimisticMoves((prev) => {
            const next = new Map(prev);
            next.delete(eventKey);
            return next;
          });
          return;
        }
        setOptimisticMoves((prev) => {
          const next = new Map(prev);
          const current = next.get(eventKey);
          if (current) next.set(eventKey, { ...current, savedAt: "saved" });
          return next;
        });
        router.refresh();
        setTimeout(() => {
          setOptimisticMoves((prev) => {
            const next = new Map(prev);
            next.delete(eventKey);
            return next;
          });
        }, 600);
      });
      return;
    }

    const isRecurringBase = Boolean(occurrence.event.recurrence_rule) && !occurrence.event.recurrence_parent_id;
    let scope: "this" | "following" | "all" = "all";
    if (isRecurringBase) {
      const choice = window.prompt("Déplacer : tape 1 pour cet événement, 2 pour celui-ci et les suivants, 3 pour toute la série", "1");
      if (choice === "2") scope = "following";
      else if (choice === "3") scope = "all";
      else if (choice === "1") scope = "this";
      else return;
    }

    // Le déplacement visuel est déjà fait (dragState en pilotait l'aperçu) ;
    // on le fige ici comme donnée optimiste pendant que la sauvegarde part en
    // arrière-plan — jamais d'attente serveur avant que l'événement bouge à l'écran.
    const eventKey = occurrence.event.id;
    setOptimisticMoves((prev) => {
      const next = new Map(prev);
      next.set(eventKey, { dayIndex: previewDayIndex, startMin: previewStartMin, endMin: previewEndMin, savedAt: "saving" });
      return next;
    });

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
      if (result?.error) {
        toast.error(result.error || "Le déplacement n'a pas pu être enregistré. L'événement a été remis à son ancienne position.");
        setOptimisticMoves((prev) => {
          const next = new Map(prev);
          next.delete(eventKey);
          return next;
        });
        return;
      }
      // Succès silencieux (pas de toast) : on garde l'aperçu optimiste un
      // court instant le temps que router.refresh() ramène la vraie donnée,
      // puis on relâche l'override pour repasser sur les props à jour.
      setOptimisticMoves((prev) => {
        const next = new Map(prev);
        const current = next.get(eventKey);
        if (current) next.set(eventKey, { ...current, savedAt: "saved" });
        return next;
      });
      router.refresh();
      setTimeout(() => {
        setOptimisticMoves((prev) => {
          const next = new Map(prev);
          next.delete(eventKey);
          return next;
        });
      }, 600);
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
          const dayOccurrences = occurrencesForDay(day)
            .filter((o) => !(dragState?.occurrence === o && dragState.previewDayIndex !== dayIndex))
            .filter((o) => {
              const override = optimisticMoves.get(o.event.id);
              return !(override && override.dayIndex !== dayIndex);
            });
          const draggedIntoThisDay = dragState && dragState.previewDayIndex === dayIndex && dragState.originalDayIndex !== dayIndex ? dragState.occurrence : null;
          // Un événement déplacé optimistiquement vers CE jour depuis un autre
          // jour n'apparaît pas dans `occurrencesForDay(day)` (basé sur sa date
          // d'origine) — il faut le rattacher ici explicitement.
          const optimisticIntoThisDay = occurrences.filter((o) => {
            const override = optimisticMoves.get(o.event.id);
            if (!override || override.dayIndex !== dayIndex) return false;
            const originalDayIndex = days.findIndex((d) => sameDay(d, new Date(o.occurrenceStart)));
            return originalDayIndex !== dayIndex;
          });
          const itemsForDay = [...dayOccurrences, ...(draggedIntoThisDay ? [draggedIntoThisDay] : []), ...optimisticIntoThisDay];

          function getTimes(o: EventOccurrence) {
            if (dragState?.occurrence === o) return { start: dragState.previewStartMin, end: dragState.previewEndMin };
            const override = optimisticMoves.get(o.event.id);
            if (override) return { start: override.startMin, end: override.endMin };
            return { start: minutesSinceMidnight(o.occurrenceStart), end: minutesSinceMidnight(o.occurrenceEnd) || MINUTES_IN_DAY };
          }

          const overlapLayout = layoutOverlaps(itemsForDay, (o) => getTimes(o).start, (o) => getTimes(o).end);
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
                {itemsForDay.map((o) => {
                  const isDragging = dragState?.occurrence === o;
                  const { start: startMin, end: endMin } = getTimes(o);
                  const top = startMin * minuteHeight;
                  const height = Math.max(16, (endMin - startMin) * minuteHeight);
                  const isPrivateToOthers = o.event.visibility === "private" && o.event.organizer_user_id !== currentUserId;
                  const colorKey: CalendarColor = (o.event.color ?? "orange") as CalendarColor;
                  const colors = o.event.linked_entity_type ? COLOR_CLASSES.blue : isPrivateToOthers ? COLOR_CLASSES.gray : COLOR_CLASSES[colorKey] ?? COLOR_CLASSES.orange;
                  const saveStatus = optimisticMoves.get(o.event.id)?.savedAt;
                  // Placement côte à côte des événements simultanés — jamais
                  // dessinés l'un sur l'autre (cf. moteur de chevauchement).
                  const { column, columnCount } = overlapLayout.get(o) ?? { column: 0, columnCount: 1 };
                  const gapPct = 1.5;
                  const widthPct = 100 / columnCount;
                  const leftPct = column * widthPct;
                  return (
                    <div
                      key={`${o.event.id}-${o.occurrenceStart}`}
                      onPointerDown={availabilityOnly ? undefined : (e) => handlePointerDown(e, o, "move")}
                      onClick={
                        availabilityOnly
                          ? undefined
                          : (e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              if (justDraggedRef.current) {
                                justDraggedRef.current = false;
                                return;
                              }
                              if (!dragState) onEventClick(o);
                            }
                      }
                      style={{
                        top,
                        height,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - ${gapPct * 2}px)`,
                        zIndex: isDragging ? 20 : columnCount - column,
                      }}
                      title={availabilityOnly || isPrivateToOthers ? "Occupé" : o.event.title}
                      className={`absolute overflow-hidden rounded border px-1 py-0.5 text-[11px] leading-tight select-none ${availabilityOnly ? "cursor-default" : "cursor-grab"} ${colors.bg} ${colors.border} ${colors.text} ${isDragging ? "opacity-70 shadow-md" : ""}`}
                    >
                      <span className="flex items-center gap-1 font-medium">
                        <span className={`size-1.5 shrink-0 rounded-full ${colors.dot}`} />
                        <span className="truncate">{availabilityOnly || isPrivateToOthers ? "Occupé" : o.event.title}</span>
                      </span>
                      {saveStatus === "saving" && <span className="block text-[9px] italic opacity-80">Enregistrement…</span>}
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
