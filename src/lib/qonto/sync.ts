// Cœur de la synchronisation Qonto — PAS de "use server" ici : ce module est
// appelé aussi bien depuis une Server Action (bouton "Synchroniser
// maintenant", session utilisateur) que depuis le endpoint webhook (aucune
// session, client service_role), donc il doit rester une fonction normale
// prenant son client Supabase en paramètre plutôt qu'un Server Action lié à
// requireActiveWorkspace().
import type { SupabaseClient } from "@supabase/supabase-js";
import { encryptSecret, decryptSecret } from "@/lib/integrations/secrets";
import { refreshQontoAccessToken } from "./oauth";
import { fetchQontoAccounts, fetchQontoTransactions } from "./client";
import { buildQontoAuthHeader, normalizeQontoCredential } from "./credentials";
import { applySuggestionToNewTransaction } from "@/lib/finance/classification";
import { refreshPeriodSyncQuality, assertPeriodEditable } from "@/lib/finance/periods";
import { reconcileExpenseWithTransaction } from "@/lib/finance/reconciliation";

/**
 * Renvoie l'en-tête Authorization à utiliser pour cette connexion — rafraîchi
 * si besoin pour une connexion OAuth, renvoyé tel quel pour une clé API
 * classique (elle n'expire jamais côté Qonto). Jamais exposé au client.
 */
async function getQontoAuthHeader(supabase: SupabaseClient, workspaceIntegrationId: string): Promise<string> {
  const { data: secret } = await supabase
    .from("integration_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("workspace_integration_id", workspaceIntegrationId)
    .maybeSingle();
  if (!secret) throw new Error("Connexion Qonto non configurée.");

  const credential = normalizeQontoCredential(
    JSON.parse(decryptSecret({ encryptedValue: secret.encrypted_value, iv: secret.iv, authTag: secret.auth_tag }))
  );

  if (credential.mode === "api_key") return buildQontoAuthHeader(credential);

  const stillValid = new Date(credential.expiresAt).getTime() > Date.now() + 60_000;
  if (stillValid) return buildQontoAuthHeader(credential);
  if (!credential.refreshToken) throw new Error("Session Qonto expirée — reconnecte le compte.");

  const refreshed = await refreshQontoAccessToken(credential.refreshToken);
  const nextCredential = { ...credential, accessToken: refreshed.accessToken, expiresAt: refreshed.expiresAt };
  const encrypted = encryptSecret(JSON.stringify(nextCredential));
  await supabase
    .from("integration_secrets")
    .update({ encrypted_value: encrypted.encryptedValue, iv: encrypted.iv, auth_tag: encrypted.authTag })
    .eq("workspace_integration_id", workspaceIntegrationId);

  return buildQontoAuthHeader(nextCredential);
}

export type QontoSyncResult = { success: true; fetched: number; created: number; known: number } | { error: string };

// Fenêtre par défaut du bouton "Synchroniser maintenant" (sans plage
// explicite) — entièrement paginée désormais, donc plus fiable que
// l'ancien plafond fixe de 100 transactions même sans borne précise.
const DEFAULT_SYNC_WINDOW_DAYS = 90;

/**
 * Synchronise comptes + transactions pour une plage de dates donnée (bornes
 * `settled_at`, ISO 8601) — pagine réellement jusqu'à épuisement (cf.
 * `fetchQontoTransactions`). Sans `range`, synchronise les
 * DEFAULT_SYNC_WINDOW_DAYS derniers jours, entièrement paginés.
 */
export async function syncQontoForConnection(
  supabase: SupabaseClient,
  workspaceId: string,
  connectionId: string,
  range?: { from: Date; to: Date }
): Promise<QontoSyncResult> {
  const effectiveRange = range ?? { from: new Date(Date.now() - DEFAULT_SYNC_WINDOW_DAYS * 24 * 60 * 60 * 1000), to: new Date() };
  const settledAtFrom = effectiveRange.from.toISOString();
  const settledAtTo = effectiveRange.to.toISOString();

  let fetched = 0;
  let created = 0;
  let known = 0;

  try {
    const authHeader = await getQontoAuthHeader(supabase, connectionId);
    const accounts = await fetchQontoAccounts(authHeader);

    for (const account of accounts) {
      await supabase.from("finance_bank_accounts").upsert(
        {
          workspace_id: workspaceId,
          workspace_integration_id: connectionId,
          name: account.name,
          iban_last4: account.iban?.slice(-4) ?? null,
          currency: account.currency,
          external_account_id: account.id,
          current_balance: account.balance,
          balance_synced_at: new Date().toISOString(),
        },
        { onConflict: "workspace_id,external_account_id" }
      );

      const transactions = await fetchQontoTransactions(authHeader, account.id, { settledAtFrom, settledAtTo });
      fetched += transactions.length;
      for (const tx of transactions) {
        const { data: existing } = await supabase
          .from("finance_transactions")
          .select("id, occurred_at")
          .eq("workspace_id", workspaceId)
          .eq("source", "qonto")
          .eq("external_transaction_id", tx.id)
          .maybeSingle();
        if (existing) known += 1;
        else created += 1;

        // Un mois validé est figé — une resynchro ne doit jamais écraser
        // silencieusement amount/direction/date d'une transaction déjà
        // clôturée (cf. finance_period_snapshots). On saute l'upsert pour
        // cette transaction, avec un avertissement, plutôt que de casser
        // tout le lot de synchronisation.
        if (existing) {
          try {
            await assertPeriodEditable(supabase, workspaceId, existing.occurred_at as string);
          } catch {
            console.warn(`[qonto/sync] Transaction ${tx.id} appartient à un mois clôturé — resynchro ignorée pour cette transaction.`);
            continue;
          }
        }

        const { data: bankAccount } = await supabase.from("finance_bank_accounts").select("id").eq("workspace_id", workspaceId).eq("external_account_id", account.id).maybeSingle();
        // La classification (category_id/charge_type/needs_review) n'est
        // volontairement PAS dans ce payload : sur un conflit (transaction
        // déjà synchronisée et déjà classée), l'upsert ne touche que les
        // colonnes listées ici — la classification existante n'est jamais
        // écrasée par une resynchronisation.
        const { data: upserted } = await supabase
          .from("finance_transactions")
          .upsert(
            {
              workspace_id: workspaceId,
              bank_account_id: bankAccount?.id ?? null,
              source: "qonto",
              external_transaction_id: tx.id,
              direction: tx.side === "credit" ? "credit" : "debit",
              amount: tx.amount,
              currency: tx.currency,
              occurred_at: tx.settled_at ?? tx.emitted_at,
              settled_at: tx.settled_at ?? null,
              counterparty_name: tx.label,
              label: tx.note ?? tx.label,
              vat_amount: tx.vat_amount ?? null,
              attachment_status: tx.attachment_ids && tx.attachment_ids.length > 0 ? "present" : "missing",
            },
            { onConflict: "workspace_id,source,external_transaction_id" }
          )
          .select("id, classification_source")
          .single();

        // Seule une transaction jamais encore traitée (classification_source
        // par défaut "none") déclenche une suggestion — jamais une déjà
        // classée ou déjà ignorée, sinon une resynchro écraserait un choix
        // humain ou une suggestion déjà rejetée.
        if (upserted && upserted.classification_source === "none") {
          await applySuggestionToNewTransaction(supabase, workspaceId, upserted.id as string, tx.label);
        }

        // Rapprochement Prévu → Réel : seulement pour les nouvelles
        // transactions débitrices (une échéance attendue est toujours une
        // charge, jamais un encaissement) — jamais recompté ensuite dans le
        // prévisionnel 13 semaines une fois réconcilié.
        if (upserted && !existing && tx.side !== "credit") {
          await reconcileExpenseWithTransaction(supabase, workspaceId, {
            id: upserted.id as string,
            counterpartyName: tx.label ?? "",
            amount: Number(tx.amount),
            occurredAtIso: tx.settled_at ?? tx.emitted_at,
          });
        }
      }
    }

    await supabase.from("workspace_integrations").update({ last_sync_at: new Date().toISOString(), status: "connected" }).eq("id", connectionId);
    await updateTouchedPeriodsSyncQuality(supabase, workspaceId, effectiveRange, "complete");
    return { success: true, fetched, created, known };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur de synchronisation Qonto.";
    await supabase.from("workspace_integrations").update({ status: "error", last_error_at: new Date().toISOString(), last_error_message: message }).eq("id", connectionId);
    await updateTouchedPeriodsSyncQuality(supabase, workspaceId, effectiveRange, "error");
    return { error: message };
  }
}

/**
 * Met à jour finance_periods pour chaque mois touché par la plage
 * synchronisée — "complete" seulement si la plage couvrait le mois entier
 * (bornes exactes), sinon "partial" (ex. mois en bordure d'une fenêtre
 * glissante par défaut) ; "error" propage l'échec à tous les mois visés.
 */
async function updateTouchedPeriodsSyncQuality(
  supabase: SupabaseClient,
  workspaceId: string,
  range: { from: Date; to: Date },
  outcome: "complete" | "error"
): Promise<void> {
  const cursor = new Date(range.from.getFullYear(), range.from.getMonth(), 1);
  const rangeEnd = new Date(range.to.getFullYear(), range.to.getMonth(), 1);
  while (cursor.getTime() <= rangeEnd.getTime()) {
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const fullyCovered = range.from.getTime() <= cursor.getTime() && range.to.getTime() >= monthEnd.getTime();
    await refreshPeriodSyncQuality(supabase, workspaceId, cursor, outcome === "error" ? "error" : fullyCovered ? "complete" : "partial");
    cursor.setMonth(cursor.getMonth() + 1);
  }
}
