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
import { createDeal } from "../actions";
import { DealForm } from "./deal-form";

type StageOption = { id: string; name: string };

export function CreateDealDialog({
  stageId,
  stages,
  profiles,
  currentProfileId,
}: {
  stageId: string;
  stages: StageOption[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="sm" className="w-full justify-start">
            <Plus className="size-4" />
            Affaire
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle affaire</DialogTitle>
        </DialogHeader>
        <DealForm
          action={createDeal}
          profiles={profiles}
          currentProfileId={currentProfileId}
          stages={stages}
          submitLabel="Créer"
          onSuccess={() => setOpen(false)}
          defaultValues={{ stageId }}
        />
      </DialogContent>
    </Dialog>
  );
}
