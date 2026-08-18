"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { logActivity } from "@/lib/crm/activity";
import { logAudit } from "@/lib/audit/service";

const EXTENDED_DEAL_FIELDS = ["currency", "probability", "priority", "source"] as const;

function stripExtendedDealFields<T extends Record<string, unknown>>(fields: T) {
  const copy = { ...fields };
  for (const key of EXTENDED_DEAL_FIELDS) delete (copy as Record<string, unknown>)[key];
  return copy;
}

// Écriture best-effort de l'identifiant stable de source (migration 0007) :
// isolée du reste des champs pour ne jamais faire échouer ou tronquer
// l'enregistrement principal si cette migration n'est pas encore appliquée.
// Un sourceId fourni par le formulaire n'est jamais pris pour argent comptant
// tant qu'il n'est pas revérifié comme appartenant au workspace actif.
async function applySourceId(
  supabase: SupabaseClient,
  dealId: string,
  workspaceId: string,
  formData: FormData
) {
  const sourceId = String(formData.get("sourceId") ?? "");
  if (sourceId) {
    const { data: source } = await supabase
      .from("sources")
      .select("id")
      .eq("id", sourceId)
      .eq("workspace_id", workspaceId)
      .maybeSingle();
    if (!source) return; // source_id invalide ou d'un autre workspace : ignoré silencieusement
  }
  await supabase
    .from("deals")
    .update({ source_id: sourceId || null })
    .eq("id", dealId)
    .eq("workspace_id", workspaceId);
  // Erreur ignorée volontairement : colonne absente si la migration 0007 n'est
  // pas encore appliquée, ce qui ne doit jamais bloquer l'enregistrement principal.
}

async function belongsToWorkspace(
  supabase: SupabaseClient,
  table: "prospects" | "pipeline_stages" | "workspace_members",
  id: string,
  workspaceId: string,
  column: string = "workspace_id"
) {
  const { data } = await supabase.from(table).select("id").eq("id", id).eq(column, workspaceId).maybeSingle();
  return Boolean(data);
}

async function ownerIsWorkspaceMember(supabase: SupabaseClient, ownerId: string, workspaceId: string) {
  const { data } = await supabase
    .from("workspace_members")
    .select("id")
    .eq("user_id", ownerId)
    .eq("workspace_id", workspaceId)
    .eq("status", "active")
    .maybeSingle();
  return Boolean(data);
}

function extractStageName(value: unknown): string | undefined {
  if (!value) return undefined;
  const row = Array.isArray(value) ? value[0] : value;
  return (row as { name?: string } | undefined)?.name;
}

const LOCKED_ERROR = "Cette pipeline est verrouillée et ne peut pas être modifiée.";

async function isPipelineLocked(supabase: SupabaseClient, pipelineId: string, workspaceId: string) {
  const { data, error } = await supabase
    .from("pipelines")
    .select("is_locked")
    .eq("id", pipelineId)
    .eq("workspace_id", workspaceId)
    .single();
  if (error) return false; // colonne pas encore migrée : rien n'est verrouillé
  return Boolean(data?.is_locked);
}

async function isStageLocked(supabase: SupabaseClient, stageId: string, workspaceId: string) {
  const { data, error } = await supabase
    .from("pipeline_stages")
    .select("is_locked, pipelines!inner(workspace_id)")
    .eq("id", stageId)
    .eq("pipelines.workspace_id", workspaceId)
    .single();
  if (error) return false;
  return Boolean(data?.is_locked);
}

async function nextPosition(
  supabase: SupabaseClient,
  table: "pipelines" | "pipeline_stages" | "deals",
  workspaceId: string,
  filter?: { column: string; value: string }
) {
  let query = supabase
    .from(table)
    .select("position")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: false })
    .limit(1);

  if (filter) {
    query = query.eq(filter.column, filter.value);
  }

  const { data } = await query;
  return (data?.[0]?.position ?? -1) + 1;
}

export async function createPipeline(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Le nom du pipeline est requis." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };

  const position = await nextPosition(supabase, "pipelines", workspace.id);

  const { data: pipeline, error } = await supabase
    .from("pipelines")
    .insert({ name, position, created_by: user.id, workspace_id: workspace.id })
    .select("id")
    .single();

  if (error) return { error: error.message };

  // Étapes de départ pour ne pas laisser un pipeline vide
  const defaultStages = ["Nouveau", "En discussion", "Proposition envoyée", "Gagné"];
  await supabase.from("pipeline_stages").insert(
    defaultStages.map((stageName, index) => ({
      pipeline_id: pipeline.id,
      name: stageName,
      position: index,
      workspace_id: workspace.id,
    }))
  );

  revalidatePath("/crm/affaires");
  return { success: true, pipelineId: pipeline.id as string };
}

export async function renamePipeline(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return { error: "Nom invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };
  if (await isPipelineLocked(supabase, id, workspace.id)) return { error: LOCKED_ERROR };

  const { error } = await supabase
    .from("pipelines")
    .update({ name })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function createStage(formData: FormData) {
  const pipelineId = String(formData.get("pipelineId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!pipelineId || !name) return { error: "Nom invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };
  if (await isPipelineLocked(supabase, pipelineId, workspace.id)) return { error: LOCKED_ERROR };

  const position = await nextPosition(supabase, "pipeline_stages", workspace.id, {
    column: "pipeline_id",
    value: pipelineId,
  });

  const { error } = await supabase
    .from("pipeline_stages")
    .insert({ pipeline_id: pipelineId, name, position, workspace_id: workspace.id });

  if (error) return { error: error.message };

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function renameStage(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return { error: "Nom invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };
  if (await isStageLocked(supabase, id, workspace.id)) return { error: LOCKED_ERROR };

  const { error } = await supabase
    .from("pipeline_stages")
    .update({ name })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function deleteStage(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Étape invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };
  if (await isStageLocked(supabase, id, workspace.id)) return { error: LOCKED_ERROR };

  const { error } = await supabase
    .from("pipeline_stages")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);

  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "Impossible de supprimer cette étape : des affaires y sont encore associées. Déplace-les ou supprime-les d'abord.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function moveStage(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const direction = String(formData.get("direction") ?? "");
  if (!id || (direction !== "up" && direction !== "down")) {
    return { error: "Requête invalide." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.pipeline.manage");
  if (denied) return { error: denied };
  if (await isStageLocked(supabase, id, workspace.id)) return { error: LOCKED_ERROR };

  const { data: stage } = await supabase
    .from("pipeline_stages")
    .select("id, pipeline_id, position")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();

  if (!stage) return { error: "Étape introuvable." };

  const { data: siblings } = await supabase
    .from("pipeline_stages")
    .select("id, position")
    .eq("pipeline_id", stage.pipeline_id)
    .eq("workspace_id", workspace.id)
    .order("position", { ascending: true });

  if (!siblings) return { error: "Étapes introuvables." };

  const index = siblings.findIndex((s) => s.id === id);
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= siblings.length) {
    return { success: true }; // déjà en bout de liste, rien à faire
  }

  const target = siblings[targetIndex];
  await supabase.from("pipeline_stages").update({ position: target.position }).eq("id", stage.id);
  await supabase.from("pipeline_stages").update({ position: stage.position }).eq("id", target.id);

  revalidatePath("/crm/affaires");
  return { success: true };
}

function dealFieldsFromForm(formData: FormData) {
  const amountRaw = String(formData.get("amount") ?? "").trim();
  const probabilityRaw = String(formData.get("probability") ?? "").trim();
  const closeDateRaw = String(formData.get("estimatedCloseDate") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const source = String(formData.get("source") ?? "").trim();

  return {
    name: String(formData.get("name") ?? "").trim(),
    prospect_id: String(formData.get("prospectId") ?? "") || null,
    owner_id: String(formData.get("ownerId") ?? "") || null,
    stage_id: String(formData.get("stageId") ?? "") || null,
    amount: amountRaw ? Number(amountRaw) : null,
    currency: String(formData.get("currency") ?? "EUR"),
    probability: probabilityRaw ? Number(probabilityRaw) : null,
    priority: String(formData.get("priority") ?? "normal"),
    source: source || null,
    estimated_close_date: closeDateRaw || null,
    status: String(formData.get("status") ?? "open"),
    note: note || null,
  };
}

export async function createDeal(formData: FormData) {
  const fields = dealFieldsFromForm(formData);
  if (!fields.name || !fields.prospect_id || !fields.owner_id || !fields.stage_id) {
    return { error: "Nom, prospect, responsable et étape sont requis." };
  }
  if (fields.amount != null && fields.amount < 0) {
    return { error: "Le montant ne peut pas être négatif." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (!(await belongsToWorkspace(supabase, "prospects", fields.prospect_id, workspace.id))) {
    return { error: "Prospect introuvable." };
  }
  if (!(await belongsToWorkspace(supabase, "pipeline_stages", fields.stage_id, workspace.id))) {
    return { error: "Étape introuvable." };
  }
  if (!(await ownerIsWorkspaceMember(supabase, fields.owner_id, workspace.id))) {
    return { error: "Responsable introuvable." };
  }

  const position = await nextPosition(supabase, "deals", workspace.id, {
    column: "stage_id",
    value: fields.stage_id,
  });

  let { data: deal, error } = await supabase
    .from("deals")
    .insert({ ...fields, position, workspace_id: workspace.id })
    .select("id")
    .single();

  if (error?.code === "42703") {
    ({ data: deal, error } = await supabase
      .from("deals")
      .insert({ ...stripExtendedDealFields(fields), position, workspace_id: workspace.id })
      .select("id")
      .single());
  }
  if (error || !deal) return { error: error?.message ?? "Erreur inconnue." };

  await applySourceId(supabase, deal.id, workspace.id, formData);

  // Traçabilité de conversion (audit CRM §20-21) : la première affaire créée
  // pour un prospect le marque comme converti, sans jamais le supprimer ni
  // écraser une conversion déjà enregistrée (un prospect peut avoir
  // plusieurs affaires — seule la première compte comme "conversion").
  await supabase
    .from("prospects")
    .update({ converted_at: new Date().toISOString(), converted_deal_id: deal.id })
    .eq("id", fields.prospect_id)
    .eq("workspace_id", workspace.id)
    .is("converted_at", null);

  await logActivity(supabase, {
    entityType: "deal",
    entityId: deal.id,
    actorId: user.id,
    type: "deal_created",
    payload: { name: fields.name },
  });

  revalidatePath("/crm/affaires");
  revalidatePath("/crm/prospects");
  return { success: true, dealId: deal.id as string };
}

export async function updateDeal(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const fields = dealFieldsFromForm(formData);
  if (!id || !fields.name || !fields.prospect_id || !fields.owner_id || !fields.stage_id) {
    return { error: "Nom, prospect, responsable et étape sont requis." };
  }
  if (fields.amount != null && fields.amount < 0) {
    return { error: "Le montant ne peut pas être négatif." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (!(await belongsToWorkspace(supabase, "prospects", fields.prospect_id, workspace.id))) {
    return { error: "Prospect introuvable." };
  }
  if (!(await belongsToWorkspace(supabase, "pipeline_stages", fields.stage_id, workspace.id))) {
    return { error: "Étape introuvable." };
  }
  if (!(await ownerIsWorkspaceMember(supabase, fields.owner_id, workspace.id))) {
    return { error: "Responsable introuvable." };
  }

  const { data: before } = await supabase
    .from("deals")
    .select("stage_id, owner_id, status, amount, source, current_phase, pipeline_stages!deals_stage_id_fkey(name)")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();

  // Le formulaire générique ne touche que la colonne legacy `status` — sans
  // ce miroir, une affaire éditée ici (Select "Gagnée"/"Perdue" quand l'étape
  // n'est pas verrouillée) désynchronise crm_status/sales_status, qui pilotent
  // l'Historique CRM et les Statistiques Vente (faille corrigée, cf. audit).
  const statusChanged = before && before.status !== fields.status;
  const mirrorFields: Record<string, unknown> = {};
  if (statusChanged) {
    const now = new Date().toISOString();
    if (before!.current_phase === "sales") {
      mirrorFields.sales_status = fields.status;
      mirrorFields.sales_closed_at = fields.status === "open" ? null : now;
    } else {
      mirrorFields.crm_status = fields.status;
      mirrorFields.crm_closed_at = fields.status === "open" ? null : now;
    }
  }

  const { error } = await supabase
    .from("deals")
    .update({ ...fields, ...mirrorFields })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error?.code === "42703") {
    // Ne JAMAIS réessayer en silence en retirant currency/probability/priority/
    // source puis rapporter un succès : l'utilisateur croirait ces champs
    // enregistrés alors qu'ils viennent d'être perdus. On échoue clairement.
    return {
      error:
        "Certains champs (devise, probabilité, priorité ou source) n'ont pas pu être enregistrés : la base de données n'est pas à jour. Contacte un administrateur.",
    };
  }
  if (error) return { error: error.message };

  await applySourceId(supabase, id, workspace.id, formData);

  if (before) {
    const actorId = user.id;
    if (before.stage_id !== fields.stage_id) {
      const { data: newStage } = await supabase
        .from("pipeline_stages")
        .select("name")
        .eq("id", fields.stage_id!)
        .eq("workspace_id", workspace.id)
        .single();
      await logActivity(supabase, {
        entityType: "deal",
        entityId: id,
        actorId,
        type: "stage_changed",
        payload: {
          from: extractStageName(before.pipeline_stages),
          to: newStage?.name,
        },
      });
      // Mutation déjà confirmée réussie plus haut (error vérifié) — jamais l'inverse (§40).
      await logAudit(supabase, {
        workspaceId: workspace.id,
        actor: { type: "user", userId: actorId },
        action: "crm.deal.stage_changed",
        module: "crm",
        entityType: "deal",
        entityId: id,
        entityLabel: fields.name,
        changes: [{ field: "stage", oldValue: extractStageName(before.pipeline_stages), newValue: newStage?.name ?? null }],
        source: "web",
      });
    }
    if (before.owner_id !== fields.owner_id) {
      await logActivity(supabase, {
        entityType: "deal",
        entityId: id,
        actorId,
        type: "owner_changed",
        payload: {},
      });
    }
    if (before.status !== fields.status) {
      await logActivity(supabase, {
        entityType: "deal",
        entityId: id,
        actorId,
        type:
          fields.status === "won"
            ? "deal_won"
            : fields.status === "lost"
              ? "deal_lost"
              : "deal_reopened",
        payload: {},
      });
    }
    if (before.amount !== fields.amount) {
      await logActivity(supabase, {
        entityType: "deal",
        entityId: id,
        actorId,
        type: "amount_changed",
        payload: { from: before.amount, to: fields.amount },
      });
    }
    if ("source" in before && before.source !== fields.source) {
      await logActivity(supabase, {
        entityType: "deal",
        entityId: id,
        actorId,
        type: "source_changed",
        payload: { from: before.source, to: fields.source },
      });
    }
  }

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function setDealStatus(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["open", "won", "lost"].includes(status)) {
    return { error: "Statut invalide." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: before } = await supabase
    .from("deals")
    .select("status, current_phase")
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();
  if (before && before.status === status) return { success: true };

  const mirrorFields: Record<string, unknown> = {};
  if (before) {
    const now = new Date().toISOString();
    if (before.current_phase === "sales") {
      mirrorFields.sales_status = status;
      mirrorFields.sales_closed_at = status === "open" ? null : now;
    } else {
      mirrorFields.crm_status = status;
      mirrorFields.crm_closed_at = status === "open" ? null : now;
    }
  }

  const { error } = await supabase
    .from("deals")
    .update({ status, ...mirrorFields })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  await logActivity(supabase, {
    entityType: "deal",
    entityId: id,
    actorId: user.id,
    type: status === "won" ? "deal_won" : status === "lost" ? "deal_lost" : "deal_reopened",
    payload: {},
  });

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function archiveDeal(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const archived = formData.get("archived") !== "false";
  if (!id) return { error: "Affaire invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("deals")
    .update({ is_archived: archived })
    .eq("id", id)
    .eq("workspace_id", workspace.id);

  if (error) {
    if (error.code === "42703") {
      return {
        error:
          "L'archivage nécessite la migration de base de données 0006, pas encore appliquée.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/crm/affaires");
  return { success: true };
}

export async function duplicateDeal(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Affaire invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: original, error: fetchError } = await supabase
    .from("deals")
    .select(
      "name, prospect_id, owner_id, stage_id, amount, currency, probability, priority, source, estimated_close_date, note"
    )
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .single();
  if (fetchError || !original) return { error: "Affaire introuvable." };

  const position = await nextPosition(supabase, "deals", workspace.id, {
    column: "stage_id",
    value: original.stage_id,
  });

  const copyFields = {
    ...original,
    name: `${original.name} (copie)`,
    status: "open",
    position,
    workspace_id: workspace.id,
  };

  let { data: copy, error } = await supabase
    .from("deals")
    .insert(copyFields)
    .select("id")
    .single();

  if (error?.code === "42703") {
    ({ data: copy, error } = await supabase
      .from("deals")
      .insert(stripExtendedDealFields(copyFields))
      .select("id")
      .single());
  }
  if (error || !copy) return { error: error?.message ?? "Erreur inconnue." };

  await logActivity(supabase, {
    entityType: "deal",
    entityId: copy.id,
    actorId: user.id,
    type: "deal_created",
    payload: { name: copyFields.name, duplicatedFrom: id },
  });

  revalidatePath("/crm/affaires");
  return { success: true, dealId: copy.id as string };
}

export async function deleteDeal(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Affaire invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("deals")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/crm/affaires");
  return { success: true };
}

// ---------- Actions groupées (§29) — sélection multiple sur le Kanban ----------

export async function bulkUpdateDealsOwner(ids: string[], ownerId: string) {
  if (ids.length === 0 || !ownerId) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("deals")
    .update({ owner_id: ownerId })
    .in("id", ids)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/crm/affaires");
  return { success: true, updated: ids.length };
}

export async function bulkArchiveDeals(ids: string[], archived: boolean) {
  if (ids.length === 0) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.update");
  if (denied) return { error: denied };

  const { error } = await supabase
    .from("deals")
    .update({ is_archived: archived })
    .in("id", ids)
    .eq("workspace_id", workspace.id);
  if (error) {
    if (error.code === "42703") {
      return { error: "L'archivage nécessite la migration de base de données 0006, pas encore appliquée." };
    }
    return { error: error.message };
  }

  revalidatePath("/crm/affaires");
  return { success: true, updated: ids.length };
}

export async function bulkDeleteDeals(ids: string[]) {
  if (ids.length === 0) return { error: "Sélection invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.deal.delete");
  if (denied) return { error: denied };

  let deleted = 0;
  let skipped = 0;
  for (const id of ids) {
    const { error } = await supabase.from("deals").delete().eq("id", id).eq("workspace_id", workspace.id);
    if (error) skipped++;
    else deleted++;
  }

  revalidatePath("/crm/affaires");
  return { success: true, deleted, skipped };
}

export type ImportDealRow = {
  name: string;
  stageName?: string;
  prospectEmail?: string;
  prospectFirstName?: string;
  prospectLastName?: string;
  prospectCompany?: string;
  amount?: string;
  currency?: string;
  probability?: string;
  priority?: string;
  estimatedCloseDate?: string;
  status?: string;
  source?: string;
  note?: string;
};

export async function importDeals(
  pipelineId: string,
  stages: { id: string; name: string }[],
  rows: ImportDealRow[]
) {
  if (!pipelineId || stages.length === 0) {
    return { error: "Pipeline ou étapes introuvables." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const validRows = rows.filter((r) => r.name?.trim());
  if (validRows.length === 0) {
    return { error: "Aucune ligne valide (nom de l'affaire requis)." };
  }

  // Résoudre les prospects par email, ou en créer de nouveaux à la volée.
  const emails = Array.from(
    new Set(
      validRows
        .map((r) => r.prospectEmail?.trim().toLowerCase())
        .filter((e): e is string => !!e)
    )
  );

  const existingByEmail = new Map<string, string>();
  if (emails.length > 0) {
    const { data: existingProspects } = await supabase
      .from("prospects")
      .select("id, email")
      .eq("workspace_id", workspace.id)
      .in("email", emails);
    for (const p of existingProspects ?? []) {
      if (p.email) existingByEmail.set(p.email.toLowerCase(), p.id);
    }
  }

  let created = 0;
  let skipped = 0;
  const positionByStage = new Map<string, number>();

  for (const stage of stages) {
    const { data } = await supabase
      .from("pipeline_stages")
      .select("position")
      .eq("id", stage.id)
      .eq("workspace_id", workspace.id)
      .single();
    positionByStage.set(stage.id, (data?.position ?? 0) + 1);
  }

  const dealsToInsert: Record<string, unknown>[] = [];

  for (const row of validRows) {
    const email = row.prospectEmail?.trim().toLowerCase();
    let prospectId = email ? existingByEmail.get(email) : undefined;

    if (!prospectId) {
      const firstName = row.prospectFirstName?.trim();
      const lastName = row.prospectLastName?.trim();
      if (firstName && lastName) {
        const { data: newProspect, error: newProspectError } = await supabase
          .from("prospects")
          .insert({
            first_name: firstName,
            last_name: lastName,
            company: row.prospectCompany?.trim() || null,
            email: email || null,
            owner_id: user.id,
            workspace_id: workspace.id,
          })
          .select("id")
          .single();
        if (newProspectError) {
          console.error("importDeals: échec création prospect", newProspectError);
        }
        if (newProspect) {
          prospectId = newProspect.id;
          if (email) existingByEmail.set(email, newProspect.id);
        }
      }
    }

    if (!prospectId) {
      skipped++;
      continue;
    }

    const matchedStage =
      stages.find(
        (s) => s.name.toLowerCase() === row.stageName?.trim().toLowerCase()
      ) ?? stages[0];
    const position = positionByStage.get(matchedStage.id) ?? 0;
    positionByStage.set(matchedStage.id, position + 1);

    const amountRaw = row.amount?.trim();
    const probabilityRaw = row.probability?.trim();

    dealsToInsert.push({
      name: row.name.trim(),
      prospect_id: prospectId,
      owner_id: user.id,
      stage_id: matchedStage.id,
      position,
      amount: amountRaw ? Number(amountRaw) : null,
      currency: row.currency?.trim() || "EUR",
      probability: probabilityRaw ? Number(probabilityRaw) : null,
      priority: row.priority?.trim() || "normal",
      source: row.source?.trim() || null,
      estimated_close_date: row.estimatedCloseDate?.trim() || null,
      status: row.status?.trim() || "open",
      // Import ciblant toujours le pipeline CRM (current_phase par défaut
      // "crm") : sans ce miroir, une ligne importée "Gagnée"/"Perdue" resterait
      // crm_status="open" (valeur par défaut colonne) et n'apparaîtrait jamais
      // dans l'Historique CRM qui filtre sur crm_status/crm_loss_reason.
      crm_status: row.status?.trim() || "open",
      note: row.note?.trim() || null,
      workspace_id: workspace.id,
    });
  }

  if (dealsToInsert.length === 0) {
    return {
      error:
        "Aucune affaire importée : chaque ligne doit avoir un email de prospect existant ou un prénom + nom pour en créer un nouveau.",
    };
  }

  let { data, error } = await supabase.from("deals").insert(dealsToInsert).select("id");

  if (error?.code === "42703") {
    ({ data, error } = await supabase
      .from("deals")
      .insert(dealsToInsert.map(stripExtendedDealFields))
      .select("id"));
  }

  if (error) return { error: error.message };
  created = data?.length ?? 0;

  revalidatePath("/crm/affaires");
  revalidatePath("/crm/prospects");
  return { success: true, imported: created, skipped: skipped + (rows.length - validRows.length) };
}

// Déplacement d'une affaire par glisser-déposer (pipelines CRM classiques,
// non verrouillées). Remplace un ancien appel Supabase direct côté
// navigateur qui n'appliquait aucune vérification de workspace — toute
// écriture doit passer par une Server Action (audit sécurité).
export async function moveDealPosition(dealId: string, stageId: string, position: number) {
  if (!dealId || !stageId) return { error: "Requête invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();

  if (!(await belongsToWorkspace(supabase, "pipeline_stages", stageId, workspace.id))) {
    return { error: "Étape introuvable." };
  }

  // Chemin réellement emprunté par le glisser-déposer du Kanban CRM Affaires
  // (distinct de moveDealStage, dédiée au Kanban Ventes) — état "avant"
  // nécessaire pour savoir si l'étape a réellement changé (pas juste un
  // réordonnancement dans la même colonne) et pour l'Audit Log.
  const { data: before } = await supabase
    .from("deals")
    .select("name, stage_id, pipeline_stages!deals_stage_id_fkey(name)")
    .eq("id", dealId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();

  const { error } = await supabase
    .from("deals")
    .update({ stage_id: stageId, position })
    .eq("id", dealId)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  // Mutation métier déjà confirmée réussie ci-dessus (error vérifié) — jamais
  // l'inverse (§40 du brief Audit Log). Aucun événement si la carte a juste
  // été réordonnée dans la même colonne (stage_id inchangé).
  if (before && before.stage_id !== stageId) {
    const { data: newStage } = await supabase.from("pipeline_stages").select("name").eq("id", stageId).eq("workspace_id", workspace.id).maybeSingle();
    await logAudit(supabase, {
      workspaceId: workspace.id,
      actor: { type: "user", userId: user.id },
      action: "crm.deal.stage_changed",
      module: "crm",
      entityType: "deal",
      entityId: dealId,
      entityLabel: before.name ?? dealId,
      changes: [{ field: "stage", oldValue: extractStageName(before.pipeline_stages), newValue: newStage?.name ?? null }],
      source: "web",
    });
  }

  revalidatePath("/crm/affaires");
  return { success: true };
}
