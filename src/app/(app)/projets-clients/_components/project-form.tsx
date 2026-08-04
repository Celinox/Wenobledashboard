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
import type { ProspectRow } from "@/lib/crm/queries";
import { PRIORITY_LABELS } from "@/lib/client-projects/types";

function prospectLabel(p: ProspectRow) {
  return p.company ? `${p.company} — ${p.first_name} ${p.last_name}` : `${p.first_name} ${p.last_name}`;
}

export function ClientProjectForm({
  action,
  profiles,
  prospects,
  projectId,
  defaultValues,
  submitLabel,
  onSuccess,
}: {
  action: (formData: FormData) => Promise<{ error?: string }>;
  profiles: ProfileRow[];
  prospects: ProspectRow[];
  projectId?: string;
  defaultValues?: {
    name?: string;
    description?: string;
    objective?: string;
    expectedOutcome?: string;
    priority?: string;
    clientId?: string;
    projectOwnerUserId?: string;
    startDate?: string;
    dueDate?: string;
    visibility?: string;
  };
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
      toast.success("Projet client enregistré.");
      router.refresh();
      onSuccess?.();
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      {projectId && <input type="hidden" name="id" value={projectId} />}

      <div className="space-y-1.5">
        <Label htmlFor="cp-name">Nom du projet</Label>
        <Input id="cp-name" name="name" defaultValue={defaultValues?.name} placeholder="Ex. Refonte site Webflow" required />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="cp-client">Client</Label>
          <Select name="clientId" defaultValue={defaultValues?.clientId} required>
            <SelectTrigger id="cp-client" className="w-full">
              <SelectValue placeholder="Choisir">
                {(value: string | null) => {
                  const p = prospects.find((x) => x.id === value);
                  return p ? prospectLabel(p) : "Choisir";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {prospects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {prospectLabel(p)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cp-owner">Responsable du projet</Label>
          <Select name="projectOwnerUserId" defaultValue={defaultValues?.projectOwnerUserId} required>
            <SelectTrigger id="cp-owner" className="w-full">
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

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="cp-start">Date de début</Label>
          <Input id="cp-start" name="startDate" type="date" defaultValue={defaultValues?.startDate} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cp-due">Deadline</Label>
          <Input id="cp-due" name="dueDate" type="date" defaultValue={defaultValues?.dueDate} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="cp-priority">Priorité</Label>
          <Select name="priority" defaultValue={defaultValues?.priority ?? "normal"}>
            <SelectTrigger id="cp-priority" className="w-full">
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

        <div className="space-y-1.5">
          <Label htmlFor="cp-visibility">Confidentialité</Label>
          <Select name="visibility" defaultValue={defaultValues?.visibility ?? "standard"}>
            <SelectTrigger id="cp-visibility" className="w-full">
              <SelectValue placeholder="Standard">
                {(value: string | null) => (value === "confidential" ? "Confidentiel" : "Standard")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="standard">Standard</SelectItem>
              <SelectItem value="confidential">Confidentiel</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cp-objective">Objectif (facultatif)</Label>
        <Textarea id="cp-objective" name="objective" defaultValue={defaultValues?.objective} rows={2} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cp-outcome">Résultat attendu (facultatif)</Label>
        <Textarea id="cp-outcome" name="expectedOutcome" defaultValue={defaultValues?.expectedOutcome} rows={2} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cp-description">Description (facultatif)</Label>
        <Textarea id="cp-description" name="description" defaultValue={defaultValues?.description} rows={2} />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
