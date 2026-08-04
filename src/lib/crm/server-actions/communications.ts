"use server";

import { revalidatePath } from "next/cache";
import { requireActiveWorkspace } from "@/lib/workspace/session";

function revalidateAll() {
  revalidatePath("/crm/affaires");
  revalidatePath("/crm/prospects");
}

export async function associateEmailWithDeal(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dealId = String(formData.get("dealId") ?? "") || null;
  if (!id) return { error: "E-mail invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();

  if (dealId) {
    const { data } = await supabase
      .from("deals")
      .select("id")
      .eq("id", dealId)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!data) return { error: "Affaire introuvable." };
  }

  const { error } = await supabase
    .from("communication_emails")
    .update({ deal_id: dealId, deal_association_status: dealId ? "manual" : null })
    .eq("id", id)
    .eq("workspace_id", workspace.id);

  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function associateMeetingWithDeal(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const dealId = String(formData.get("dealId") ?? "") || null;
  if (!id) return { error: "Réunion invalide." };

  const { supabase, workspace } = await requireActiveWorkspace();

  if (dealId) {
    const { data } = await supabase
      .from("deals")
      .select("id")
      .eq("id", dealId)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!data) return { error: "Affaire introuvable." };
  }

  const { error } = await supabase
    .from("communication_meetings")
    .update({ deal_id: dealId, deal_association_status: dealId ? "manual" : null })
    .eq("id", id)
    .eq("workspace_id", workspace.id);

  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}
