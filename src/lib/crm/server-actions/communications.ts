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

  const { data, error } = await supabase
    .from("communication_emails")
    .update({ deal_id: dealId, deal_association_status: dealId ? "manual" : null })
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .select("id");

  if (error) return { error: error.message };
  // Un update Supabase qui ne matche aucune ligne renvoie error: null — il
  // faut vérifier explicitement qu'une ligne a bien été modifiée, sinon
  // l'échec est totalement silencieux côté client (bug réel corrigé : cas
  // d'un e-mail dont le workspace_id était mal renseigné à l'écriture).
  if (!data || data.length === 0) return { error: "E-mail introuvable ou déjà à jour ailleurs." };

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

  const { data, error } = await supabase
    .from("communication_meetings")
    .update({ deal_id: dealId, deal_association_status: dealId ? "manual" : null })
    .eq("id", id)
    .eq("workspace_id", workspace.id)
    .select("id");

  if (error) return { error: error.message };
  // Cause racine du bug "l'association ne persiste pas" : un update Supabase
  // qui ne matche aucune ligne (ex : workspace_id NULL côté ligne ciblée)
  // renvoie error: null — sans cette vérification explicite, l'échec est
  // invisible côté client (toast de succès affiché, rien n'a changé en base).
  if (!data || data.length === 0) return { error: "Réunion introuvable ou déjà à jour ailleurs." };

  revalidateAll();
  return { success: true };
}
