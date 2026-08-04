import { createClient } from "@/lib/supabase/server";
import { isMissingColumnError } from "@/lib/supabase/errors";

export type ProfileDetail = {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  theme_preference: string;
};

export async function getCurrentProfile() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, avatar_url, theme_preference")
    .eq("id", user.id)
    .single();

  if (error) {
    // La colonne theme_preference n'existe que si la migration 0016 a été
    // appliquée — sans elle, on affiche un message explicite plutôt qu'un
    // plantage brut (même logique que isMissingTableError ailleurs).
    if (isMissingColumnError(error.code)) {
      return { migrationRequired: true as const };
    }
    throw error;
  }

  return { profile: data as ProfileDetail, authEmail: user.email ?? null };
}
