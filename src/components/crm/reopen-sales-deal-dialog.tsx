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
import { getProfiles, type ProfileRow } from "@/lib/crm/queries";
import { getSalesPipeline, type SalesStage } from "@/lib/sales/queries";
import { getActiveWorkspaceId } from "@/lib/workspace/actions";
import { reopenSalesDeal } from "@/lib/sales/actions";

// Réouverture depuis l'Historique Vente (§12) : demande l'étape de retour
// dans le Pipeline Vente et, si besoin, le responsable — jamais de
// suppression de la clôture précédente.
export function ReopenSalesDealDialog({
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
  const [pipelineId, setPipelineId] = useState<string | null>(null);
  const [stages, setStages] = useState<SalesStage[]>([]);
  const [stageId, setStageId] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [ownerId, setOwnerId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    getActiveWorkspaceId().then((workspaceId) => {
      Promise.all([getSalesPipeline(supabase, workspaceId), getProfiles(supabase, workspaceId)]).then(
        ([pipeline, profileData]) => {
          setPipelineId(pipeline?.id ?? null);
          const openStages = (pipeline?.stages ?? []).filter((s) => s.key !== "won" && s.key !== "lost");
          setStages(openStages.length > 0 ? openStages : pipeline?.stages ?? []);
          setStageId(null);
          setProfiles(profileData);
        }
      );
    });
  }, [open]);

  async function submit() {
    if (!pipelineId || !stageId) {
      toast.error("Choisis une étape de retour.");
      return;
    }
    setSubmitting(true);
    const result = await reopenSalesDeal({ dealId, pipelineId, stageId, ownerId: ownerId ?? undefined });
    setSubmitting(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Affaire rouverte dans Vente.");
    onOpenChange(false);
    onDone();
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rouvrir dans Vente</DialogTitle>
          <DialogDescription>
            La clôture précédente reste visible dans la timeline de l&apos;affaire.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Étape de retour</Label>
            <Select value={stageId ?? undefined} onValueChange={(v) => setStageId(v ?? null)}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir une étape">
                  {(value: string | null) => stages.find((s) => s.id === value)?.name ?? "Choisir une étape"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stages.map((s) => (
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
          <Button onClick={submit} disabled={submitting || !stageId}>
            Rouvrir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
