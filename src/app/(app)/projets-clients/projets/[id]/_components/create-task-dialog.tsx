"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProfileRow } from "@/lib/crm/queries";
import { createClientProjectTask } from "@/lib/client-projects/actions";
import { PRIORITY_LABELS } from "@/lib/client-projects/types";

export function CreateClientTaskDialog({
  projectId,
  sectionId,
  parentTaskId,
  profiles,
  triggerLabel = "Ajouter une tâche",
  triggerVariant = "outline",
}: {
  projectId: string;
  sectionId?: string | null;
  parentTaskId?: string;
  profiles: ProfileRow[];
  triggerLabel?: string;
  triggerVariant?: "outline" | "ghost";
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createClientProjectTask(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Tâche créée.");
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant={triggerVariant} size="sm">
            <Plus className="size-4" />
            {triggerLabel}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{parentTaskId ? "Ajouter une sous-tâche" : "Ajouter une tâche"}</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="space-y-4">
          <input type="hidden" name="projectId" value={projectId} />
          {sectionId && <input type="hidden" name="sectionId" value={sectionId} />}
          {parentTaskId && <input type="hidden" name="parentTaskId" value={parentTaskId} />}

          <div className="space-y-1.5">
            <Label htmlFor="ct-title">Titre</Label>
            <Input id="ct-title" name="title" placeholder="Ex. Intégrer la page d'accueil" required />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ct-description">Description (facultatif)</Label>
            <Textarea id="ct-description" name="description" rows={2} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ct-assignee">Responsable</Label>
              <Select name="assigneeUserId">
                <SelectTrigger id="ct-assignee" className="w-full">
                  <SelectValue placeholder="Non assignée">
                    {(value: string | null) => {
                      if (!value || value === "none") return "Non assignée";
                      const profile = profiles.find((p) => p.id === value);
                      return profile ? profile.full_name || profile.email : "Non assignée";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Non assignée</SelectItem>
                  {profiles.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.full_name || p.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-priority">Priorité</Label>
              <Select name="priority" defaultValue="normal">
                <SelectTrigger id="ct-priority" className="w-full">
                  <SelectValue placeholder="Normale">
                    {(value: string | null) => PRIORITY_LABELS[(value as keyof typeof PRIORITY_LABELS) ?? "normal"]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ct-start">Date de début</Label>
              <Input id="ct-start" name="startDate" type="date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ct-due">Échéance</Label>
              <Input id="ct-due" name="dueDate" type="date" />
            </div>
          </div>

          <Button type="submit" disabled={isPending} className="w-full">
            Créer la tâche
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
