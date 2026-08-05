import type { SupabaseClient } from "@supabase/supabase-js";

export function normalizeCompanyName(name: string) {
  return name.trim().toLowerCase();
}

// Retrouve une entreprise existante par nom normalisé (trim+lower) ou la crée.
// Ne fusionne jamais deux entreprises automatiquement — seulement une
// correspondance exacte sur le nom normalisé (cf. audit §7 : pas de fusion
// sur simple ressemblance). Dégrade silencieusement vers `null` si la table
// `companies` n'existe pas encore (migration 0031 non appliquée) : la
// création du prospect ne doit jamais échouer à cause de ça.
export async function findOrCreateCompany(
  supabase: SupabaseClient,
  workspaceId: string,
  name: string
): Promise<string | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const normalized = normalizeCompanyName(trimmed);

  try {
    const { data: existing, error: findError } = await supabase
      .from("companies")
      .select("id")
      .eq("workspace_id", workspaceId)
      .eq("normalized_name", normalized)
      .maybeSingle();
    if (findError) return null;
    if (existing) return existing.id as string;

    const { data: created, error: createError } = await supabase
      .from("companies")
      .insert({ workspace_id: workspaceId, name: trimmed, normalized_name: normalized })
      .select("id")
      .single();
    if (createError || !created) return null;
    return created.id as string;
  } catch {
    return null;
  }
}
