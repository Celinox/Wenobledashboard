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
  key: string | null;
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
  let { data, error } = await supabase
    .from("pipelines")
    .select(
      "id, name, is_locked, pipeline_stages(id, pipeline_id, name, position, is_locked, default_probability, key)"
    )
    .eq("name", SALES_PIPELINE_NAME)
    .eq("workspace_id", workspaceId)
    .maybeSingle();

  if (error?.code === "42703") {
    // Migration 0036 (colonne key) pas encore appliquée : on retombe sur le
    // palier précédent, `key` sera simplement `null` pour chaque étape.
    ({ data, error } = await supabase
      .from("pipelines")
      .select(
        "id, name, is_locked, pipeline_stages(id, pipeline_id, name, position, is_locked, default_probability)"
      )
      .eq("name", SALES_PIPELINE_NAME)
      .eq("workspace_id", workspaceId)
      .maybeSingle());
  }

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
  "id, name, stage_id, position, amount, currency, probability, priority, source, estimated_close_date, status, note, created_at, loss_reason, loss_comment, won_at, lost_at, sales_status, sales_closed_at, sales_closed_by_user_id, sales_closure_comment, sales_last_stage_id, sales_pipeline_id, sales_stage_id, current_phase, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone, email), owner:profiles!deals_owner_id_fkey(id, full_name, email)";
const SALES_DEAL_COLUMNS_FALLBACK =
  "id, name, stage_id, position, amount, currency, probability, priority, source, estimated_close_date, status, note, created_at, loss_reason, loss_comment, won_at, lost_at, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone, email), owner:profiles!deals_owner_id_fkey(id, full_name, email)";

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
    sales_status: (row.status as "open" | "won" | "lost" | undefined) ?? "open",
    sales_closed_at: null,
    sales_closed_by_user_id: null,
    sales_closure_comment: null,
    sales_last_stage_id: null,
    sales_pipeline_id: null,
    sales_stage_id: null,
    current_phase: "sales",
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
      .select(SALES_DEAL_COLUMNS_FALLBACK)
      .in("stage_id", stageIds)
      .order("position", { ascending: true }));
  }
  if (error?.code === "42703") {
    ({ data, error } = await supabase
      .from("deals")
      .select(
        "id, name, stage_id, position, amount, estimated_close_date, status, note, created_at, prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone), owner:profiles!deals_owner_id_fkey(id, full_name, email)"
      )
      .in("stage_id", stageIds)
      .order("position", { ascending: true }));
  }

  if (error) throw error;
  return ((data ?? []) as unknown[]).map((row) =>
    withSalesDealDefaults(row as Record<string, unknown>)
  );
}

export type SalesHistoryDeal = {
  id: string;
  name: string;
  amount: number | null;
  currency: string;
  source: string | null;
  sales_status: "open" | "won" | "lost";
  sales_closed_at: string | null;
  sales_closure_comment: string | null;
  loss_reason: LossReason | null;
  sales_last_stage_id: string | null;
  created_at: string;
  owner: { id: string; full_name: string | null; email: string | null } | null;
  prospect: { id: string; first_name: string; last_name: string; company: string | null; phone: string | null } | null;
  sales_last_stage: { id: string; name: string } | null;
};

const SALES_HISTORY_COLUMNS =
  "id, name, amount, currency, source, sales_status, sales_closed_at, sales_closure_comment, loss_reason, sales_last_stage_id, created_at, owner:profiles!deals_owner_id_fkey(id, full_name, email), prospect:prospects!deals_prospect_id_fkey(id, first_name, last_name, company, phone), sales_last_stage:pipeline_stages!deals_sales_last_stage_id_fkey(id, name)";

// Source de vérité de l'Historique Vente : sales_status UNIQUEMENT (§9) —
// jamais crm_status, jamais deals.status legacy. Une affaire dont
// crm_status="won" mais sales_status="open" est encore active dans le
// pipeline Vente et n'apparaît pas ici.
export async function getSalesHistoryDeals(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<SalesHistoryDeal[]> {
  const { data, error } = await supabase
    .from("deals")
    .select(SALES_HISTORY_COLUMNS)
    .eq("workspace_id", workspaceId)
    // Inclut aussi les affaires rouvertes (sales_status revenu à "open" mais
    // sales_closed_at encore renseigné, jamais effacé par reopenSalesDeal)
    // pour que le filtre "Rouvertes" ait des résultats.
    .or("sales_status.eq.won,sales_status.eq.lost,sales_closed_at.not.is.null")
    .order("sales_closed_at", { ascending: false, nullsFirst: false });

  if (error) {
    if (error.code === "42703" || isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as SalesHistoryDeal[];
}

// Badge "Vente" (barre 2) : nombre d'affaires ouvertes dans le Pipeline
// Vente dont la prochaine tâche est en retard — calculé à part et jamais
// bloquant pour le rendu du shell (cf. diagnostic SSR : le shell ne doit
// jamais attendre une donnée secondaire). Appelé côté client après montage.
export async function getSalesOverdueCount(supabase: SupabaseClient, workspaceId: string): Promise<number> {
  const pipeline = await getSalesPipeline(supabase, workspaceId);
  if (!pipeline) return 0;
  const openStageIds = pipeline.stages.filter((s) => s.key !== "won" && s.key !== "lost").map((s) => s.id);
  if (openStageIds.length === 0) return 0;

  const { data: deals } = await supabase
    .from("deals")
    .select("id")
    .in("stage_id", openStageIds)
    .eq("workspace_id", workspaceId);
  const dealIds = (deals ?? []).map((d) => d.id as string);
  if (dealIds.length === 0) return 0;

  const today = new Date().toISOString().slice(0, 10);
  const { count } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .in("deal_id", dealIds)
    .lt("due_date", today)
    .not("status", "in", "(done,cancelled)");

  return count ?? 0;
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
