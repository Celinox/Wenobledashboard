// Phase 2 — point d'entrée unique pour résoudre le workspace actif d'une
// requête. Le cookie n'est jamais qu'un indice de préférence : l'appartenance
// réelle est toujours revérifiée en base avant de faire confiance à un
// workspace_id, qu'il vienne du cookie ou (a fortiori) du client.
//
// `cache()` (React) déduplique cet appel pour tous les composants serveur
// d'une même requête : un seul aller-retour base, pas un par query.
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";

export const WORKSPACE_COOKIE = "wenoble_workspace_id";

export type ActiveWorkspace = {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceMemberRole;
};

export type ActiveWorkspaceSession = {
  supabase: SupabaseClient;
  user: User;
  workspace: ActiveWorkspace;
  /** Tous les workspaces actifs de l'utilisateur (pour un futur switcher). */
  memberships: ActiveWorkspace[];
};

type MembershipRow = {
  workspace_id: string;
  role: WorkspaceMemberRole;
  workspace: { id: string; name: string; slug: string } | { id: string; name: string; slug: string }[] | null;
};

function normalizeWorkspace(row: MembershipRow): ActiveWorkspace | null {
  const ws = Array.isArray(row.workspace) ? row.workspace[0] : row.workspace;
  if (!ws) return null;
  return { id: ws.id, name: ws.name, slug: ws.slug, role: row.role };
}

/**
 * Résout l'utilisateur + son workspace actif pour la requête en cours.
 * Retourne `null` si non authentifié ou sans aucune appartenance active
 * (ce dernier cas ne devrait pas arriver après le backfill 0009, mais on
 * échoue fermé plutôt que de laisser passer une requête sans workspace).
 */
export const getActiveWorkspaceSession = cache(async (): Promise<ActiveWorkspaceSession | null> => {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from("workspace_members")
    .select("workspace_id, role, workspace:workspaces(id, name, slug)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("joined_at", { ascending: true });

  // Ne jamais `throw error` avec l'objet Supabase brut : ce n'est pas une
  // vraie instance `Error`, donc Next.js ne peut pas en sérialiser le
  // message pour le client — l'erreur remonte alors illisible
  // (`{code: ..., details: ..., hint: ..., message: ...}`). On enveloppe
  // pour que le vrai message Postgres s'affiche enfin.
  if (error) throw new Error(`Échec de résolution du workspace actif : ${error.message} (code ${error.code})`, { cause: error });

  const memberships = ((data ?? []) as unknown as MembershipRow[])
    .map(normalizeWorkspace)
    .filter((w): w is ActiveWorkspace => Boolean(w));

  if (memberships.length === 0) return null;

  const cookieStore = await cookies();
  const requestedId = cookieStore.get(WORKSPACE_COOKIE)?.value ?? null;
  const workspace = (requestedId && memberships.find((m) => m.id === requestedId)) || memberships[0];

  return { supabase, user, workspace, memberships };
});

/**
 * Variante stricte pour pages/composants serveur et Server Actions : redirige
 * vers /login si non authentifié, ou vers /sans-acces si authentifié mais
 * sans aucun workspace actif. Distinguer les deux cas est important : un
 * utilisateur authentifié sans workspace renvoyé vers /login boucle à
 * l'infini (le middleware renvoie tout utilisateur authentifié loin de
 * /login), ce qui remonte comme une erreur serveur générique côté navigateur
 * — un compte Supabase créé sans être ensuite rattaché via Paramètres >
 * Membres tombe exactement dans ce cas. À utiliser à la place de tout
 * `auth.getUser()` direct dès qu'une donnée liée au workspace est en jeu.
 */
export async function requireActiveWorkspace(): Promise<ActiveWorkspaceSession> {
  const session = await getActiveWorkspaceSession();
  if (session) return session;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  redirect(user ? "/sans-acces" : "/login");
}
