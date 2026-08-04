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
import { createInternalTask } from "@/lib/internal-projects/actions";
import { PRIORITY_LABELS } from "@/lib/internal-projects/types";

export function CreateTaskDialog({
  projectId,
  parentTaskId,
  profiles,
  triggerLabel = "Ajouter une tâche",
}: {
  projectId?: string;
  parentTaskId?: string;
  profiles: ProfileRow[];
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await createInternalTask(formData);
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
          <Button variant="outline" size="sm">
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
          {projectId && <input type="hidden" name="projectId" value={projectId} />}
          {parentTaskId && <input type="hidden" name="parentTaskId" value={parentTaskId} />}

          <div className="space-y-1.5">
            <Label htmlFor="task-title">Titre</Label>
            <Input id="task-title" name="title" placeholder="Ex. Intégrer la page d'accueil" required />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="task-description">Description (facultatif)</Label>
            <Textarea id="task-description" name="description" rows={2} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="task-assignee">Responsable</Label>
              <Select name="assigneeUserId">
                <SelectTrigger id="task-assignee" className="w-full">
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
              <Label htmlFor="task-priority">Priorité</Label>
              <Select name="priority" defaultValue="normal">
                <SelectTrigger id="task-priority" className="w-full">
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
              <Label htmlFor="task-start">Date de début</Label>
              <Input id="task-start" name="startDate" type="date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="task-due">Échéance</Label>
              <Input id="task-due" name="dueDate" type="date" />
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
