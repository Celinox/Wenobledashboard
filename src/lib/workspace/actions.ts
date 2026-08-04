"use server";

// Point d'entrée pour les composants client qui ont besoin du workspace actif
// (ex : sélecteurs chargeant des données côté client) sans avoir à le faire
// redescendre en prop depuis chaque page serveur. Revérifie toujours
// l'appartenance réelle — voir requireActiveWorkspace().
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireActiveWorkspace, WORKSPACE_COOKIE } from "@/lib/workspace/session";

export async function getActiveWorkspaceId(): Promise<string> {
  const { workspace } = await requireActiveWorkspace();
  return workspace.id;
}

function slugify(name: string) {
  return name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Passe le workspace actif (cookie httpOnly) — la légitimité est toujours
// revérifiée à la prochaine lecture par requireActiveWorkspace(), jamais
// supposée ici : un id qui ne correspond à aucune appartenance active
// retombe simplement sur le premier workspace de l'utilisateur.
export async function switchWorkspace(workspaceId: string) {
  const { memberships } = await requireActiveWorkspace();
  if (!memberships.some((m) => m.id === workspaceId)) {
    return { error: "Tu n'es pas membre de ce workspace." };
  }

  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  redirect("/");
}

export async function createWorkspace(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Le nom du workspace est requis." };

  const { supabase, user } = await requireActiveWorkspace();

  const baseSlug = slugify(name) || "workspace";
  let slug = baseSlug;
  for (let attempt = 0; attempt < 20; attempt++) {
    const { data: existing } = await supabase
      .from("workspaces")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    if (!existing) break;
    slug = `${baseSlug}-${attempt + 2}`;
  }

  const { data: workspace, error } = await supabase
    .from("workspaces")
    .insert({ name, slug, owner_user_id: user.id })
    .select("id")
    .single();

  if (error || !workspace) {
    return { error: error?.message ?? "Impossible de créer le workspace." };
  }

  const { error: memberError } = await supabase.from("workspace_members").insert({
    workspace_id: workspace.id,
    user_id: user.id,
    role: "owner",
    status: "active",
  });
  if (memberError) return { error: memberError.message };

  const cookieStore = await cookies();
  cookieStore.set(WORKSPACE_COOKIE, workspace.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  revalidatePath("/");
  return { success: true, workspaceId: workspace.id as string };
}
