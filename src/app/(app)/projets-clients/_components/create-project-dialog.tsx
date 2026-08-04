"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ProfileRow, ProspectRow } from "@/lib/crm/queries";
import { createClientProject } from "@/lib/client-projects/actions";
import { ClientProjectForm } from "./project-form";

export function CreateClientProjectDialog({ profiles, prospects }: { profiles: ProfileRow[]; prospects: ProspectRow[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button>
            <Plus className="size-4" />
            Créer un projet client
          </Button>
        }
      />
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Créer un projet client</DialogTitle>
        </DialogHeader>
        <ClientProjectForm
          action={createClientProject}
          profiles={profiles}
          prospects={prospects}
          submitLabel="Créer le projet"
          onSuccess={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
