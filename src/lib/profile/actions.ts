"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const THEME_VALUES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEME_VALUES)[number];

const ALLOWED_AVATAR_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function revalidateProfile() {
  revalidatePath("/profil");
  revalidatePath("/", "layout");
}

export async function updateProfileInfo(formData: FormData) {
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName) return { error: "Le nom est requis." };
  if (fullName.length > 120) return { error: "Le nom est trop long." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié." };

  const { error } = await supabase.from("profiles").update({ full_name: fullName }).eq("id", user.id);
  if (error) return { error: error.message };

  revalidateProfile();
  return { success: true };
}

// Le fichier est toujours écrit sur le même chemin ({user_id}/avatar), quel
// que soit le format d'origine : il n'y a donc jamais d'ancien fichier
// orphelin à nettoyer, et une seule photo fait foi (profiles.avatar_url).
export async function uploadAvatar(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Aucun fichier sélectionné." };

  const ext = ALLOWED_AVATAR_TYPES[file.type];
  if (!ext) return { error: "Format non supporté — utilise un JPEG, PNG ou WebP." };
  if (file.size > MAX_AVATAR_BYTES) return { error: "Le fichier dépasse la taille maximale (5 Mo)." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié." };

  const path = `${user.id}/avatar`;
  const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
    upsert: true,
    contentType: file.type,
    cacheControl: "3600",
  });
  if (uploadError) return { error: uploadError.message };

  const {
    data: { publicUrl },
  } = supabase.storage.from("avatars").getPublicUrl(path);
  // Un paramètre de cache-busting évite qu'une ancienne image reste affichée
  // (même chemin de fichier réécrit, donc potentiellement mise en cache par
  // le navigateur ou un CDN) après un remplacement.
  const versionedUrl = `${publicUrl}?v=${Date.now()}`;

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ avatar_url: versionedUrl })
    .eq("id", user.id);
  if (updateError) return { error: updateError.message };

  revalidateProfile();
  return { success: true, avatarUrl: versionedUrl };
}

export async function removeAvatar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié." };

  await supabase.storage.from("avatars").remove([`${user.id}/avatar`]);

  const { error } = await supabase.from("profiles").update({ avatar_url: null }).eq("id", user.id);
  if (error) return { error: error.message };

  revalidateProfile();
  return { success: true };
}

export async function requestEmailChange(formData: FormData) {
  const newEmail = String(formData.get("newEmail") ?? "").trim().toLowerCase();
  if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
    return { error: "Adresse e-mail invalide." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié." };

  if (newEmail === (user.email ?? "").toLowerCase()) {
    return { error: "Cette adresse est déjà ton adresse actuelle." };
  }

  // supabase.auth.updateUser({ email }) déclenche le double-confirmation flow
  // configuré côté Supabase : l'adresse de connexion actuelle reste active
  // tant que le lien de confirmation n'a pas été validé.
  const { error } = await supabase.auth.updateUser({ email: newEmail });
  if (error) {
    if (error.code === "email_exists" || /already registered|already exists/i.test(error.message)) {
      return { error: "Cette adresse e-mail est déjà utilisée par un autre compte." };
    }
    return { error: error.message };
  }

  return {
    success: true,
    message:
      "Un e-mail de confirmation a été envoyé. Ton adresse de connexion restera inchangée jusqu'à la validation.",
  };
}

export async function changePassword(formData: FormData) {
  const oldPassword = String(formData.get("oldPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!oldPassword) return { error: "L'ancien mot de passe est requis." };
  if (!newPassword) return { error: "Le nouveau mot de passe est requis." };
  if (newPassword !== confirmPassword) return { error: "Les nouveaux mots de passe ne correspondent pas." };
  if (newPassword.length < 10) return { error: "Le nouveau mot de passe doit contenir au moins 10 caractères." };
  if (newPassword === oldPassword) return { error: "Le nouveau mot de passe doit différer de l'ancien." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) return { error: "Non authentifié." };

  // On ne compare JAMAIS l'ancien mot de passe en base : on revérifie qu'il
  // est correct en tentant une ré-authentification réelle contre Supabase
  // Auth. Si elle échoue, rien n'est modifié.
  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: oldPassword,
  });
  if (reauthError) return { error: "L'ancien mot de passe est incorrect." };

  const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
  if (updateError) return { error: "Impossible de modifier le mot de passe. Réessaie plus tard." };

  return { success: true };
}

// Persiste la préférence de thème sur le profil pour qu'elle suive
// l'utilisateur sur un nouvel appareil/navigateur (le choix déjà fait dans un
// navigateur donné reste géré localement par le ThemeProvider maison).
export async function setThemePreference(theme: string) {
  if (!THEME_VALUES.includes(theme as ThemePreference)) return { error: "Thème invalide." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Non authentifié." };

  const { error } = await supabase
    .from("profiles")
    .update({ theme_preference: theme })
    .eq("id", user.id);
  if (error) return { error: error.message };

  return { success: true };
}
