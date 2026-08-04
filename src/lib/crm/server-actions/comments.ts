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

export async function createComment(formData: FormData) {
  const entityType = String(formData.get("entityType") ?? "");
  const entityId = String(formData.get("entityId") ?? "");
  const content = String(formData.get("content") ?? "").trim();
  const mentionedRaw = String(formData.get("mentionedUserIds") ?? "");
  const mentionedUserIds = mentionedRaw ? mentionedRaw.split(",").filter(Boolean) : [];

  if (!entityType || !entityId || !content) {
    return { error: "Le commentaire ne peut pas être vide." };
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();
  if (!(await entityBelongsToWorkspace(supabase, entityType, entityId, workspace.id))) {
    return { error: "Entité introuvable." };
  }

  const { error } = await supabase.from("comments").insert({
    entity_type: entityType,
    entity_id: entityId,
    author_id: user.id,
    content,
    mentioned_user_ids: mentionedUserIds,
    workspace_id: workspace.id,
  });

  if (error) return { error: error.message };

  await logActivity(supabase, {
    entityType: entityType as "deal" | "prospect",
    entityId,
    actorId: user.id,
    type: "comment_added",
    payload: { mentioned_user_ids: mentionedUserIds },
  });

  revalidateAll();
  return { success: true };
}

export async function deleteComment(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Commentaire invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();
  const { error } = await supabase
    .from("comments")
    .delete()
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
