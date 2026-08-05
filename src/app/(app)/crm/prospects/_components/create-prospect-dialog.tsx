"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ProfileRow } from "@/lib/crm/queries";
import { createProspect } from "../actions";
import { ProspectForm } from "./prospect-form";

export function CreateProspectDialog({
  profiles,
  currentProfileId,
  triggerLabel = "Nouveau prospect",
  onCreated,
}: {
  profiles: ProfileRow[];
  currentProfileId?: string | null;
  triggerLabel?: string;
  onCreated?: (prospectId: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Plus className="size-4" />
            {triggerLabel}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouveau prospect</DialogTitle>
        </DialogHeader>
        <ProspectForm
          action={createProspect}
          profiles={profiles}
          submitLabel="Créer"
          defaultValues={currentProfileId ? { ownerId: currentProfileId } : undefined}
          onSuccess={(prospectId) => {
            setOpen(false);
            if (prospectId) onCreated?.(prospectId);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
