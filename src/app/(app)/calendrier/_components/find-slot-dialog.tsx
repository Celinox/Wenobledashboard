"use client";

import { useState, useTransition } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { findAvailableSlotsAction } from "@/lib/calendar/actions";
import type { WorkingHoursConfiguration } from "@/lib/calendar/types";

function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(dateIso);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function FindSlotDialog({
  members,
  currentUserId,
  workingHours,
  onClose,
  onUseSlot,
}: {
  members: { id: string; name: string }[];
  currentUserId: string;
  workingHours: WorkingHoursConfiguration;
  onClose: () => void;
  onUseSlot: (start: string, end: string, attendeeIds: string[]) => void;
}) {
  const [attendeeIds, setAttendeeIds] = useState<string[]>([currentUserId]);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [periodDays, setPeriodDays] = useState(7);
  const [slots, setSlots] = useState<{ start: string; end: string }[] | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<{ start: string; end: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function toggle(id: string) {
    setAttendeeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function search() {
    startTransition(async () => {
      const start = todayIso();
      const allSlots: { start: string; end: string }[] = [];
      for (let i = 0; i < periodDays; i++) {
        const day = addDaysIso(start, i);
        const dayOfWeek = new Date(day).getDay();
        if (!workingHours.days.includes(dayOfWeek)) continue;
        const from = `${day}T${workingHours.start}:00`;
        const to = `${day}T${workingHours.end}:00`;
        const daySlots = await findAvailableSlotsAction(attendeeIds, durationMinutes, new Date(from).toISOString(), new Date(to).toISOString());
        allSlots.push(...daySlots);
        if (allSlots.length >= 10) break;
      }
      setSlots(allSlots.slice(0, 10));
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Trouver un créneau</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div>
            <Label className="text-xs">Participants</Label>
            <div className="mt-1 flex max-h-32 flex-col gap-1 overflow-y-auto rounded-lg border border-border p-2">
              {members.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={attendeeIds.includes(m.id)} onChange={() => toggle(m.id)} />
                  {m.name}
                  {m.id === currentUserId && " (toi)"}
                </label>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Durée (minutes)</Label>
              <Input type="number" min={5} step={5} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} />
            </div>
            <div>
              <Label className="text-xs">Période (jours)</Label>
              <select value={periodDays} onChange={(e) => setPeriodDays(Number(e.target.value))} className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
                <option value={7}>Cette semaine</option>
                <option value={14}>Deux semaines</option>
                <option value={30}>Ce mois</option>
              </select>
            </div>
          </div>
          <Button onClick={search} disabled={isPending || attendeeIds.length === 0} size="sm">
            Chercher
          </Button>

          {slots && (
            <div className="space-y-1">
              {slots.length === 0 && <p className="text-xs text-muted-foreground">Aucun créneau libre trouvé sur cette période.</p>}
              {slots.map((s) => {
                const isSelected = selectedSlot?.start === s.start;
                return (
                  <button
                    key={s.start}
                    type="button"
                    onClick={() => setSelectedSlot(s)}
                    className={`w-full rounded-lg border p-2 text-left text-xs ${isSelected ? "border-accent-orange bg-accent-orange/10 text-accent-orange" : "border-border text-foreground"}`}
                  >
                    {new Date(s.start).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" })} ·{" "}
                    {new Date(s.start).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} –{" "}
                    {new Date(s.end).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                    {isSelected && " · Sélectionné"}
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Fermer
          </Button>
          {selectedSlot && (
            <Button onClick={() => onUseSlot(selectedSlot.start, selectedSlot.end, attendeeIds)} size="sm">
              Utiliser ce créneau
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
