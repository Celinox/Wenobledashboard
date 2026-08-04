"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { ProfileRow } from "@/lib/crm/queries";
import { createInternalProject } from "@/lib/internal-projects/actions";
import { ProjectForm } from "./project-form";

export function CreateProjectDialog({ profiles }: { profiles: ProfileRow[] }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button>
            <Plus className="size-4" />
            Créer un projet interne
          </Button>
        }
      />
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Créer un projet interne</DialogTitle>
        </DialogHeader>
        <ProjectForm
          action={createInternalProject}
          profiles={profiles}
          submitLabel="Créer le projet"
          onSuccess={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
