"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";

export type StageType = "normal" | "sales_entry" | "lost";

async function logPipelineAudit(
  supabase: SupabaseClient,
  entry: {
    workspaceId: string;
    actorUserId: string;
    action: string;
    resourceType: "pipeline" | "stage";
    resourceId: string | null;
    oldValue?: unknown;
    newValue?: unknown;
    metadata?: Record<string, unknown>;
  }
) {
  // Best-effort : une ligne d'audit manquante ne doit jamais faire échouer
  // l'action elle-même (ex. table pas encore migrée côté utilisateur).
  await supabase.from("crm_pipeline_audit_logs").insert({
    workspace_id: entry.workspaceId,
    actor_user_id: entry.actorUserId,
    action: entry.action,
    resource_type: entry.resourceType,
    resource_id: entry.resourceId,
    old_value: entry.oldValue ?? null,
    new_value: entry.newValue ?? null,
    metadata: entry.metadata ?? {},
  });
}

function fractionalPositions(count: number) {
  return Array.from({ length: count }, (_, i) => i);
}

const MIGRATION_REQUIRED_ERROR =
  "Cette fonctionnalité nécessite la migration 0044_pipeline_management.sql — applique-la dans le SQL Editor Supabase puis réessaie.";

// Toutes les actions de ce fichier dépendent de colonnes/table ajoutées par
// 0044 (is_default, is_archived, stage_type, color, crm_pipeline_audit_logs,
// delete_stage_with_reassignment). Tant que la migration n'est pas appliquée,
// Postgrest renvoie "colonne/table inexistante" (42703/42P01) — on traduit
// ça en message actionnable au lieu de laisser planter le dialog avec
// l'erreur SQL brute.
function friendlyError(error: { code?: string; message: string }) {
  if (error.code === "42703" || error.code === "42P01") {
    return MIGRATION_REQUIRED_ERROR;
  }
  return error.message;
}

// ---------- Lecture (pour les dialogs de configuration) ----------

export async function getPipelinesOverview() {
  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: pipelines, error } = await supabase
    .from("pipelines")
    .select("id, name, position, is_locked, is_default, is_archived, pipeline_stages(id)")
    .eq("workspace_id", workspace.id)
    .order("position", { ascending: true });
  if (error) return { error: friendlyError(error) };

  const { data: counts } = await supabase
    .from("deals")
    .select("crm_pipeline_id")
    .eq("workspace_id", workspace.id)
    .eq("crm_status", "open");

  const activeCountByPipeline: Record<string, number> = {};
  for (const row of counts ?? []) {
    const id = row.crm_pipeline_id as string | null;
    if (!id) continue;
    activeCountByPipeline[id] = (activeCountByPipeline[id] ?? 0) + 1;
  }

  return {
    success: true,
    pipelines: (pipelines ?? []).map((p) => ({
      id: p.id as string,
      name: p.name as string,
      position: p.position as number,
      isLocked: Boolean(p.is_locked),
      isDefault: Boolean(p.is_default),
      isArchived: Boolean(p.is_archived),
      stageCount: (p.pipeline_stages as unknown[] | null)?.length ?? 0,
      activeDealCount: activeCountByPipeline[p.id as string] ?? 0,
    })),
  };
}

export async function getStagesOverview(pipelineId: string) {
  const { supabase, workspace } = await requireActiveWorkspace();

  const { data: stages, error } = await supabase
    .from("pipeline_stages")
    .select("id, name, position, is_locked, is_archived, stage_type, color")
    .eq("pipeline_id", pipelineId)
    .eq("workspace_id", workspace.id)
    .order("position", { ascending: true });
  if (error) return { error: friendlyError(error) };

  const { data: counts } = await supabase.from("deals").select("stage_id").in(
    "stage_id",
    (stages ?? []).map((s) => s.id)
  );
  const countByStage: Record<string, number> = {};
  for (const row of counts ?? []) {
    const id = row.stage_id as string;
    countByStage[id] = (countByStage[id] ?? 0) + 1;
  }

  return {
    success: true,
    stages: (stages ?? []).map((s) => ({
      id: s.id as string,
      name: s.name as string,
      position: s.position as number,
      isLocked: Boolean(s.is_locked),
      isArchived: Boolean(s.is_archived),
      stageType: (s.stage_type ?? "normal") as StageType,
      color: s.color as string | null,
      dealCount: countByStage[s.id as string] ?? 0,
    })),
  };
}

// ---------- Pipelines ----------

export async function reorderPipelines(orderedIds: string[]) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.reorder");
  if (denied) return { error: denied };

  const positions = fractionalPositions(orderedIds.length);
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("pipelines")
        .update({ position: positions[index] })
        .eq("id", id)
        .eq("workspace_id", workspace.id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: failed.error.message };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "pipelines_reordered",
    resourceType: "pipeline",
    resourceId: null,
    newValue: { order: orderedIds },
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function duplicatePipeline(pipelineId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.create");
  if (denied) return { error: denied };

  const { data: source, error: sourceError } = await supabase
    .from("pipelines")
    .select("id, name, position, pipeline_stages(name, position, stage_type, color)")
    .eq("id", pipelineId)
    .eq("workspace_id", workspace.id)
    .single();
  if (sourceError || !source) return { error: "Pipeline introuvable." };

  const { data: maxRow } = await supabase
    .from("pipelines")
    .select("position")
    .eq("workspace_id", workspace.id)
    .order("position", { ascending: false })
    .limit(1);
  const nextPosition = (maxRow?.[0]?.position ?? -1) + 1;

  const { data: newPipeline, error: insertError } = await supabase
    .from("pipelines")
    .insert({
      name: `${source.name} (copie)`,
      position: nextPosition,
      created_by: user.id,
      workspace_id: workspace.id,
    })
    .select("id")
    .single();
  if (insertError || !newPipeline) return { error: insertError ? friendlyError(insertError) : "Échec de la duplication." };

  const stages = (source.pipeline_stages as Array<{ name: string; position: number; stage_type: string; color: string | null }>) ?? [];
  if (stages.length > 0) {
    await supabase.from("pipeline_stages").insert(
      stages
        .sort((a, b) => a.position - b.position)
        .map((stage, index) => ({
          pipeline_id: newPipeline.id,
          name: stage.name,
          position: index,
          stage_type: stage.stage_type,
          color: stage.color,
          workspace_id: workspace.id,
        }))
    );
  }

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "pipeline_duplicated",
    resourceType: "pipeline",
    resourceId: newPipeline.id as string,
    metadata: { fromPipelineId: pipelineId },
  });

  revalidatePath("/crm/affaires");
  return { success: true, pipelineId: newPipeline.id as string };
}

export async function setDefaultPipeline(pipelineId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };

  const { data: target } = await supabase
    .from("pipelines")
    .select("id, is_locked, is_archived, pipeline_stages(id)")
    .eq("id", pipelineId)
    .eq("workspace_id", workspace.id)
    .single();
  if (!target) return { error: "Pipeline introuvable." };
  if (target.is_locked) return { error: "Le Pipeline Vente ne peut pas être défini comme pipeline CRM par défaut." };
  if (target.is_archived) return { error: "Restaure ce pipeline avant de le définir par défaut." };
  const stageCount = (target.pipeline_stages as unknown[] | null)?.length ?? 0;
  if (stageCount === 0) return { error: "Ce pipeline n'a aucune étape active." };

  await supabase.from("pipelines").update({ is_default: false }).eq("workspace_id", workspace.id).eq("is_default", true);
  const { error } = await supabase.from("pipelines").update({ is_default: true }).eq("id", pipelineId).eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "pipeline_default_changed",
    resourceType: "pipeline",
    resourceId: pipelineId,
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function archivePipeline(pipelineId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.archive");
  if (denied) return { error: denied };

  const { data: pipeline } = await supabase
    .from("pipelines")
    .select("is_locked, is_default")
    .eq("id", pipelineId)
    .eq("workspace_id", workspace.id)
    .single();
  if (!pipeline) return { error: "Pipeline introuvable." };
  if (pipeline.is_locked) return { error: "Le Pipeline Vente ne peut pas être archivé." };
  if (pipeline.is_default) return { error: "Définis un autre pipeline par défaut avant d'archiver celui-ci." };

  const { error } = await supabase
    .from("pipelines")
    .update({ is_archived: true, archived_at: new Date().toISOString() })
    .eq("id", pipelineId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "pipeline_archived",
    resourceType: "pipeline",
    resourceId: pipelineId,
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function restorePipeline(pipelineId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.archive");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("pipelines")
    .update({ is_archived: false, archived_at: null })
    .eq("id", pipelineId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "pipeline_restored",
    resourceType: "pipeline",
    resourceId: pipelineId,
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function getPipelineDeletionSummary(pipelineId: string) {
  const { supabase, workspace } = await requireActiveWorkspace();

  const [{ data: pipeline }, { count: activeCount }, { count: historicalCount }, { count: stageCount }] = await Promise.all([
    supabase.from("pipelines").select("id, name, is_locked, is_default").eq("id", pipelineId).eq("workspace_id", workspace.id).single(),
    supabase
      .from("deals")
      .select("id", { count: "exact", head: true })
      .eq("crm_pipeline_id", pipelineId)
      .eq("workspace_id", workspace.id)
      .eq("crm_status", "open"),
    supabase
      .from("deals")
      .select("id", { count: "exact", head: true })
      .eq("crm_pipeline_id", pipelineId)
      .eq("workspace_id", workspace.id)
      .neq("crm_status", "open"),
    supabase.from("pipeline_stages").select("id", { count: "exact", head: true }).eq("pipeline_id", pipelineId).eq("workspace_id", workspace.id),
  ]);

  if (!pipeline) return { error: "Pipeline introuvable." };

  return {
    success: true,
    pipelineName: pipeline.name as string,
    isLocked: Boolean(pipeline.is_locked),
    isDefault: Boolean(pipeline.is_default),
    activeDealCount: activeCount ?? 0,
    historicalDealCount: historicalCount ?? 0,
    stageCount: stageCount ?? 0,
    canDeleteDirectly: (activeCount ?? 0) === 0 && (historicalCount ?? 0) === 0,
  };
}

export async function deletePipeline(pipelineId: string) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.delete");
  if (denied) return { error: denied };

  const summary = await getPipelineDeletionSummary(pipelineId);
  if ("error" in summary) return summary;
  if (summary.isLocked) return { error: "Le Pipeline Vente ne peut pas être supprimé." };
  if (summary.isDefault) return { error: "Définis un autre pipeline par défaut avant de supprimer celui-ci." };
  if (!summary.canDeleteDirectly) {
    return {
      error: "not_deletable",
      summary,
    };
  }

  await supabase.from("pipeline_stages").delete().eq("pipeline_id", pipelineId).eq("workspace_id", workspace.id);
  const { error } = await supabase.from("pipelines").delete().eq("id", pipelineId).eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "pipeline_deleted",
    resourceType: "pipeline",
    resourceId: pipelineId,
    oldValue: { name: summary.pipelineName },
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

// ---------- Étapes ----------

export async function reorderStages(pipelineId: string, orderedIds: string[]) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.stage.reorder");
  if (denied) return { error: denied };

  const positions = fractionalPositions(orderedIds.length);
  const results = await Promise.all(
    orderedIds.map((id, index) =>
      supabase
        .from("pipeline_stages")
        .update({ position: positions[index] })
        .eq("id", id)
        .eq("pipeline_id", pipelineId)
        .eq("workspace_id", workspace.id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { error: failed.error.message };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "stages_reordered",
    resourceType: "stage",
    resourceId: null,
    newValue: { pipelineId, order: orderedIds },
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function updateStageType(stageId: string, stageType: StageType) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.stage.update");
  if (denied) return { error: denied };

  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id, is_locked, pipeline_id, stage_type")
    .eq("id", stageId)
    .eq("workspace_id", workspace.id)
    .single();
  if (!stage) return { error: "Étape introuvable." };
  if (stage.is_locked) return { error: "Cette pipeline est verrouillée et ne peut pas être modifiée." };

  if (stageType === "sales_entry") {
    const { data: existing } = await supabase
      .from("pipeline_stages")
      .select("id")
      .eq("pipeline_id", stage.pipeline_id)
      .eq("workspace_id", workspace.id)
      .eq("stage_type", "sales_entry")
      .eq("is_archived", false)
      .neq("id", stageId);
    if (existing && existing.length > 0) {
      return { error: "Ce pipeline a déjà une étape « Entrée Vente ». Change d'abord son type." };
    }
  }

  const { error } = await supabase
    .from("pipeline_stages")
    .update({ stage_type: stageType })
    .eq("id", stageId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "stage_type_changed",
    resourceType: "stage",
    resourceId: stageId,
    oldValue: { stageType: stage.stage_type },
    newValue: { stageType },
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function updateStageColor(stageId: string, color: string | null) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.stage.update");
  if (denied) return { error: denied };

  const { error } = await supabase.from("pipeline_stages").update({ color }).eq("id", stageId).eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function getStageDeletionSummary(stageId: string) {
  const { supabase, workspace } = await requireActiveWorkspace();
  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id, name, is_locked, pipeline_id")
    .eq("id", stageId)
    .eq("workspace_id", workspace.id)
    .single();
  if (!stage) return { error: "Étape introuvable." };

  const { count } = await supabase.from("deals").select("id", { count: "exact", head: true }).eq("stage_id", stageId);

  return {
    success: true,
    stageName: stage.name as string,
    isLocked: Boolean(stage.is_locked),
    pipelineId: stage.pipeline_id as string,
    dealCount: count ?? 0,
  };
}

export async function deleteStageWithReassignment(stageId: string, targetStageId: string | null) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.stage.delete");
  if (denied) return { error: denied };

  const { data, error } = await supabase.rpc("delete_stage_with_reassignment", {
    p_stage_id: stageId,
    p_workspace_id: workspace.id,
    p_target_stage_id: targetStageId,
  });
  if (error) return { error: friendlyError(error) };

  const result = data as { error?: string; dealCount?: number; movedDeals?: number; success?: boolean };
  if (result?.error === "not_found") return { error: "Étape introuvable." };
  if (result?.error === "locked") return { error: "Cette pipeline est verrouillée et ne peut pas être modifiée." };
  if (result?.error === "target_required") {
    return { error: "target_required", dealCount: result.dealCount ?? 0 };
  }
  if (result?.error === "invalid_target") return { error: "L'étape de destination n'appartient pas au même pipeline." };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: "stage_deleted",
    resourceType: "stage",
    resourceId: stageId,
    metadata: { targetStageId, movedDeals: result?.movedDeals ?? 0 },
  });

  revalidatePath("/crm/affaires");
  return { success: true, movedDeals: result?.movedDeals ?? 0 };
}

export async function archiveStage(stageId: string, archived: boolean) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.stage.archive");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("pipeline_stages")
    .update({ is_archived: archived })
    .eq("id", stageId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: friendlyError(error) };

  await logPipelineAudit(supabase, {
    workspaceId: workspace.id,
    actorUserId: user.id,
    action: archived ? "stage_archived" : "stage_restored",
    resourceType: "stage",
    resourceId: stageId,
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}
