"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { decryptSecret } from "@/lib/integrations/secrets";
import { ResendEmailAdapter } from "./adapters/resend";
import { buildMessageId } from "./threading";
import { resolveTemplateVariables, type TemplateVariableContext } from "./templates";
import { getSendableEmailSenders, type SendableEmailSender } from "./queries";

const adapter = new ResendEmailAdapter();

// Utilisé par le composeur (client) pour lister les adresses d'envoi
// réellement utilisables — jamais les 5597 prospects ou toute autre donnée
// hors-sujet, juste ce dont ce formulaire a besoin.
export async function getSendableSendersAction(): Promise<SendableEmailSender[]> {
  const { supabase, workspace } = await requireActiveWorkspace();
  return getSendableEmailSenders(supabase, workspace.id);
}

function revalidateHistory() {
  revalidatePath("/crm/prospects");
  revalidatePath("/crm/affaires");
  revalidatePath("/ventes");
}

async function log(
  supabase: SupabaseClient,
  params: { workspaceId: string; workspaceIntegrationId?: string | null; level: "info" | "warning" | "error"; eventType: string; message: string; userId: string | null }
) {
  await supabase.from("integration_logs").insert({
    workspace_id: params.workspaceId,
    workspace_integration_id: params.workspaceIntegrationId ?? null,
    level: params.level,
    event_type: params.eventType,
    message: params.message,
    created_by_user_id: params.userId,
  });
}

function splitAddresses(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(/[,;\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

/**
 * Envoi réel depuis une fiche Prospect/Affaire (CRM ou Vente — même
 * composant, même logique, pas de divergence par pipeline). Bloque tant
 * qu'une variable de modèle utilisée n'est pas résolue (§22) : vérifié ici,
 * pas seulement côté UI.
 */
export async function sendCommercialEmail(formData: FormData) {
  const senderId = String(formData.get("senderId") ?? "");
  const to = splitAddresses(formData.get("to"));
  const cc = splitAddresses(formData.get("cc"));
  const bcc = splitAddresses(formData.get("bcc"));
  const subjectRaw = String(formData.get("subject") ?? "").trim();
  const bodyRaw = String(formData.get("body") ?? "").trim();
  const prospectId = String(formData.get("prospectId") ?? "") || null;
  const dealId = String(formData.get("dealId") ?? "") || null;
  const replyThreadId = String(formData.get("replyThreadId") ?? "") || null;

  if (!senderId || to.length === 0 || !subjectRaw || !bodyRaw) {
    return { error: "Destinataire, objet et message sont requis." };
  }

  // Variables de template non résolues : le composeur les a déjà signalées,
  // mais on refuse quand même l'envoi ici si un placeholder subsiste — la
  // vérification serveur ne dépend jamais uniquement de l'UI.
  const contextRaw = formData.get("templateContext");
  if (contextRaw) {
    const context = JSON.parse(String(contextRaw)) as TemplateVariableContext;
    const resolved = resolveTemplateVariables({ subject: subjectRaw, body: bodyRaw }, context);
    if (resolved.missingVariables.length > 0) {
      return { error: `Variable(s) non résolue(s) : ${resolved.missingVariables.map((v) => `{{${v}}}`).join(", ")}` };
    }
  }

  const { supabase, user, workspace } = await requireActiveWorkspace();

  const { data: sender } = await supabase
    .from("email_senders")
    .select("id, local_part, display_name, email_domain:email_domains!inner(id, domain, status, workspace_id, workspace_integration_id)")
    .eq("id", senderId)
    .maybeSingle();
  const emailDomain = sender ? (Array.isArray(sender.email_domain) ? sender.email_domain[0] : sender.email_domain) : null;
  if (!sender || !emailDomain || emailDomain.workspace_id !== workspace.id) {
    return { error: "Adresse d'envoi introuvable." };
  }
  if (emailDomain.status !== "verified") {
    return { error: "Le domaine de cette adresse n'est plus vérifié." };
  }

  const { data: integration } = await supabase
    .from("workspace_integrations")
    .select("id, credentials_reference, status")
    .eq("id", emailDomain.workspace_integration_id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!integration || integration.status !== "connected" || !integration.credentials_reference) {
    return { error: "La connexion Resend n'est pas active — reconnecte-la dans Paramètres > E-mail." };
  }

  const { data: secretRow } = await supabase
    .from("integration_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("id", integration.credentials_reference)
    .maybeSingle();
  if (!secretRow) return { error: "Clé API introuvable — reconnecte Resend." };
  const apiKey = decryptSecret({ encryptedValue: secretRow.encrypted_value, iv: secretRow.iv, authTag: secretRow.auth_tag });

  const fromAddress = `${sender.local_part}@${emailDomain.domain}`;
  const from = sender.display_name ? `${sender.display_name} <${fromAddress}>` : fromAddress;

  const messageId = buildMessageId(emailDomain.domain);
  const headers: Record<string, string> = { "Message-ID": messageId };
  let threadId = messageId;

  if (replyThreadId) {
    const { data: parent } = await supabase
      .from("communication_emails")
      .select("id, thread_id, message_id")
      .eq("workspace_id", workspace.id)
      .eq("thread_id", replyThreadId)
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (parent) {
      threadId = (parent.thread_id as string | null) ?? (parent.id as string);
      if (parent.message_id) {
        headers["In-Reply-To"] = parent.message_id as string;
        headers.References = parent.message_id as string;
      }
    }
  }

  const sendResult = await adapter.sendEmail(apiKey, {
    from,
    to,
    cc: cc.length > 0 ? cc : undefined,
    bcc: bcc.length > 0 ? bcc : undefined,
    subject: subjectRaw,
    html: bodyRaw.replace(/\n/g, "<br />"),
    text: bodyRaw,
    headers,
  });

  if (!sendResult.ok) {
    await log(supabase, {
      workspaceId: workspace.id,
      workspaceIntegrationId: integration.id,
      level: "error",
      eventType: "email_send_failed",
      message: sendResult.message,
      userId: user.id,
    });
    return { error: sendResult.message };
  }

  const { error } = await supabase.from("communication_emails").insert({
    workspace_id: workspace.id,
    source: "resend",
    external_id: sendResult.id,
    sync_status: "synced",
    synced_at: new Date().toISOString(),
    direction: "outbound",
    from_name: sender.display_name,
    from_address: fromAddress,
    to_addresses: to,
    cc_addresses: cc,
    subject: subjectRaw,
    preview: bodyRaw.slice(0, 200),
    body: bodyRaw,
    has_attachments: false,
    attachments: [],
    thread_id: threadId,
    message_id: messageId,
    sent_at: new Date().toISOString(),
    prospect_id: prospectId,
    deal_id: dealId,
    deal_association_status: dealId ? "manual" : null,
  });
  if (error) return { error: error.message };

  await log(supabase, {
    workspaceId: workspace.id,
    workspaceIntegrationId: integration.id,
    level: "info",
    eventType: "email_sent",
    message: `E-mail envoyé à ${to.join(", ")}.`,
    userId: user.id,
  });

  revalidateHistory();
  return { success: true, externalId: sendResult.id };
}
