"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { saveUserPreferences } from "@/lib/calendar/actions";
import type { WorkingHoursConfiguration } from "@/lib/calendar/types";

const DAYS = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mer" },
  { value: 4, label: "Jeu" },
  { value: 5, label: "Ven" },
  { value: 6, label: "Sam" },
  { value: 0, label: "Dim" },
];

export function WorkingHoursDialog({ workingHours, onClose }: { workingHours: WorkingHoursConfiguration; onClose: () => void }) {
  const [days, setDays] = useState<number[]>(workingHours.days);
  const [start, setStart] = useState(workingHours.start);
  const [end, setEnd] = useState(workingHours.end);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function toggleDay(d: number) {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }

  function submit() {
    const fd = new FormData();
    days.forEach((d) => fd.append("workingDays", String(d)));
    fd.set("workStart", start);
    fd.set("workEnd", end);
    startTransition(async () => {
      const result = await saveUserPreferences(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Horaires enregistrés.");
        onClose();
        router.refresh();
      }
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Mes horaires de travail</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div>
            <Label className="text-xs">Jours travaillés</Label>
            <div className="mt-1 flex gap-1">
              {DAYS.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => toggleDay(d.value)}
                  className={`size-9 rounded-full border text-xs ${days.includes(d.value) ? "border-accent-orange bg-accent-orange text-white" : "border-border text-muted-foreground"}`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">Début</Label>
              <Input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">Fin</Label>
              <Input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={isPending}>
            Enregistrer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
