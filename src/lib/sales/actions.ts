"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { logActivity } from "@/lib/crm/activity";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { LossReason } from "@/lib/crm/types";

type StageRow = {
  id: string;
  pipeline_id: string;
  name: string;
  default_probability: number | null;
  is_locked: boolean;
};

async function fetchStage(
  supabase: SupabaseClient,
  stageId: string,
  workspaceId: string
): Promise<StageRow | null> {
  const { data, error } = await supabase
    .from("pipeline_stages")
    .select("id, pipeline_id, name, default_probability, is_locked")
    .eq("id", stageId)
    .eq("workspace_id", workspaceId)
    .single();
  if (error || !data) return null;
  return data as StageRow;
}

async function nextDealPosition(supabase: SupabaseClient, stageId: string) {
  const { data } = await supabase
    .from("deals")
    .select("position")
    .eq("stage_id", stageId)
    .order("position", { ascending: false })
    .limit(1);
  return (data?.[0]?.position ?? -1) + 1;
}

export type MoveDealResult = { success: true } | { error: string };

/**
 * Déplace une affaire vers une autre étape (même pipeline ou pipeline différent,
 * ex. CRM -> Pipeline Vente). Enregistre systématiquement une transition avec son
 * statut d'inclusion dans les statistiques (décidé par l'utilisateur via la
 * confirmation, pas déduit automatiquement ici).
 */
export async function moveDealStage(params: {
  dealId: string;
  toStageId: string;
  includeInStats: boolean;
  exclusionReason?: string;
  lossReason?: LossReason;
  lossComment?: string;
  source?: string;
  sourceId?: string;
}): Promise<MoveDealResult> {
  const {
    dealId,
    toStageId,
    includeInStats,
    exclusionReason,
    lossReason,
    lossComment,
    source,
    sourceId,
  } = params;
  if (!dealId || !toStageId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .select(
      "id, stage_id, status, probability, source, pipeline_stages(pipeline_id, name, default_probability)"
    )
    .eq("id", dealId)
    .eq("workspace_id", workspace.id)
    .single();
  if (dealError || !deal) return { error: "Affaire introuvable." };

  const toStage = await fetchStage(supabase, toStageId, workspace.id);
  if (!toStage) return { error: "Étape cible introuvable." };

  // La source du R1 est obligatoire pour pouvoir analyser l'origine des rendez-vous
  // commerciaux — on ne redemande rien si elle est déjà renseignée sur l'affaire.
  const isEnteringR1 = toStage.is_locked && toStage.name === "R1";
  const resolvedSource = deal.source?.trim() || source?.trim() || null;
  if (isEnteringR1 && !resolvedSource) {
    return { error: "La source du R1 est obligatoire avant ce déplacement." };
  }

  const currentStageRow = Array.isArray(deal.pipeline_stages)
    ? deal.pipeline_stages[0]
    : deal.pipeline_stages;
  const fromPipelineId = (currentStageRow as { pipeline_id?: string } | null)?.pipeline_id ?? null;
  const fromStageName = (currentStageRow as { name?: string } | null)?.name ?? null;
  const fromDefaultProbability =
    (currentStageRow as { default_probability?: number | null } | null)?.default_probability ??
    null;

  const wasAtDefaultProbability =
    deal.probability === null || deal.probability === fromDefaultProbability;

  const position = await nextDealPosition(supabase, toStageId);

  // Le statut/probabilité ne sont pilotés automatiquement que pour un déplacement
  // vers une étape du Pipeline Vente verrouillé — pas pour un simple changement
  // d'étape dans une pipeline CRM classique (qui peut coïncidemment s'appeler « Gagné »).
  const isWon = toStage.is_locked && toStage.name === "Gagné";
  const isLost = toStage.is_locked && toStage.name === "Perdu";

  const updates: Record<string, unknown> = {
    stage_id: toStageId,
    position,
  };
  const sourceChanged = isEnteringR1 && !deal.source?.trim() && resolvedSource;
  if (sourceChanged) {
    updates.source = resolvedSource;
  }
  if (toStage.is_locked && wasAtDefaultProbability && toStage.default_probability !== null) {
    updates.probability = toStage.default_probability;
  }
  if (isWon) {
    updates.status = "won";
    updates.won_at = new Date().toISOString();
    updates.lost_at = null;
    updates.loss_reason = null;
    updates.loss_comment = null;
  } else if (isLost) {
    updates.status = "lost";
    updates.lost_at = new Date().toISOString();
    updates.won_at = null;
    updates.loss_reason = lossReason ?? "other";
    updates.loss_comment = lossComment?.trim() || null;
  } else if (toStage.is_locked && deal.status !== "open") {
    updates.status = "open";
    updates.won_at = null;
    updates.lost_at = null;
    updates.loss_reason = null;
    updates.loss_comment = null;
  }

  const { error: updateError } = await supabase
    .from("deals")
    .update(updates)
    .eq("id", dealId)
    .eq("workspace_id", workspace.id);
  if (updateError) return { error: updateError.message };

  if (sourceChanged && sourceId) {
    // Écriture best-effort de l'identifiant stable de source (migration 0007) :
    // isolée pour ne jamais faire échouer le déplacement si elle n'est pas encore appliquée.
    await supabase
      .from("deals")
      .update({ source_id: sourceId })
      .eq("id", dealId)
      .eq("workspace_id", workspace.id);
  }

  const { error: transitionError } = await supabase.from("deal_stage_transitions").insert({
    deal_id: dealId,
    from_stage_id: deal.stage_id,
    to_stage_id: toStageId,
    from_pipeline_id: fromPipelineId,
    to_pipeline_id: toStage.pipeline_id,
    actor_id: user.id,
    included_in_stats: includeInStats,
    exclusion_reason: includeInStats ? null : exclusionReason ?? "Déplacement manuel exclu des statistiques",
    workspace_id: workspace.id,
  });
  if (transitionError && !isMissingTableError(transitionError.code)) {
    return { error: transitionError.message };
  }

  await logActivity(supabase, {
    entityType: "deal",
    entityId: dealId,
    actorId: user.id,
    type: isWon ? "deal_won" : isLost ? "deal_lost" : "stage_changed",
    payload: { from: fromStageName, to: toStage.name },
  });

  if (sourceChanged) {
    await logActivity(supabase, {
      entityType: "deal",
      entityId: dealId,
      actorId: user.id,
      type: "source_changed",
      payload: { from: deal.source, to: resolvedSource },
    });
  }

  revalidatePath("/ventes");
  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function updateDealProbability(
  dealId: string,
  probability: number
): Promise<MoveDealResult> {
  if (!dealId || probability < 0 || probability > 100) return { error: "Probabilité invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("deals")
    .update({ probability })
    .eq("id", dealId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/ventes");
  return { success: true };
}
