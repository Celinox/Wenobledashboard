import { createClient } from "@supabase/supabase-js";

/**
 * Client Supabase avec la clé service_role — à utiliser UNIQUEMENT dans des
 * contextes sans session utilisateur (webhooks entrants) où les policies RLS
 * `to authenticated` ne peuvent de toute façon pas s'appliquer. Ne jamais
 * appeler ceci depuis du code exécuté à la demande d'un utilisateur : cela
 * contournerait complètement RLS.
 */
export function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY manquante — requise pour les webhooks entrants (ex. Qonto).");
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}
