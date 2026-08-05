"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { getPipelinesWithStages, getProfiles, type PipelineWithStages, type ProfileRow } from "@/lib/crm/queries";
import { getActiveWorkspaceId } from "@/lib/workspace/actions";
import { reopenCrmDeal } from "@/lib/crm/deal-lifecycle";

// Réouverture depuis l'Historique CRM (§10) : demande le pipeline, l'étape
// de retour et, si besoin, le responsable — jamais de suppression du motif
// de perte archivé.
export function ReopenCrmDealDialog({
  dealId,
  open,
  onOpenChange,
  onDone,
}: {
  dealId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [pipelines, setPipelines] = useState<PipelineWithStages[]>([]);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [pipelineId, setPipelineId] = useState<string | null>(null);
  const [stageId, setStageId] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    getActiveWorkspaceId().then((workspaceId) => {
      Promise.all([getPipelinesWithStages(supabase, workspaceId), getProfiles(supabase, workspaceId)]).then(
        ([pipelineData, profileData]) => {
          const unlocked = pipelineData.filter((p) => !p.is_locked);
          setPipelines(unlocked);
          setPipelineId(unlocked[0]?.id ?? null);
          setProfiles(profileData);
        }
      );
    });
  }, [open]);

  const selectedPipeline = pipelines.find((p) => p.id === pipelineId);
  const stageOptions = [...(selectedPipeline?.pipeline_stages ?? [])].sort((a, b) => a.position - b.position);

  async function submit() {
    if (!pipelineId || !stageId) {
      toast.error("Choisis un pipeline et une étape.");
      return;
    }
    setSubmitting(true);
    const result = await reopenCrmDeal({
      dealId,
      pipelineId,
      stageId,
      ownerId: ownerId ?? undefined,
    });
    setSubmitting(false);
    if (result?.error) {
      toast.error(result.error);
      return;
    }
    toast.success("Affaire rouverte dans le CRM.");
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rouvrir dans le CRM</DialogTitle>
          <DialogDescription>
            L&apos;ancien motif de perte reste conservé dans l&apos;historique. L&apos;affaire redevient
            active dans le pipeline choisi.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Pipeline</Label>
            <Select
              value={pipelineId ?? undefined}
              onValueChange={(v) => {
                setPipelineId(v ?? null);
                setStageId(null);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choisir un pipeline">
                  {(value: string | null) => pipelines.find((p) => p.id === value)?.name ?? "Choisir un pipeline"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {pipelines.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Étape de retour</Label>
            <Select value={stageId ?? undefined} onValueChange={(v) => setStageId(v ?? null)}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir une étape">
                  {(value: string | null) => stageOptions.find((s) => s.id === value)?.name ?? "Choisir une étape"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stageOptions.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Responsable (optionnel)</Label>
            <Select value={ownerId ?? undefined} onValueChange={(v) => setOwnerId(v ?? null)}>
              <SelectTrigger>
                <SelectValue placeholder="Conserver le responsable actuel">
                  {(value: string | null) =>
                    profiles.find((p) => p.id === value)?.full_name ?? "Conserver le responsable actuel"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {profiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.full_name || p.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Annuler
          </Button>
          <Button onClick={submit} disabled={submitting || !pipelineId || !stageId}>
            Rouvrir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
