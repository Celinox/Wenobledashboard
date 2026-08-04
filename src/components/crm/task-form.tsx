"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProfileRow } from "@/lib/crm/queries";
import type { Task } from "@/lib/crm/types";

const typeLabels: Record<string, string> = {
  call: "Appel",
  email: "E-mail",
  meeting: "Rendez-vous",
  follow_up: "Relance",
  preparation: "Préparation",
  internal: "Action interne",
  other: "Autre",
};

const priorityLabels: Record<string, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  urgent: "Urgente",
};

export function TaskForm({
  action,
  profiles,
  taskId,
  dealId,
  prospectId,
  defaultValues,
  submitLabel,
  onSuccess,
}: {
  action: (formData: FormData) => Promise<{ error?: string }>;
  profiles: ProfileRow[];
  taskId?: string;
  dealId?: string;
  prospectId?: string;
  defaultValues?: Partial<Task> & { assigneeId?: string };
  submitLabel: string;
  onSuccess?: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await action(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Tâche enregistrée");
      router.refresh();
      onSuccess?.();
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      {taskId && <input type="hidden" name="id" value={taskId} />}
      {dealId && <input type="hidden" name="dealId" value={dealId} />}
      {prospectId && <input type="hidden" name="prospectId" value={prospectId} />}

      <div className="space-y-1.5">
        <Label htmlFor="task-title">Titre</Label>
        <Input
          id="task-title"
          name="title"
          defaultValue={defaultValues?.title}
          placeholder="Ex. Appeler le prospect"
          required
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="task-type">Type</Label>
          <Select name="type" defaultValue={defaultValues?.type ?? "other"}>
            <SelectTrigger id="task-type" className="w-full">
              <SelectValue>
                {(value: string | null) => typeLabels[value ?? "other"]}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {Object.entries(typeLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="task-assignee">Responsable</Label>
          <Select name="assigneeId" defaultValue={defaultValues?.assigneeId}>
            <SelectTrigger id="task-assignee" className="w-full">
              <SelectValue placeholder="Choisir">
                {(value: string | null) => {
                  const profile = profiles.find((p) => p.id === value);
                  return profile ? profile.full_name || profile.email : "Choisir";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {profiles.map((profile) => (
                <SelectItem key={profile.id} value={profile.id}>
                  {profile.full_name || profile.email}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="task-due-date">Échéance</Label>
          <Input
            id="task-due-date"
            name="dueDate"
            type="date"
            defaultValue={defaultValues?.due_date ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-due-time">Heure</Label>
          <Input
            id="task-due-time"
            name="dueTime"
            type="time"
            defaultValue={defaultValues?.due_time ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="task-priority">Priorité</Label>
          <Select name="priority" defaultValue={defaultValues?.priority ?? "normal"}>
            <SelectTrigger id="task-priority" className="w-full">
              <SelectValue>
                {(value: string | null) => priorityLabels[value ?? "normal"]}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {Object.entries(priorityLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="task-reminder">Rappel</Label>
        <Select name="reminder" defaultValue={defaultValues?.reminder ?? "none"}>
          <SelectTrigger id="task-reminder" className="w-full">
            <SelectValue>
              {(value: string | null) =>
                ({
                  none: "Aucun rappel",
                  at_time: "Au moment de l'échéance",
                  "15min": "15 minutes avant",
                  "1hour": "1 heure avant",
                  "1day": "1 jour avant",
                })[value ?? "none"]
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Aucun rappel</SelectItem>
            <SelectItem value="at_time">Au moment de l&apos;échéance</SelectItem>
            <SelectItem value="15min">15 minutes avant</SelectItem>
            <SelectItem value="1hour">1 heure avant</SelectItem>
            <SelectItem value="1day">1 jour avant</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="task-description">Description</Label>
        <Textarea
          id="task-description"
          name="description"
          defaultValue={defaultValues?.description ?? undefined}
          rows={2}
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
