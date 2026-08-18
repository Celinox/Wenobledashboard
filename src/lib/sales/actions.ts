"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { logActivity } from "@/lib/crm/activity";
import { isMissingTableError } from "@/lib/supabase/errors";
import { logAudit } from "@/lib/audit/service";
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
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .select(
      "id, name, stage_id, status, probability, source, pipeline_stages!deals_stage_id_fkey(pipeline_id, name, default_probability)"
    )
    .eq("id", dealId)
    .eq("workspace_id", workspace.id)
    .single();
  if (dealError || !deal) return { error: "Affaire introuvable." };

  const toStage = await fetchStage(supabase, toStageId, workspace.id);
  if (!toStage) return { error: "Étape cible introuvable." };
  // Idempotent : un drag-and-drop répété ou un double-submit vers l'étape déjà
  // active ne doit pas dupliquer la transition/activité dans l'historique.
  if (deal.stage_id === toStageId) return { success: true };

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
  // Les colonnes sales_* (0036) sont la seule source de vérité de l'Historique
  // Vente — jamais crm_status, jamais déduites du statut CRM (§9/24 du
  // parcours de clôture). Elles sont écrites en miroir des colonnes legacy
  // status/won_at/lost_at/loss_reason ci-dessous, jamais l'inverse.
  if (isWon) {
    const now = new Date().toISOString();
    updates.status = "won";
    updates.won_at = now;
    updates.lost_at = null;
    updates.loss_reason = null;
    updates.loss_comment = null;
    updates.sales_status = "won";
    updates.sales_closed_at = now;
    updates.sales_closed_by_user_id = user.id;
    updates.sales_closure_comment = null;
    updates.sales_last_stage_id = deal.stage_id;
    updates.sales_pipeline_id = toStage.pipeline_id;
    updates.sales_stage_id = toStageId;
    updates.current_phase = "sales";
  } else if (isLost) {
    const now = new Date().toISOString();
    updates.status = "lost";
    updates.lost_at = now;
    updates.won_at = null;
    updates.loss_reason = lossReason ?? "other";
    updates.loss_comment = lossComment?.trim() || null;
    updates.sales_status = "lost";
    updates.sales_closed_at = now;
    updates.sales_closed_by_user_id = user.id;
    updates.sales_closure_comment = lossComment?.trim() || null;
    updates.sales_last_stage_id = deal.stage_id;
    updates.sales_pipeline_id = toStage.pipeline_id;
    updates.sales_stage_id = toStageId;
    updates.current_phase = "sales";
  } else if (toStage.is_locked && deal.status !== "open") {
    updates.status = "open";
    updates.won_at = null;
    updates.lost_at = null;
    updates.loss_reason = null;
    updates.loss_comment = null;
    updates.sales_status = "open";
    updates.sales_closed_at = null;
    updates.sales_closed_by_user_id = null;
    updates.sales_closure_comment = null;
    updates.sales_pipeline_id = toStage.pipeline_id;
    updates.sales_stage_id = toStageId;
  } else if (toStage.is_locked) {
    // Simple changement d'étape dans le Pipeline Vente (ex. R1 -> R2) : garde
    // sales_stage_id synchronisé pour que l'ancienne étape affichée dans
    // l'Historique reflète toujours la dernière position réelle.
    updates.sales_pipeline_id = toStage.pipeline_id;
    updates.sales_stage_id = toStageId;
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

  // Mutation métier déjà confirmée réussie ci-dessus (updateError vérifié) —
  // jamais l'inverse (§40 du brief Audit Log).
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: isWon ? "crm.deal.won" : isLost ? "crm.deal.lost" : "crm.deal.stage_changed",
    module: "crm",
    entityType: "deal",
    entityId: dealId,
    entityLabel: (deal as { name?: string }).name ?? dealId,
    changes: [{ field: "stage", oldValue: fromStageName, newValue: toStage.name }],
    source: "web",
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

export type ReopenSalesDealParams = {
  dealId: string;
  pipelineId: string;
  stageId: string;
  ownerId?: string;
};

// Réouverture depuis l'Historique Vente (§12) : ne supprime jamais la
// clôture précédente (le deal_stage_transitions de la clôture reste dans la
// timeline) — remet juste sales_status="open" et repositionne l'affaire.
export async function reopenSalesDeal(params: ReopenSalesDealParams): Promise<MoveDealResult> {
  const { dealId, pipelineId, stageId, ownerId } = params;
  if (!dealId || !pipelineId || !stageId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id, pipeline_id")
    .eq("id", stageId)
    .eq("pipeline_id", pipelineId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!stage) return { error: "Étape introuvable dans ce pipeline." };

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .select("id, stage_id")
    .eq("id", dealId)
    .eq("workspace_id", workspace.id)
    .single();
  if (dealError || !deal) return { error: "Affaire introuvable." };

  const position = await nextDealPosition(supabase, stageId);

  const updates: Record<string, unknown> = {
    stage_id: stageId,
    position,
    status: "open",
    won_at: null,
    lost_at: null,
    sales_status: "open",
    sales_pipeline_id: pipelineId,
    sales_stage_id: stageId,
    current_phase: "sales",
    // sales_closed_at/sales_closure_comment/loss_reason volontairement
    // conservés : la clôture précédente reste visible dans la timeline.
  };
  if (ownerId) updates.owner_id = ownerId;

  const { error } = await supabase
    .from("deals")
    .update(updates)
    .eq("id", dealId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await supabase.from("deal_stage_transitions").insert({
    deal_id: dealId,
    from_stage_id: deal.stage_id,
    to_stage_id: stageId,
    from_pipeline_id: null,
    to_pipeline_id: pipelineId,
    actor_id: user.id,
    included_in_stats: false,
    exclusion_reason: "Réouverture depuis l'historique Vente",
    workspace_id: workspace.id,
  });

  await logActivity(supabase, {
    entityType: "deal",
    entityId: dealId,
    actorId: user.id,
    type: "sales_deal_reopened",
    payload: {},
  });

  revalidatePath("/ventes");
  revalidatePath("/ventes/historique");
  return { success: true };
}

export async function updateDealProbability(
  dealId: string,
  probability: number
): Promise<MoveDealResult> {
  if (!dealId || probability < 0 || probability > 100) return { error: "Probabilité invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("deals")
    .update({ probability })
    .eq("id", dealId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/ventes");
  return { success: true };
}
