"use server";

import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { requirePermission } from "@/lib/permissions/service";
import { isMissingTableError } from "@/lib/supabase/errors";

const MAX_NAME_LENGTH = 60;

function normalizeName(name: string) {
  return name.trim().toLowerCase();
}

async function findDuplicate(
  supabase: Awaited<ReturnType<typeof requireActiveWorkspace>>["supabase"],
  workspaceId: string,
  name: string,
  excludeId?: string
) {
  const { data } = await supabase.from("sources").select("id, name").eq("workspace_id", workspaceId);
  const normalized = normalizeName(name);
  return (data ?? []).find(
    (s: { id: string; name: string }) => s.id !== excludeId && normalizeName(s.name) === normalized
  );
}

export async function createSource(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;

  if (!name) return { error: "Le nom de la source est requis." };
  if (name.length > MAX_NAME_LENGTH) {
    return { error: `Le nom ne doit pas dépasser ${MAX_NAME_LENGTH} caractères.` };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.source.manage");
  if (denied) return { error: denied };

  const duplicate = await findDuplicate(supabase, workspace.id, name);
  if (duplicate) {
    return { error: `Une source « ${duplicate.name} » existe déjà.` };
  }

  const { data: maxPos } = await supabase
    .from("sources")
    .select("position")
    .eq("workspace_id", workspace.id)
    .order("position", { ascending: false })
    .limit(1);
  const position = (maxPos?.[0]?.position ?? -1) + 1;

  const { error } = await supabase.from("sources").insert({
    name,
    description,
    position,
    created_by: user.id,
    workspace_id: workspace.id,
  });

  if (error) {
    if (isMissingTableError(error.code)) {
      return { error: "La gestion des sources nécessite la migration de base de données 0007." };
    }
    if (error.code === "23505") return { error: `Une source « ${name} » existe déjà.` };
    return { error: error.message };
  }

  revalidatePath("/ventes/sources");
  revalidatePath("/ventes/statistiques");
  return { success: true };
}

export async function updateSource(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  if (!id || !name) return { error: "Nom invalide." };
  if (name.length > MAX_NAME_LENGTH) {
    return { error: `Le nom ne doit pas dépasser ${MAX_NAME_LENGTH} caractères.` };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.source.manage");
  if (denied) return { error: denied };

  const duplicate = await findDuplicate(supabase, workspace.id, name, id);
  if (duplicate) {
    return { error: `Une source « ${duplicate.name} » existe déjà.` };
  }

  const { error } = await supabase
    .from("sources")
    .update({ name, description })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/ventes/sources");
  revalidatePath("/ventes/statistiques");
  return { success: true };
}

export async function setSourceActive(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const active = formData.get("active") !== "false";
  if (!id) return { error: "Source invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.source.manage");
  if (denied) return { error: denied };
  // Archiver ne modifie jamais les affaires déjà rattachées : elles conservent
  // leur source, y compris archivée — seule la proposition aux nouvelles affaires change.
  const { error } = await supabase
    .from("sources")
    .update({ is_active: active })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/ventes/sources");
  revalidatePath("/ventes/statistiques");
  return { success: true };
}

export async function reorderSources(orderedIds: string[]) {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.source.manage");
  if (denied) return { error: denied };

  await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from("sources").update({ position: index }).eq("id", id).eq("workspace_id", workspace.id)
    )
  );
  revalidatePath("/ventes/sources");
  return { success: true };
}

export async function deleteSource(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Source invalide." };

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.source.manage");
  if (denied) return { error: denied };

  const { count } = await supabase
    .from("deals")
    .select("id", { count: "exact", head: true })
    .eq("source_id", id)
    .eq("workspace_id", workspace.id);

  if (count && count > 0) {
    return {
      error: `Cette source est utilisée par ${count} affaire${count > 1 ? "s" : ""}. Tu dois la remplacer ou l'archiver avant de pouvoir la supprimer.`,
    };
  }

  const { error } = await supabase.from("sources").delete().eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidatePath("/ventes/sources");
  return { success: true };
}

export async function mergeSources(formData: FormData) {
  const sourceId = String(formData.get("sourceId") ?? "");
  const targetId = String(formData.get("targetId") ?? "");
  if (!sourceId || !targetId || sourceId === targetId) {
    return { error: "Sélectionne une source principale différente de la source à fusionner." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  const denied = await requirePermission(supabase, workspace.id, user.id, "crm.source.manage");
  if (denied) return { error: denied };

  const { data: target } = await supabase
    .from("sources")
    .select("name")
    .eq("id", targetId)
    .eq("workspace_id", workspace.id)
    .single();
  if (!target) return { error: "Source principale introuvable." };

  const { error: updateError } = await supabase
    .from("deals")
    .update({ source_id: targetId, source: target.name })
    .eq("source_id", sourceId)
    .eq("workspace_id", workspace.id);
  if (updateError) return { error: updateError.message };

  const { error: archiveError } = await supabase
    .from("sources")
    .update({ is_active: false })
    .eq("id", sourceId)
    .eq("workspace_id", workspace.id);
  if (archiveError) return { error: archiveError.message };

  revalidatePath("/ventes/sources");
  revalidatePath("/ventes/statistiques");
  return { success: true };
}
