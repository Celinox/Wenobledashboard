import type { SupabaseClient } from "@supabase/supabase-js";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Rattachement CRM d'un e-mail — cherche uniquement, ne crée jamais un
 * Prospect. Ordre : adresse principale du prospect, puis ses adresses
 * secondaires (`prospect_emails`). Aucune notion de Contact séparée dans ce
 * projet (décision déjà actée, cf. migration 0031) : le Prospect EST le
 * contact.
 */
export async function matchProspectByEmail(
  supabase: SupabaseClient,
  workspaceId: string,
  address: string
): Promise<{ prospectId: string } | null> {
  const normalized = normalizeEmail(address);
  if (!normalized) return null;

  const { data: direct } = await supabase
    .from("prospects")
    .select("id")
    .eq("workspace_id", workspaceId)
    .ilike("email", normalized)
    .maybeSingle();
  if (direct) return { prospectId: direct.id as string };

  const { data: secondary } = await supabase
    .from("prospect_emails")
    .select("prospect_id, prospects!inner(workspace_id)")
    .ilike("email", normalized)
    .eq("prospects.workspace_id", workspaceId)
    .maybeSingle();
  if (secondary) return { prospectId: secondary.prospect_id as string };

  return null;
}
