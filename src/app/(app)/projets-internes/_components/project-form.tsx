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
import { PRIORITY_LABELS } from "@/lib/internal-projects/types";

export function ProjectForm({
  action,
  profiles,
  projectId,
  defaultValues,
  submitLabel,
  onSuccess,
}: {
  action: (formData: FormData) => Promise<{ error?: string }>;
  profiles: ProfileRow[];
  projectId?: string;
  defaultValues?: {
    name?: string;
    description?: string;
    objective?: string;
    expectedOutcome?: string;
    priority?: string;
    driUserId?: string;
    backupDriUserId?: string;
    startDate?: string;
    dueDate?: string;
    confidentialityLevel?: string;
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
      toast.success("Projet enregistré.");
      router.refresh();
      onSuccess?.();
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      {projectId && <input type="hidden" name="id" value={projectId} />}

      <div className="space-y-1.5">
        <Label htmlFor="project-name">Nom du projet</Label>
        <Input
          id="project-name"
          name="name"
          defaultValue={defaultValues?.name}
          placeholder="Ex. Refonte du site Wenoble"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="project-objective">Objectif</Label>
        <Textarea
          id="project-objective"
          name="objective"
          defaultValue={defaultValues?.objective}
          placeholder="Ce que l'on veut accomplir, formulé précisément."
          rows={2}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="project-outcome">Résultat attendu</Label>
        <Textarea
          id="project-outcome"
          name="expectedOutcome"
          defaultValue={defaultValues?.expectedOutcome}
          placeholder="Comment on saura que le projet est réussi."
          rows={2}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="project-dri">DRI</Label>
          <Select name="driUserId" defaultValue={defaultValues?.driUserId} required>
            <SelectTrigger id="project-dri" className="w-full">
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

        <div className="space-y-1.5">
          <Label htmlFor="project-backup-dri">DRI suppléant (facultatif)</Label>
          <Select name="backupDriUserId" defaultValue={defaultValues?.backupDriUserId}>
            <SelectTrigger id="project-backup-dri" className="w-full">
              <SelectValue placeholder="Aucun">
                {(value: string | null) => {
                  if (!value) return "Aucun";
                  const profile = profiles.find((p) => p.id === value);
                  return profile ? profile.full_name || profile.email : "Aucun";
                }}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Aucun</SelectItem>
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
          <Label htmlFor="project-start">Date de début</Label>
          <Input id="project-start" name="startDate" type="date" defaultValue={defaultValues?.startDate} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="project-due">Échéance cible</Label>
          <Input id="project-due" name="dueDate" type="date" defaultValue={defaultValues?.dueDate} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="project-priority">Priorité</Label>
          <Select name="priority" defaultValue={defaultValues?.priority ?? "normal"}>
            <SelectTrigger id="project-priority" className="w-full">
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
          <Label htmlFor="project-confidentiality">Confidentialité</Label>
          <Select name="confidentialityLevel" defaultValue={defaultValues?.confidentialityLevel ?? "standard"}>
            <SelectTrigger id="project-confidentiality" className="w-full">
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
        <Label htmlFor="project-description">Description (facultatif)</Label>
        <Textarea id="project-description" name="description" defaultValue={defaultValues?.description} rows={2} />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
