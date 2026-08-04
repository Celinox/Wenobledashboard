"use client";

import { useState, useTransition } from "react";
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
import { SourceSelect } from "@/components/crm/source-select";
import { ProspectPicker } from "./prospect-picker";

type ProspectOption = {
  id: string;
  first_name: string;
  last_name: string;
  company: string | null;
};

type StageOption = { id: string; name: string; is_locked?: boolean };

const statusLabels: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

const priorityLabels: Record<string, string> = {
  low: "Basse",
  normal: "Normale",
  high: "Haute",
  urgent: "Urgente",
};

export function DealForm({
  action,
  prospects,
  onProspectCreated,
  profiles,
  currentProfileId,
  stages,
  dealId,
  defaultValues,
  submitLabel,
  onSuccess,
}: {
  action: (formData: FormData) => Promise<{ error?: string }>;
  prospects: ProspectOption[];
  onProspectCreated: (prospect: ProspectOption) => void;
  profiles: ProfileRow[];
  currentProfileId: string | null;
  stages: StageOption[];
  dealId?: string;
  defaultValues?: {
    name?: string;
    prospectId?: string;
    ownerId?: string;
    stageId?: string;
    amount?: number | null;
    currency?: string;
    probability?: number | null;
    priority?: string;
    source?: string | null;
    estimatedCloseDate?: string | null;
    status?: string;
    note?: string | null;
  };
  submitLabel: string;
  onSuccess?: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [prospectId, setProspectId] = useState(defaultValues?.prospectId ?? "");
  const currentStage = stages.find((s) => s.id === defaultValues?.stageId);

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await action(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Affaire enregistrée");
      router.refresh();
      onSuccess?.();
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      {dealId && <input type="hidden" name="id" value={dealId} />}

      <div className="space-y-1.5">
        <Label htmlFor="deal-name">Nom</Label>
        <Input
          id="deal-name"
          name="name"
          defaultValue={defaultValues?.name}
          placeholder="Ex. Refonte site web"
          required
        />
      </div>

      <div className="space-y-1.5">
        <Label>Prospect</Label>
        <input type="hidden" name="prospectId" value={prospectId} />
        <ProspectPicker
          prospects={prospects}
          value={prospectId}
          onChange={setProspectId}
          onProspectCreated={onProspectCreated}
          currentProfileId={currentProfileId}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="deal-owner">Responsable</Label>
          <Select name="ownerId" defaultValue={defaultValues?.ownerId}>
            <SelectTrigger id="deal-owner" className="w-full">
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
          <Label htmlFor="deal-stage">Étape</Label>
          {currentStage?.is_locked ? (
            <>
              <input type="hidden" name="stageId" value={defaultValues?.stageId} />
              <p
                id="deal-stage"
                className="flex h-9 items-center rounded-md border border-border bg-surface-subtle px-3 text-sm text-muted-foreground"
                title="Cette étape appartient à une pipeline verrouillée : déplace l'affaire depuis le Kanban ou via « Transférer vers une autre pipeline »."
              >
                {currentStage.name} (verrouillée)
              </p>
            </>
          ) : (
            <Select name="stageId" defaultValue={defaultValues?.stageId}>
              <SelectTrigger id="deal-stage" className="w-full">
                <SelectValue placeholder="Choisir">
                  {(value: string | null) =>
                    stages.find((s) => s.id === value)?.name ?? "Choisir"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stages.map((stage) => (
                  <SelectItem key={stage.id} value={stage.id} disabled={stage.is_locked}>
                    {stage.name}
                    {stage.is_locked ? " (verrouillée)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="deal-amount">Montant potentiel</Label>
          <Input
            id="deal-amount"
            name="amount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={defaultValues?.amount ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deal-currency">Devise</Label>
          <Select name="currency" defaultValue={defaultValues?.currency ?? "EUR"}>
            <SelectTrigger id="deal-currency" className="w-full">
              <SelectValue>{(value: string | null) => value ?? "EUR"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="EUR">EUR</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
              <SelectItem value="GBP">GBP</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deal-probability">Probabilité (%)</Label>
          <Input
            id="deal-probability"
            name="probability"
            type="number"
            min={0}
            max={100}
            defaultValue={defaultValues?.probability ?? undefined}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="deal-close-date">Clôture estimée</Label>
          <Input
            id="deal-close-date"
            name="estimatedCloseDate"
            type="date"
            defaultValue={defaultValues?.estimatedCloseDate ?? undefined}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="deal-priority">Priorité</Label>
          <Select name="priority" defaultValue={defaultValues?.priority ?? "normal"}>
            <SelectTrigger id="deal-priority" className="w-full">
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

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="deal-status">Statut</Label>
          {currentStage?.is_locked ? (
            <>
              <input type="hidden" name="status" value={defaultValues?.status ?? "open"} />
              <p
                id="deal-status"
                className="flex h-9 items-center rounded-md border border-border bg-surface-subtle px-3 text-sm text-muted-foreground"
                title="Le statut de cette affaire est piloté par son étape dans le Pipeline Vente (déplace-la vers Gagné ou Perdu depuis le Kanban pour le changer)."
              >
                {statusLabels[defaultValues?.status ?? "open"]} (piloté par l&apos;étape)
              </p>
            </>
          ) : (
            <Select name="status" defaultValue={defaultValues?.status ?? "open"}>
              <SelectTrigger id="deal-status" className="w-full">
                <SelectValue>
                  {(value: string | null) => statusLabels[value ?? "open"] ?? "Choisir"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="open">En cours</SelectItem>
                <SelectItem value="won">Gagnée</SelectItem>
                <SelectItem value="lost">Perdue</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="space-y-1.5">
          <Label>Source</Label>
          <SourceSelect name="source" defaultValue={defaultValues?.source} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="deal-note">Description</Label>
        <Textarea
          id="deal-note"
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
