"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { logActivity } from "@/lib/crm/activity";

function revalidateAll() {
  revalidatePath("/crm/affaires");
  revalidatePath("/crm/prospects");
  revalidatePath("/mon-travail/commercial");
}

// Vérifie que l'entité (affaire ou prospect) appartient bien au workspace actif
// avant toute écriture — un entity_id ne doit jamais être pris pour argent
// comptant simplement parce qu'il est présent dans le formulaire.
async function entityBelongsToWorkspace(
  supabase: SupabaseClient,
  entityType: string,
  entityId: string,
  workspaceId: string
) {
  const table = entityType === "deal" ? "deals" : "prospects";
  const { data } = await supabase
    .from(table)
    .select("id")
    .eq("id", entityId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return Boolean(data);
}

export async function createNote(formData: FormData) {
  const entityType = String(formData.get("entityType") ?? "");
  const entityId = String(formData.get("entityId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!entityType || !entityId || !content) {
    return { error: "Le contenu de la note est requis." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  if (!(await entityBelongsToWorkspace(supabase, entityType, entityId, workspace.id))) {
    return { error: "Entité introuvable." };
  }

  const { error } = await supabase.from("notes").insert({
    entity_type: entityType,
    entity_id: entityId,
    author_id: user.id,
    content,
    workspace_id: workspace.id,
  });

  if (error) return { error: error.message };

  await logActivity(supabase, {
    entityType: entityType as "deal" | "prospect",
    entityId,
    actorId: user.id,
    type: "note_added",
    payload: {},
  });

  revalidateAll();
  return { success: true };
}

export async function updateNote(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  if (!id || !content) return { error: "Le contenu de la note est requis." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("notes")
    .update({ content })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function togglePinNote(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const pinned = formData.get("pinned") === "true";
  if (!id) return { error: "Note invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("notes")
    .update({ pinned: !pinned })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function deleteNote(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Note invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("notes")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
