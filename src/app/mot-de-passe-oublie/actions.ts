"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Adresse e-mail requise." };

  const supabase = await createClient();
  const origin = (await headers()).get("origin") ?? "";

  // Flux de récupération distinct du changement en session authentifiée —
  // ne revérifie jamais un ancien mot de passe, s'appuie uniquement sur le
  // lien signé envoyé par Supabase.
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/reinitialiser-mot-de-passe`,
  });

  // On ne révèle jamais si l'adresse existe ou non (évite l'énumération de
  // comptes) : le message est identique dans tous les cas.
  if (error && error.status && error.status >= 500) {
    return { error: "Une erreur est survenue. Réessaie plus tard." };
  }

  return {
    success: true,
    message: "Si un compte existe avec cette adresse, un e-mail de réinitialisation a été envoyé.",
  };
}
