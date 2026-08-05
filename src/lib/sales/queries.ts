import type { SupabaseClient } from "@supabase/supabase-js";
import type { DealStageTransition, LossReason } from "@/lib/crm/types";
import type { DealWithRelations } from "@/lib/crm/queries";
import { isMissingTableError } from "@/lib/supabase/errors";

export const SALES_PIPELINE_NAME = "Pipeline Vente";

export type SalesStage = {
  id: string;
  pipeline_id: string;
  name: string;
  position: number;
  is_locked: boolean;
  default_probability: number | null;
};

export type SalesPipeline = {
  id: string;
  name: string;
  is_locked: boolean;
  stages: SalesStage[];
};

export async function getSalesPipeline(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<SalesPipeline | null> {
  const { data, error } = await supabase
    .from("pipelines")
    .select(
      "id, name, is_locked, pipeline_stages(id, pipeline_id, name, position, is_locked, default_probability)"
    )
    .eq("name", SALES_PIPELINE_NAME)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (error) {
    // Migration 0005 pas encore appliquée (colonnes/table absentes) : pas de pipeline Vente.
    if (error.code === "42703" || isMissingTableError(error.code)) return null;
    throw error;
  }
  if (!data) return null;

  const stages = ((data.pipeline_stages ?? []) as SalesStage[]).sort(
    (a, b) => a.position - b.position
  );

  return { id: data.id, name: data.name, is_locked: Boolean(data.is_locked), stages };
}

export type SalesDeal = DealWithRelations & {
  loss_reason: LossReason | null;
  loss_comment: string | null;
  won_at: string | null;
  lost_at: string | null;
};

const SALES_DEAL_COLUMNS =
  "id, name, stage_id, position, amount, currency, probability, priority, source, estimated_close_date, status, note, created_at, loss_reason, loss_comment, won_at, lost_at, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company), owner:profiles!deals_owner_id_fkey(id, full_name, email)";

function withSalesDealDefaults(row: Record<string, unknown>): SalesDeal {
  return {
    currency: "EUR",
    probability: null,
    priority: "normal",
    source: null,
    loss_reason: null,
    loss_comment: null,
    won_at: null,
    lost_at: null,
    ...row,
  } as SalesDeal;
}

export async function getSalesDealsByStageIds(
  supabase: SupabaseClient,
  stageIds: string[]
): Promise<SalesDeal[]> {
  if (stageIds.length === 0) return [];

  let { data, error }: { data: unknown; error: { code?: string; message: string } | null } =
    await supabase
      .from("deals")
      .select(SALES_DEAL_COLUMNS)
      .in("stage_id", stageIds)
      .order("position", { ascending: true });

  if (error?.code === "42703") {
    ({ data, error } = await supabase
      .from("deals")
      .select(
        "id, name, stage_id, position, amount, estimated_close_date, status, note, created_at, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company), owner:profiles!deals_owner_id_fkey(id, full_name, email)"
      )
      .in("stage_id", stageIds)
      .order("position", { ascending: true }));
  }

  if (error) throw error;
  return ((data ?? []) as unknown[]).map((row) =>
    withSalesDealDefaults(row as Record<string, unknown>)
  );
}

const TRANSITION_COLUMNS =
  "id, deal_id, from_stage_id, to_stage_id, from_pipeline_id, to_pipeline_id, actor_id, included_in_stats, exclusion_reason, occurred_at, created_at, actor:profiles(id, full_name, email), from_stage:pipeline_stages!deal_stage_transitions_from_stage_id_fkey(id, name), to_stage:pipeline_stages!deal_stage_transitions_to_stage_id_fkey(id, name)";

// `dealId` provient toujours d'une affaire déjà chargée via une requête filtrée
// par workspace (getDealById/getSalesDealsByStageIds) — pas de filtre supplémentaire ici.
export async function getTransitionsForDeal(
  supabase: SupabaseClient,
  dealId: string
): Promise<DealStageTransition[]> {
  const { data, error } = await supabase
    .from("deal_stage_transitions")
    .select(TRANSITION_COLUMNS)
    .eq("deal_id", dealId)
    .order("occurred_at", { ascending: false });

  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as DealStageTransition[];
}

// `pipelineId` provient toujours de getSalesPipeline (déjà filtré par workspace).
export async function getTransitionsForPipeline(
  supabase: SupabaseClient,
  pipelineId: string
): Promise<DealStageTransition[]> {
  const { data, error } = await supabase
    .from("deal_stage_transitions")
    .select(TRANSITION_COLUMNS)
    .eq("to_pipeline_id", pipelineId)
    .order("occurred_at", { ascending: true });

  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as DealStageTransition[];
}
