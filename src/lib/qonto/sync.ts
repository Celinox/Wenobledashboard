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
import type { QontoTokens } from "./oauth";

/** Renvoie un access token valide, en rafraîchissant si nécessaire (jamais renvoyé au client — usage serveur uniquement). */
async function getValidAccessToken(supabase: SupabaseClient, workspaceIntegrationId: string): Promise<string> {
  const { data: secret } = await supabase
    .from("integration_secrets")
    .select("encrypted_value, iv, auth_tag")
    .eq("workspace_integration_id", workspaceIntegrationId)
    .maybeSingle();
  if (!secret) throw new Error("Connexion Qonto non configurée.");

  const tokens = JSON.parse(decryptSecret({ encryptedValue: secret.encrypted_value, iv: secret.iv, authTag: secret.auth_tag })) as QontoTokens;
  const stillValid = new Date(tokens.expiresAt).getTime() > Date.now() + 60_000;
  if (stillValid) return tokens.accessToken;
  if (!tokens.refreshToken) throw new Error("Session Qonto expirée — reconnecte le compte.");

  const refreshed = await refreshQontoAccessToken(tokens.refreshToken);
  const nextTokens: QontoTokens = { ...tokens, accessToken: refreshed.accessToken, expiresAt: refreshed.expiresAt };
  const encrypted = encryptSecret(JSON.stringify(nextTokens));
  await supabase
    .from("integration_secrets")
    .update({ encrypted_value: encrypted.encryptedValue, iv: encrypted.iv, auth_tag: encrypted.authTag })
    .eq("workspace_integration_id", workspaceIntegrationId);

  return nextTokens.accessToken;
}

/**
 * Synchronisation incrémentale : comptes puis transactions récentes.
 * Phase 1 volontairement simple — reprise complète des N derniers jours à
 * chaque appel plutôt qu'un curseur persistant (à affiner en phase suivante).
 */
export async function syncQontoForConnection(supabase: SupabaseClient, workspaceId: string, connectionId: string): Promise<{ success: true } | { error: string }> {
  try {
    const accessToken = await getValidAccessToken(supabase, connectionId);
    const accounts = await fetchQontoAccounts(accessToken);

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

      const transactions = await fetchQontoTransactions(accessToken, account.id);
      for (const tx of transactions) {
        const { data: bankAccount } = await supabase.from("finance_bank_accounts").select("id").eq("workspace_id", workspaceId).eq("external_account_id", account.id).maybeSingle();
        await supabase.from("finance_transactions").upsert(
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
        );
      }
    }

    await supabase.from("workspace_integrations").update({ last_sync_at: new Date().toISOString(), status: "connected" }).eq("id", connectionId);
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur de synchronisation Qonto.";
    await supabase.from("workspace_integrations").update({ status: "error", last_error_at: new Date().toISOString(), last_error_message: message }).eq("id", connectionId);
    return { error: message };
  }
}
