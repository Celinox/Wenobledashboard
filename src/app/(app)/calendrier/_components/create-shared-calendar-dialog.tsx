"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { createSharedCalendar } from "@/lib/calendar/actions";

export function CreateSharedCalendarDialog({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit() {
    if (!name.trim()) {
      toast.error("Nom requis.");
      return;
    }
    const fd = new FormData();
    fd.set("name", name.trim());
    fd.set("description", description.trim());
    startTransition(async () => {
      const result = await createSharedCalendar(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Calendrier créé — gère ses permissions depuis sa fiche.");
        onClose();
        router.refresh();
      }
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nouveau calendrier partagé</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input placeholder="Nom (ex. Commercial, Production…)" value={name} onChange={(e) => setName(e.target.value)} />
          <Textarea placeholder="Description (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={isPending}>
            Créer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
