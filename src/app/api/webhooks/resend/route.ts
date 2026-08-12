import { Webhook } from "svix";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { decryptSecret } from "@/lib/integrations/secrets";
import { ResendEmailAdapter } from "@/lib/email/adapters/resend";
import { matchProspectByEmail } from "@/lib/email/matching";
import { extractReferencedMessageId, findThreadIdByReferencedMessageId } from "@/lib/email/threading";

export const runtime = "nodejs";

const adapter = new ResendEmailAdapter();

type ResendWebhookEvent = {
  type: string;
  created_at: string;
  data: { email_id?: string };
};

function extractDomain(address: string): string {
  return address.split("@")[1]?.toLowerCase() ?? "";
}

/**
 * Réagit à `email.received` — vérifie la signature Svix (jamais un webhook
 * non signé), résout le workspace via le domaine de l'adresse destinataire,
 * récupère le contenu complet (le webhook lui-même ne fournit que des
 * métadonnées), matche le prospect (sans jamais en créer un), résout le
 * thread, puis upsert de façon idempotente — même pattern que
 * webhooks/qonto/route.ts.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "RESEND_WEBHOOK_SECRET non configuré." }, { status: 500 });

  let event: ResendWebhookEvent;
  try {
    const wh = new Webhook(secret);
    event = wh.verify(rawBody, {
      "svix-id": request.headers.get("svix-id") ?? "",
      "svix-timestamp": request.headers.get("svix-timestamp") ?? "",
      "svix-signature": request.headers.get("svix-signature") ?? "",
    }) as ResendWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Signature invalide." }, { status: 401 });
  }

  const supabase = createServiceClient();

  if (event.type !== "email.received" || !event.data.email_id) {
    return NextResponse.json({ received: true, handled: false });
  }
  const emailId = event.data.email_id;

  // Déduplication précoce — Resend garantit "au moins une fois", pas
  // "exactement une fois" (§ leur propre documentation) : un rejeu du même
  // webhook ne doit jamais recréer la ligne.
  const { data: existing } = await supabase.from("communication_emails").select("id").eq("source", "resend").eq("external_id", emailId).maybeSingle();
  if (existing) {
    return NextResponse.json({ received: true, duplicate: true });
  }

  // On ne connaît le workspace qu'après avoir lu le destinataire — il faut
  // donc d'abord trouver QUELLE connexion appeler. On boucle sur les
  // domaines vérifiés jusqu'à trouver celui qui correspond, car on ne sait
  // pas encore quelle adresse a reçu ce message.
  const { data: domains } = await supabase
    .from("email_domains")
    .select("id, domain, workspace_id, workspace_integration_id")
    .eq("status", "verified");

  if (!domains || domains.length === 0) {
    return NextResponse.json({ received: true, matched: false, reason: "no_verified_domain" });
  }

  // La seule information disponible avant le GET détaillé est l'email_id —
  // on tente avec la première connexion active pour récupérer le contenu
  // (l'API Resend n'exige pas que la clé appartienne à la même "boîte",
  // seulement au même compte Resend émetteur du webhook), puis on
  // détermine le vrai workspace via l'adresse `to` une fois le contenu lu.
  const { data: firstIntegration } = await supabase
    .from("workspace_integrations")
    .select("id, credentials_reference")
    .eq("id", domains[0].workspace_integration_id)
    .maybeSingle();
  if (!firstIntegration?.credentials_reference) {
    return NextResponse.json({ received: true, matched: false, reason: "not_connected" });
  }
  const { data: secretRow } = await supabase
    .from("integration_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("id", firstIntegration.credentials_reference)
    .maybeSingle();
  if (!secretRow) return NextResponse.json({ received: true, matched: false, reason: "no_secret" });

  const apiKey = decryptSecret({ encryptedValue: secretRow.encrypted_value, iv: secretRow.iv, authTag: secretRow.auth_tag });
  const fetched = await adapter.getReceivedEmail(apiKey, emailId);
  if (!fetched.ok) {
    await supabase.from("integration_logs").insert({
      workspace_id: domains[0].workspace_id,
      workspace_integration_id: domains[0].workspace_integration_id,
      level: "error",
      event_type: "email_received_fetch_failed",
      message: fetched.message,
    });
    return NextResponse.json({ received: true, matched: false, error: fetched.message }, { status: 200 });
  }

  const recipientAddress = fetched.result.to[0] ?? "";
  const recipientDomain = extractDomain(recipientAddress);
  const domainRow = domains.find((d) => d.domain.toLowerCase() === recipientDomain);
  if (!domainRow) {
    return NextResponse.json({ received: true, matched: false, reason: "domain_not_found" });
  }
  const workspaceId = domainRow.workspace_id as string;

  const prospectMatch = await matchProspectByEmail(supabase, workspaceId, fetched.result.from);

  const referencedId = extractReferencedMessageId(fetched.result.headers["in-reply-to"] ?? fetched.result.headers["In-Reply-To"] ?? fetched.result.headers["references"]);
  const existingThreadId = referencedId ? await findThreadIdByReferencedMessageId(supabase, workspaceId, referencedId) : null;

  const { error: insertError } = await supabase.from("communication_emails").upsert(
    {
      workspace_id: workspaceId,
      source: "resend",
      external_id: emailId,
      sync_status: "synced",
      synced_at: new Date().toISOString(),
      direction: "inbound",
      from_address: fetched.result.from,
      to_addresses: fetched.result.to,
      cc_addresses: fetched.result.cc,
      subject: fetched.result.subject,
      preview: (fetched.result.text ?? fetched.result.html ?? "").slice(0, 200),
      body: fetched.result.text ?? fetched.result.html ?? null,
      has_attachments: fetched.result.attachments.length > 0,
      attachments: fetched.result.attachments,
      thread_id: existingThreadId ?? emailId,
      message_id: fetched.result.messageId,
      sent_at: fetched.result.createdAt,
      prospect_id: prospectMatch?.prospectId ?? null,
      deal_id: null,
      deal_association_status: null,
    },
    { onConflict: "source,external_id" }
  );

  await supabase.from("integration_logs").insert({
    workspace_id: workspaceId,
    workspace_integration_id: domainRow.workspace_integration_id,
    level: insertError ? "error" : "info",
    event_type: insertError ? "email_received_store_failed" : "email_received",
    message: insertError ? insertError.message : `E-mail reçu de ${fetched.result.from}${prospectMatch ? " — rattaché à un prospect existant." : " — aucune correspondance CRM."}`,
  });

  return NextResponse.json({ received: true, matched: true, prospectMatched: Boolean(prospectMatch) });
}
