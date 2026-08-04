"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowRightLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { getPipelinesWithStages, type PipelineWithStages } from "@/lib/crm/queries";
import { getActiveWorkspaceId } from "@/lib/workspace/actions";
import { moveDealStage } from "@/lib/sales/actions";
import { isSignificantTransition } from "@/lib/sales/significant-transition";
import type { LossReason } from "@/lib/crm/types";
import { StageConfirmDialog, type PendingMove } from "./stage-confirm-dialog";
import {
  SourceRequiredDialog,
  type PendingSourceMove,
} from "./source-required-dialog";

export function PipelineTransferControl({
  dealId,
  dealName,
  dealSource,
  currentStageId,
  onMoved,
}: {
  dealId: string;
  dealName: string;
  dealSource?: string | null;
  currentStageId: string;
  onMoved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pipelines, setPipelines] = useState<PipelineWithStages[]>([]);
  const [pipelineId, setPipelineId] = useState<string | null>(null);
  const [stageId, setStageId] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [pendingSourceMove, setPendingSourceMove] = useState<PendingSourceMove | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    getActiveWorkspaceId().then((workspaceId) =>
      getPipelinesWithStages(supabase, workspaceId).then((data) => {
        setPipelines(data);
        const current = data.find((p) => p.pipeline_stages.some((s) => s.id === currentStageId));
        setPipelineId(current?.id ?? data[0]?.id ?? null);
      })
    );
  }, [open, currentStageId]);

  const currentStage = pipelines
    .flatMap((p) => p.pipeline_stages)
    .find((s) => s.id === currentStageId);

  const selectedPipeline = pipelines.find((p) => p.id === pipelineId);
  const stageOptions = [...(selectedPipeline?.pipeline_stages ?? [])].sort(
    (a, b) => a.position - b.position
  );

  async function submit() {
    if (!stageId) return;
    const toStage = stageOptions.find((s) => s.id === stageId);
    if (!toStage) return;

    if (toStage.is_locked && toStage.name === "R1" && !dealSource?.trim()) {
      setPendingSourceMove({ dealId, dealName, toStageId: toStage.id });
      return;
    }

    if (isSignificantTransition(currentStage?.name ?? "", toStage.name, toStage.is_locked)) {
      setPendingMove({
        dealId,
        dealName,
        fromStageName: currentStage?.name ?? "",
        toStageId: toStage.id,
        toStageName: toStage.name,
      });
      return;
    }

    await commit(stageId, true);
  }

  async function commit(
    toStageId: string,
    includeInStats: boolean,
    extra?: { lossReason: LossReason; lossComment: string },
    source?: string,
    sourceId?: string
  ) {
    setSubmitting(true);
    const result = await moveDealStage({
      dealId,
      toStageId,
      includeInStats,
      lossReason: extra?.lossReason,
      lossComment: extra?.lossComment,
      source,
      sourceId,
    });
    setSubmitting(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Affaire transférée");
    setOpen(false);
    onMoved();
  }

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          render={
            <Button variant="outline" size="sm">
              <ArrowRightLeft className="size-4" />
              Transférer vers une autre pipeline
            </Button>
          }
        />
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transférer « {dealName} »</DialogTitle>
            <DialogDescription>
              Déplace cette affaire vers une autre pipeline (CRM ou Pipeline Vente) sans la
              dupliquer : historique, tâches et échanges restent liés à la même affaire.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Select
              value={pipelineId ?? undefined}
              onValueChange={(v) => {
                setPipelineId(v ?? null);
                setStageId(null);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choisir une pipeline">
                  {(value: string | null) =>
                    pipelines.find((p) => p.id === value)?.name ?? "Choisir une pipeline"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {pipelines.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                    {p.is_locked ? " (verrouillée)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={stageId ?? undefined} onValueChange={(v) => setStageId(v ?? null)}>
              <SelectTrigger>
                <SelectValue placeholder="Choisir une étape">
                  {(value: string | null) =>
                    stageOptions.find((s) => s.id === value)?.name ?? "Choisir une étape"
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {stageOptions.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                    {s.id === currentStageId ? " (étape actuelle)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button
              onClick={submit}
              disabled={!stageId || stageId === currentStageId || submitting}
            >
              Transférer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <StageConfirmDialog
        pendingMove={pendingMove}
        onCancel={() => setPendingMove(null)}
        onResolve={(includeInStats, extra) => {
          if (!pendingMove) return;
          commit(pendingMove.toStageId, includeInStats, extra);
          setPendingMove(null);
        }}
      />

      <SourceRequiredDialog
        pendingMove={pendingSourceMove}
        onCancel={() => setPendingSourceMove(null)}
        onConfirm={(source, sourceId) => {
          if (!pendingSourceMove) return;
          commit(pendingSourceMove.toStageId, true, undefined, source, sourceId);
          setPendingSourceMove(null);
        }}
      />
    </>
  );
}
