import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { syncQontoForConnection } from "@/lib/qonto/sync";
import { revalidateAllFinancePaths } from "@/lib/finance/finance-engine";

export const runtime = "nodejs";

// Vérifie la signature Qonto (HMAC-SHA256 du corps brut avec le secret de
// webhook) avant tout traitement — jamais faire confiance à un webhook non signé.
function verifySignature(rawBody: string, signatureHeader: string | null): boolean {
  const secret = process.env.QONTO_WEBHOOK_SECRET;
  if (!secret || !signatureHeader) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected, "hex");
  const receivedBuf = Buffer.from(signatureHeader, "hex");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return timingSafeEqual(expectedBuf, receivedBuf);
}

/**
 * Réagit aux transactions Qonto créées/modifiées en déclenchant une vraie
 * synchronisation incrémentale, plutôt que de dépendre uniquement du bouton
 * "Synchroniser maintenant" — le rapprochement automatique fin (facture,
 * échéance) reste une phase suivante ("Centre des encaissements") ; ce
 * endpoint se limite à garder les transactions à jour rapidement.
 * Idempotence : chaque appel réutilise l'upsert par (workspace_id, source,
 * external_transaction_id) de syncQontoForConnection — rejouer le même
 * webhook plusieurs fois ne crée jamais de doublon.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-qonto-signature");

  if (!verifySignature(rawBody, signature)) {
    return NextResponse.json({ error: "Signature invalide." }, { status: 401 });
  }

  let payload: { id?: string; event?: string; organization_id?: string };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }

  const supabase = createServiceClient();

  if (!payload.organization_id) {
    return NextResponse.json({ error: "organization_id manquant dans le webhook." }, { status: 400 });
  }

  // Une connexion Qonto est identifiée sans ambiguïté par l'organization_id
  // stocké à la connexion (cf. storeQontoTokens) — jamais par un nom ou une
  // recherche approximative parmi toutes les connexions.
  const { data: connection } = await supabase
    .from("workspace_integrations")
    .select("id, workspace_id")
    .eq("external_account_id", payload.organization_id)
    .eq("status", "connected")
    .is("deleted_at", null)
    .maybeSingle();

  if (!connection) {
    // Organisation Qonto inconnue de Wenoble — on journalise sans échouer
    // (Qonto retente les webhooks en échec, ce n'en est pas un).
    return NextResponse.json({ received: true, matched: false });
  }

  await supabase.from("integration_logs").insert({
    workspace_id: connection.workspace_id,
    workspace_integration_id: connection.id,
    level: "info",
    event_type: `qonto_webhook_${payload.event ?? "unknown"}`,
    message: "Webhook Qonto reçu — synchronisation déclenchée.",
    metadata: { event_id: payload.id ?? null },
  });

  const result = await syncQontoForConnection(supabase, connection.workspace_id, connection.id);
  if ("error" in result) {
    return NextResponse.json({ received: true, matched: true, syncError: result.error }, { status: 200 });
  }

  revalidateAllFinancePaths();
  return NextResponse.json({ received: true, matched: true });
}
