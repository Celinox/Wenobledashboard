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

export function ProspectForm({
  action,
  profiles,
  prospectId,
  defaultValues,
  submitLabel,
  onSuccess,
}: {
  action: (
    formData: FormData
  ) => Promise<{ error?: string; success?: boolean; prospectId?: string }>;
  profiles: ProfileRow[];
  prospectId?: string;
  defaultValues?: {
    firstName?: string;
    lastName?: string;
    company?: string | null;
    email?: string | null;
    phone?: string | null;
    jobTitle?: string | null;
    ownerId?: string;
    status?: string;
    source?: string | null;
    location?: string | null;
    note?: string | null;
  };
  submitLabel: string;
  onSuccess?: (createdProspectId?: string) => void;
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
      toast.success("Prospect enregistré");
      router.refresh();
      onSuccess?.(result?.prospectId);
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      {prospectId && <input type="hidden" name="id" value={prospectId} />}

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="prospect-first-name">Prénom</Label>
          <Input
            id="prospect-first-name"
            name="firstName"
            defaultValue={defaultValues?.firstName}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prospect-last-name">Nom</Label>
          <Input
            id="prospect-last-name"
            name="lastName"
            defaultValue={defaultValues?.lastName}
            required
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="prospect-company">Entreprise</Label>
        <Input
          id="prospect-company"
          name="company"
          defaultValue={defaultValues?.company ?? undefined}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="prospect-email">Email</Label>
          <Input
            id="prospect-email"
            name="email"
            type="email"
            defaultValue={defaultValues?.email ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prospect-phone">Téléphone</Label>
          <Input
            id="prospect-phone"
            name="phone"
            defaultValue={defaultValues?.phone ?? undefined}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="prospect-job-title">Poste</Label>
          <Input
            id="prospect-job-title"
            name="jobTitle"
            defaultValue={defaultValues?.jobTitle ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prospect-owner">
            Responsable <span className="text-destructive">*</span>
          </Label>
          <Select name="ownerId" defaultValue={defaultValues?.ownerId} required>
            <SelectTrigger id="prospect-owner" className="w-full">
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
          <Label htmlFor="prospect-status">Statut</Label>
          <Select name="status" defaultValue={defaultValues?.status ?? "active"}>
            <SelectTrigger id="prospect-status" className="w-full">
              <SelectValue>
                {(value: string | null) =>
                  ({ active: "Actif", inactive: "Inactif", lost: "Perdu" })[value ?? "active"]
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Actif</SelectItem>
              <SelectItem value="inactive">Inactif</SelectItem>
              <SelectItem value="lost">Perdu</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prospect-source">Source</Label>
          <Input
            id="prospect-source"
            name="source"
            placeholder="Ex. Salon, référencement..."
            defaultValue={defaultValues?.source ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="prospect-location">Localisation</Label>
          <Input
            id="prospect-location"
            name="location"
            defaultValue={defaultValues?.location ?? undefined}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="prospect-note">Note</Label>
        <Textarea
          id="prospect-note"
          name="note"
          defaultValue={defaultValues?.note ?? undefined}
          rows={3}
        />
      </div>

      <Button type="submit" disabled={isPending} className="w-full">
        {submitLabel}
      </Button>
    </form>
  );
}
