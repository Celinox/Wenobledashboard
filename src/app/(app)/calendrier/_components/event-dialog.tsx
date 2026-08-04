"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cancelEvent, checkAvailabilityAction, createEvent, respondToEvent, updateEvent } from "@/lib/calendar/actions";
import type { Availability } from "@/lib/calendar/queries";
import { ABSENCE_TYPE_LABELS, COLOR_CLASSES, COLOR_LABELS } from "@/lib/calendar/types";
import type { AbsenceType, Calendar, CalendarColor, CalendarEvent } from "@/lib/calendar/types";

const RECURRENCE_OPTIONS = [
  { value: "none", label: "Ne se répète pas" },
  { value: "DAILY", label: "Chaque jour" },
  { value: "WEEKLY", label: "Chaque semaine" },
  { value: "WEEKDAYS", label: "Jours ouvrés" },
  { value: "MONTHLY", label: "Chaque mois" },
];

const WEEKDAY_CODES = [
  { code: "MO", label: "L" },
  { code: "TU", label: "M" },
  { code: "WE", label: "M" },
  { code: "TH", label: "J" },
  { code: "FR", label: "V" },
  { code: "SA", label: "S" },
  { code: "SU", label: "D" },
];

const AVAILABILITY_LABELS: Record<Availability, string> = { free: "Disponible", busy: "Occupé", tentative: "Peut-être" };

function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function EventDialog({
  mode,
  event,
  defaultStart,
  defaultEnd,
  defaultAttendeeIds,
  calendars,
  members,
  currentUserId,
  canEdit,
  onClose,
}: {
  mode: "create" | "edit";
  event?: CalendarEvent;
  defaultStart?: string;
  defaultEnd?: string;
  defaultAttendeeIds?: string[];
  calendars: Calendar[];
  members: { id: string; name: string }[];
  currentUserId: string;
  canEdit: boolean;
  onClose: () => void;
}) {
  const [calendarId, setCalendarId] = useState(event?.calendar_id ?? calendars[0]?.id ?? "");
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [location, setLocation] = useState(event?.location ?? "");
  const [meetingUrl, setMeetingUrl] = useState(event?.meeting_url ?? "");
  const [startsAt, setStartsAt] = useState(toLocalInputValue(event?.starts_at ?? defaultStart ?? new Date().toISOString()));
  const [endsAt, setEndsAt] = useState(toLocalInputValue(event?.ends_at ?? defaultEnd ?? new Date().toISOString()));
  const [visibility, setVisibility] = useState(event?.visibility ?? "default");
  const [color, setColor] = useState<CalendarColor | "">(event?.color ?? "");
  const [eventKind, setEventKind] = useState(event?.event_kind ?? "event");
  const [absenceType, setAbsenceType] = useState<AbsenceType | "">(event?.absence_type ?? "");
  const [recurrenceFreq, setRecurrenceFreq] = useState(event?.recurrence_rule ? (event.recurrence_rule.includes("BYDAY") ? "WEEKLY_CUSTOM" : (/FREQ=([A-Z]+)/.exec(event.recurrence_rule)?.[1] ?? "none")) : "none");
  const [recurrenceDays, setRecurrenceDays] = useState<string[]>([]);
  const [attendeeIds, setAttendeeIds] = useState<string[]>(
    event?.attendees?.filter((a) => a.user_id).map((a) => a.user_id as string) ?? defaultAttendeeIds ?? []
  );
  const [availability, setAvailability] = useState<Record<string, Availability> | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const isRecurringBase = mode === "edit" && Boolean(event?.recurrence_rule) && !event?.recurrence_parent_id;

  function toggleAttendee(id: string) {
    setAttendeeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setAvailability(null);
  }

  function toggleDay(code: string) {
    setRecurrenceDays((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  }

  function checkAvailability() {
    if (attendeeIds.length === 0) return;
    startTransition(async () => {
      const result = await checkAvailabilityAction(attendeeIds, new Date(startsAt).toISOString(), new Date(endsAt).toISOString());
      setAvailability(result);
    });
  }

  const myAttendee = event?.attendees?.find((a) => a.user_id === currentUserId);

  function respond(status: "accepted" | "declined" | "tentative") {
    if (!event) return;
    const fd = new FormData();
    fd.set("eventId", event.id);
    fd.set("status", status);
    startTransition(async () => {
      const result = await respondToEvent(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Réponse enregistrée.");
        router.refresh();
        onClose();
      }
    });
  }

  function handleCancelEvent(scope?: "this" | "following" | "all") {
    if (!event) return;
    const fd = new FormData();
    fd.set("eventId", event.id);
    fd.set("scope", scope ?? "all");
    fd.set("occurrenceDate", event.occurrence_date ?? event.starts_at.slice(0, 10));
    startTransition(async () => {
      const result = await cancelEvent(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Événement annulé.");
        router.refresh();
        onClose();
      }
    });
  }

  function handleCancelClick() {
    if (isRecurringBase) {
      const choice = window.prompt("Annuler : tape 1 pour cet événement, 2 pour celui-ci et les suivants, 3 pour toute la série");
      if (choice === "1") return handleCancelEvent("this");
      if (choice === "2") return handleCancelEvent("following");
      if (choice === "3") return handleCancelEvent("all");
      return;
    }
    handleCancelEvent("all");
  }

  function submit(scope?: "this" | "following" | "all") {
    const fd = new FormData();
    fd.set("calendarId", calendarId);
    fd.set("title", title);
    fd.set("description", description);
    fd.set("location", location);
    fd.set("meetingUrl", meetingUrl);
    fd.set("startsAt", startsAt);
    fd.set("endsAt", endsAt);
    fd.set("visibility", visibility);
    fd.set("color", color);
    fd.set("eventKind", eventKind);
    fd.set("absenceType", eventKind === "absence" ? absenceType : "");
    fd.set("recurrenceFreq", recurrenceFreq);
    if (recurrenceFreq === "WEEKLY_CUSTOM") recurrenceDays.forEach((d) => fd.append("recurrenceDays", d));
    attendeeIds.forEach((id) => fd.append("attendeeUserIds", id));

    startTransition(async () => {
      if (mode === "create") {
        const result = await createEvent(fd);
        if (result?.error) toast.error(result.error);
        else {
          toast.success("Événement créé.");
          onClose();
          router.refresh();
        }
      } else if (event) {
        fd.set("eventId", event.id);
        fd.set("scope", scope ?? "all");
        if (event.occurrence_date) fd.set("occurrenceDate", event.occurrence_date);
        else fd.set("occurrenceDate", event.starts_at.slice(0, 10));
        const result = await updateEvent(fd);
        if (result?.error) toast.error(result.error);
        else {
          toast.success("Événement mis à jour.");
          onClose();
          router.refresh();
        }
      }
    });
  }

  function handleSubmit() {
    if (!title.trim() || !calendarId) {
      toast.error("Titre et calendrier requis.");
      return;
    }
    if (mode === "edit" && isRecurringBase) {
      const choice = window.prompt("Modifier : tape 1 pour cet événement, 2 pour celui-ci et les suivants, 3 pour toute la série");
      if (choice === "1") return submit("this");
      if (choice === "2") return submit("following");
      if (choice === "3") return submit("all");
      return;
    }
    submit("all");
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Créer un événement" : "Modifier l'événement"}</DialogTitle>
        </DialogHeader>

        <fieldset disabled={!canEdit} className="max-h-[70vh] space-y-3 overflow-y-auto pr-1 text-sm disabled:opacity-70">
          <Input placeholder="Titre" value={title} onChange={(e) => setTitle(e.target.value)} />

          <select value={calendarId} onChange={(e) => setCalendarId(e.target.value)} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
            {calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.calendar_type === "personal" ? "Mon calendrier" : c.name}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Début</Label>
              <Input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Fin</Label>
              <Input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
            </div>
          </div>

          <div>
            <Label className="text-xs">Répétition</Label>
            <select value={recurrenceFreq} onChange={(e) => setRecurrenceFreq(e.target.value)} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
              {RECURRENCE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
              <option value="WEEKLY_CUSTOM">Semaine — jours personnalisés</option>
            </select>
            {recurrenceFreq === "WEEKLY_CUSTOM" && (
              <div className="mt-1.5 flex gap-1">
                {WEEKDAY_CODES.map((d) => (
                  <button
                    key={d.code}
                    type="button"
                    onClick={() => toggleDay(d.code)}
                    className={`size-7 rounded-full border text-xs ${recurrenceDays.includes(d.code) ? "border-accent-orange bg-accent-orange text-white" : "border-border text-muted-foreground"}`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <Input placeholder="Lieu" value={location} onChange={(e) => setLocation(e.target.value)} />
          <Input placeholder="Lien de visioconférence" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} />
          <Textarea placeholder="Description" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Visibilité</Label>
              <select value={visibility} onChange={(e) => setVisibility(e.target.value as "default" | "private")} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                <option value="default">Visible avec ses détails</option>
                <option value="private">Privé (« Occupé » pour les autres)</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Type</Label>
              <select value={eventKind} onChange={(e) => setEventKind(e.target.value as "event" | "absence")} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                <option value="event">Événement</option>
                <option value="absence">Absence</option>
              </select>
            </div>
          </div>

          {eventKind === "absence" && (
            <div>
              <Label className="text-xs">Type d&apos;absence</Label>
              <select value={absenceType} onChange={(e) => setAbsenceType(e.target.value as AbsenceType)} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                <option value="">—</option>
                {Object.entries(ABSENCE_TYPE_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <Label className="text-xs">Couleur</Label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setColor("")}
                className={`rounded-full border px-2 py-1 text-[11px] ${color === "" ? "border-accent-orange" : "border-border"}`}
              >
                Couleur du calendrier
              </button>
              {(Object.keys(COLOR_CLASSES) as CalendarColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  title={COLOR_LABELS[c]}
                  className={`size-6 rounded-full ${COLOR_CLASSES[c].dot} ${color === c ? "ring-2 ring-offset-1 ring-accent-orange" : ""}`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Participants internes</Label>
              {attendeeIds.length > 0 && (
                <button type="button" onClick={checkAvailability} disabled={isPending} className="text-xs text-accent-orange underline">
                  Vérifier les disponibilités
                </button>
              )}
            </div>
            <div className="mt-1 flex max-h-32 flex-col gap-1 overflow-y-auto rounded-lg border border-border p-2">
              {members.map((m) => (
                <label key={m.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1.5">
                    <input type="checkbox" checked={attendeeIds.includes(m.id)} onChange={() => toggleAttendee(m.id)} />
                    {m.name}
                  </span>
                  {availability?.[m.id] && (
                    <span
                      className={
                        availability[m.id] === "busy" ? "text-destructive" : availability[m.id] === "tentative" ? "text-warning" : "text-success"
                      }
                    >
                      {AVAILABILITY_LABELS[availability[m.id]]}
                    </span>
                  )}
                </label>
              ))}
            </div>
          </div>
        </fieldset>

        {mode === "edit" && myAttendee && myAttendee.attendee_role !== "organizer" && (
          <div className="rounded-lg border border-border p-2.5">
            <p className="mb-1.5 text-xs text-muted-foreground">
              Ta réponse à cette invitation
              {myAttendee.attendee_status !== "pending"
                ? ` : ${myAttendee.attendee_status === "accepted" ? "Accepté" : myAttendee.attendee_status === "declined" ? "Refusé" : "Peut-être"}`
                : ""}
            </p>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => respond("accepted")} className="rounded-full border border-success/40 px-2.5 py-1 text-xs text-success">
                Accepter
              </button>
              <button type="button" onClick={() => respond("tentative")} className="rounded-full border border-warning/40 px-2.5 py-1 text-xs text-warning">
                Peut-être
              </button>
              <button type="button" onClick={() => respond("declined")} className="rounded-full border border-destructive/40 px-2.5 py-1 text-xs text-destructive">
                Refuser
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          {mode === "edit" && canEdit ? (
            <button type="button" onClick={handleCancelClick} disabled={isPending} className="text-xs text-destructive underline">
              Annuler l&apos;événement
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose} disabled={isPending}>
              Fermer
            </Button>
            {canEdit && (
              <Button onClick={handleSubmit} disabled={isPending}>
                {mode === "create" ? "Créer" : "Enregistrer"}
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
