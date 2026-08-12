import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "crypto";

// Resend ne gère aucune notion de conversation — c'est Wenoble qui pose un
// en-tête Message-ID à l'envoi et le référence en In-Reply-To/References
// sur une réponse (cf. décision d'architecture du chantier Phase 2+3).
export function buildMessageId(domain: string): string {
  return `<${randomUUID()}@${domain}>`;
}

// Un en-tête In-Reply-To/References peut contenir plusieurs ids
// séparés par des espaces — on ne garde que le premier token exploitable.
export function extractReferencedMessageId(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  const token = headerValue.trim().split(/\s+/)[0];
  return token || null;
}

/**
 * Retrouve le thread existant à partir d'un Message-ID référencé (reçu en
 * In-Reply-To/References) — workspace-scopé via un join sur prospects pour
 * ne jamais faire fuiter un thread d'un autre workspace. Sans
 * correspondance, l'appelant doit démarrer un nouveau thread : c'est un
 * comportement honnête (l'infrastructure ne permet pas toujours de
 * retrouver la conversation), jamais une erreur bloquante.
 */
export async function findThreadIdByReferencedMessageId(
  supabase: SupabaseClient,
  workspaceId: string,
  referencedMessageId: string
): Promise<string | null> {
  const { data } = await supabase
    .from("communication_emails")
    .select("id, thread_id")
    .eq("message_id", referencedMessageId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!data) return null;

  return (data.thread_id as string | null) ?? (data.id as string);
}
