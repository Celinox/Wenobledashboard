"use server";

import { revalidatePath } from "next/cache";
import { requireEmailManager } from "./permissions";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import type { EmailTemplate } from "./templates";

function revalidateAll() {
  revalidatePath("/parametres/email/modeles");
}

export async function createEmailTemplate(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!name || !subject || !body) return { error: "Nom, objet et corps sont requis." };

  const { supabase, user, workspace } = await requireEmailManager();
  const { error } = await supabase.from("email_templates").insert({
    workspace_id: workspace.id,
    name,
    subject,
    body,
    created_by_user_id: user.id,
  });
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function updateEmailTemplate(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!id || !name || !subject || !body) return { error: "Nom, objet et corps sont requis." };

  const { supabase, workspace } = await requireEmailManager();
  const { error } = await supabase
    .from("email_templates")
    .update({ name, subject, body })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

export async function deleteEmailTemplate(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Modèle invalide." };

  const { supabase, workspace } = await requireEmailManager();
  const { error } = await supabase.from("email_templates").delete().eq("id", id).eq("workspace_id", workspace.id);
  if (error) return { error: error.message };

  revalidateAll();
  return { success: true };
}

// Lecture seule, ouverte à tout le workspace (pas seulement owner/admin) —
// composer un e-mail depuis une Affaire doit pouvoir utiliser un modèle
// existant, sans avoir les droits de gestion de la connexion e-mail.
export async function getEmailTemplatesForWorkspace(): Promise<EmailTemplate[]> {
  const { supabase, workspace } = await requireActiveWorkspace();
  const { data, error } = await supabase
    .from("email_templates")
    .select("*")
    .eq("workspace_id", workspace.id)
    .order("name", { ascending: true });
  if (error) return [];
  return (data ?? []) as unknown as EmailTemplate[];
}
