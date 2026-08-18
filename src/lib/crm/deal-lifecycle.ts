"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { logActivity } from "@/lib/crm/activity";
import { logAudit } from "@/lib/audit/service";
import type { LossReason } from "@/lib/crm/types";

function revalidateDealViews() {
  revalidatePath("/crm/affaires");
  revalidatePath("/crm/historique");
  revalidatePath("/ventes");
}

export type TransferResult =
  | { success: true; salesPipelineId: string; salesStageId: string }
  | { alreadyTransferred: true; salesPipelineId: string | null; salesStageId: string | null }
  | { error: string };

// Transfert atomique CRM gagné -> Vente R1 (§3/§6 du prompt). Toute la
// logique s'exécute dans une seule transaction Postgres via la fonction RPC
// `transfer_deal_to_sales` (migration 0036) : soit tout réussit (clôture
// CRM + activation phase Vente + affectation pipeline/étape + événement
// d'historique), soit rien n'est modifié — jamais de succès partiel visible
// côté client. Idempotent : un second appel sur une affaire déjà transférée
// ne duplique rien, renvoie juste l'emplacement Vente déjà connu.
export async function transferDealToSales(dealId: string): Promise<TransferResult> {
  if (!dealId) return { error: "Affaire invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { data, error } = await supabase.rpc("transfer_deal_to_sales", {
    p_deal_id: dealId,
    p_workspace_id: workspace.id,
    p_actor_id: user.id,
  });

  if (error) {
    if (error.code === "42883" || error.code === "PGRST202") {
      return {
        error:
          "Le transfert automatique nécessite la migration de base de données 0036, pas encore appliquée.",
      };
    }
    return { error: error.message };
  }

  const result = data as
    | { success: true; salesPipelineId: string; salesStageId: string }
    | { already_transferred: true; salesPipelineId: string | null; salesStageId: string | null }
    | { error: string };

  if ("error" in result) {
    if (result.error === "not_found") return { error: "Affaire introuvable." };
    if (result.error === "no_entry_stage") {
      return {
        error:
          "Impossible de transférer l'affaire dans Vente : aucune étape d'entrée n'est configurée.",
      };
    }
    return { error: result.error };
  }

  if ("already_transferred" in result) {
    return {
      alreadyTransferred: true,
      salesPipelineId: result.salesPipelineId,
      salesStageId: result.salesStageId,
    };
  }

  // Mutation métier déjà confirmée réussie ci-dessus (RPC transactionnel,
  // error vérifié) — jamais l'inverse (§40). Chemin distinct de
  // moveDealStage/moveDealPosition : déposer une carte sur une étape
  // "sales_entry" du Kanban CRM passe par ici, pas par ces deux-là.
  const { data: dealRow } = await supabase.from("deals").select("name").eq("id", dealId).eq("workspace_id", workspace.id).maybeSingle();
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "crm.deal.transferred_to_sales",
    module: "crm",
    entityType: "deal",
    entityId: dealId,
    entityLabel: dealRow?.name ?? dealId,
    metadata: { salesPipelineId: result.salesPipelineId, salesStageId: result.salesStageId },
    source: "web",
  });

  revalidateDealViews();
  return { success: true, salesPipelineId: result.salesPipelineId, salesStageId: result.salesStageId };
}

export type MarkCrmLostParams = {
  dealId: string;
  reason: LossReason;
  comment: string;
  competitor?: string;
  canReopen: boolean;
  reopenAt?: string;
};

// Perte CRM (§8/§9) : l'affaire quitte le pipeline actif (current_phase reste
// "crm" mais crm_status="lost" — le board actif l'exclut désormais) sans
// jamais rien supprimer : réunions, e-mails, tâches, documents restent liés
// à la même affaire.
export async function markCrmDealLost(params: MarkCrmLostParams) {
  const { dealId, reason, comment, competitor, canReopen, reopenAt } = params;
  if (!dealId || !reason) return { error: "Requête invalide." };
  if (reason === "other" && !comment.trim()) {
    return { error: "Un commentaire est obligatoire lorsque le motif est « Autre »." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .select("id, name, stage_id, status, crm_status")
    .eq("id", dealId)
    .eq("workspace_id", workspace.id)
    .single();
  if (dealError || !deal) return { error: "Affaire introuvable." };
  // Idempotent : un double-clic ou un double-submit sur "Marquer perdu" ne
  // doit pas insérer deux fois la même activité/transition dans l'historique.
  if (deal.crm_status === "lost") return { success: true };

  const now = new Date().toISOString();
  const { error } = await supabase
    .from("deals")
    .update({
      crm_status: "lost",
      crm_closed_at: now,
      crm_closed_by_user_id: user.id,
      crm_loss_reason: reason,
      crm_loss_comment: comment.trim() || null,
      crm_competitor: competitor?.trim() || null,
      crm_reopen_at: canReopen ? reopenAt || null : null,
      crm_last_stage_id: deal.stage_id,
      // Champs legacy conservés en miroir pour ne pas casser les badges/stats
      // existants qui lisent encore deals.status/loss_reason directement.
      status: "lost",
      lost_at: now,
      loss_reason: reason,
      loss_comment: comment.trim() || null,
    })
    .eq("id", dealId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    entityType: "deal",
    entityId: dealId,
    actorId: user.id,
    type: "crm_deal_lost",
    payload: { reason, competitor: competitor?.trim() || null },
  });

  // Mutation métier déjà confirmée réussie ci-dessus (error vérifié) — jamais
  // l'inverse (§40). Chemin distinct de moveDealPosition : déposer une carte
  // sur une étape de type "lost" du Kanban CRM passe par ici.
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "crm.deal.lost",
    module: "crm",
    entityType: "deal",
    entityId: dealId,
    entityLabel: deal.name ?? dealId,
    changes: [{ field: "crm_status", oldValue: deal.crm_status, newValue: "lost" }],
    metadata: { reason, competitor: competitor?.trim() || null },
    source: "web",
  });

  revalidateDealViews();
  return { success: true };
}

export type ReopenCrmDealParams = {
  dealId: string;
  pipelineId: string;
  stageId: string;
  ownerId?: string;
};

// Réouverture (§10) : ne supprime jamais l'ancien motif de perte (conservé
// dans crm_loss_reason/crm_loss_comment pour l'historique), remet juste
// l'affaire dans le pipeline actif choisi.
export async function reopenCrmDeal(params: ReopenCrmDealParams) {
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
    .select("id, name, stage_id")
    .eq("id", dealId)
    .eq("workspace_id", workspace.id)
    .single();
  if (dealError || !deal) return { error: "Affaire introuvable." };

  const { data: posRows } = await supabase
    .from("deals")
    .select("position")
    .eq("stage_id", stageId)
    .order("position", { ascending: false })
    .limit(1);
  const position = (posRows?.[0]?.position ?? -1) + 1;

  const updates: Record<string, unknown> = {
    stage_id: stageId,
    position,
    current_phase: "crm",
    crm_pipeline_id: pipelineId,
    crm_stage_id: stageId,
    crm_status: "open",
    status: "open",
    won_at: null,
    lost_at: null,
    // Le motif de perte précédent (crm_loss_reason/crm_loss_comment) n'est
    // volontairement PAS effacé ici : il reste visible dans l'historique CRM.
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
    exclusion_reason: "Réouverture depuis l'historique CRM",
    workspace_id: workspace.id,
  });

  await logActivity(supabase, {
    entityType: "deal",
    entityId: dealId,
    actorId: user.id,
    type: "crm_deal_reopened",
    payload: {},
  });

  // Mutation métier déjà confirmée réussie ci-dessus (error vérifié) — jamais l'inverse (§40).
  await logAudit(supabase, {
    workspaceId: workspace.id,
    actor: { type: "user", userId: user.id },
    action: "crm.deal.reopened",
    module: "crm",
    entityType: "deal",
    entityId: dealId,
    entityLabel: deal.name ?? dealId,
    changes: [{ field: "crm_status", oldValue: "lost", newValue: "open" }],
    source: "web",
  });

  revalidateDealViews();
  return { success: true };
}

export type CrmHistoryDeal = {
  id: string;
  name: string;
  amount: number | null;
  currency: string;
  source: string | null;
  crm_status: "open" | "won" | "lost";
  crm_closed_at: string | null;
  crm_loss_reason: LossReason | null;
  crm_loss_comment: string | null;
  crm_competitor: string | null;
  crm_last_stage_id: string | null;
  created_at: string;
  sales_pipeline_id: string | null;
  owner: { id: string; full_name: string | null; email: string | null } | null;
  prospect: { id: string; first_name: string; last_name: string; company: string | null } | null;
  crm_last_stage: { id: string; name: string } | null;
};

const HISTORY_COLUMNS =
  "id, name, amount, currency, source, crm_status, crm_closed_at, crm_loss_reason, crm_loss_comment, crm_competitor, crm_last_stage_id, created_at, sales_pipeline_id, owner:profiles!deals_owner_id_fkey(id, full_name, email), prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company), crm_last_stage:pipeline_stages!deals_crm_last_stage_id_fkey(id, name)";

// Affaires perdues dans le CRM avant tout passage en Vente — jamais les
// affaires transférées avec succès (elles vivent dans le Pipeline Vente actif
// puis dans l'Historique Vente, jamais ici : un transfert CRM -> Vente n'est
// pas une clôture CRM). Une affaire rouverte redevient crm_status="open" et
// disparaît naturellement de cette vue.
export async function getCrmHistoryDeals(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<CrmHistoryDeal[]> {
  // Inclut aussi les affaires rouvertes (crm_status revenu à "open" mais
  // crm_loss_reason encore renseigné, jamais effacé par reopenCrmDeal) pour
  // que le filtre "Rouvertes" ait des résultats (§7/§10). Volontairement PAS
  // de `current_phase.neq.crm` ici : ce critère incluait aussi les affaires
  // transférées vers Vente (current_phase="sales"), qui n'ont rien à faire
  // dans l'Historique CRM.
  const { data, error } = await supabase
    .from("deals")
    .select(HISTORY_COLUMNS)
    .eq("workspace_id", workspaceId)
    .or("crm_status.eq.lost,crm_loss_reason.not.is.null")
    .order("crm_closed_at", { ascending: false, nullsFirst: false });

  if (error) {
    if (error.code === "42703" || error.code === "PGRST200") return [];
    throw error;
  }
  return (data ?? []) as unknown as CrmHistoryDeal[];
}
