import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isMissingTableError } from "@/lib/supabase/errors";
import type { PortalMember, PortalUser } from "./types";

export type PortalSession = {
  supabase: SupabaseClient;
  portalUser: PortalUser;
};

/**
 * Un contact portail est un VRAI utilisateur Supabase Auth (voir migration
 * 0024) mais n'a jamais de ligne `workspace_members` : c'est cette absence,
 * pas une vérification d'URL, qui l'empêche d'accéder à l'app interne
 * (requireActiveWorkspace() échoue faute d'appartenance). Ici on vérifie
 * l'inverse : que l'utilisateur authentifié a bien une ligne `portal_users`
 * — un membre interne qui se retrouverait sur /portal par erreur est rejeté.
 */
export async function getPortalSession(): Promise<PortalSession | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: portalUser, error } = await supabase
    .from("portal_users")
    .select("id, email, first_name, last_name, status")
    .eq("id", user.id)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  if (!portalUser || portalUser.status === "suspended") return null;
  return { supabase, portalUser: portalUser as PortalUser };
}

export async function requirePortalSession(): Promise<PortalSession> {
  const session = await getPortalSession();
  if (!session) redirect("/portal/login");
  return session;
}

/** Vérifie l'accès à un projet précis (statut membre + statut du portail). */
export async function requirePortalProjectAccess(projectId: string): Promise<
  PortalSession & { membership: PortalMember; portalStatus: string }
> {
  const session = await requirePortalSession();
  const { supabase, portalUser } = session;

  const { data: membershipRow, error } = await supabase
    .from("client_project_portal_members")
    .select(
      "id, workspace_id, project_id, portal_user_id, invited_email, role, status, invited_at, accepted_at, last_accessed_at, invite_expires_at"
    )
    .eq("project_id", projectId)
    .eq("portal_user_id", portalUser.id)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) redirect("/portal");
    throw error;
  }
  if (!membershipRow || membershipRow.status !== "active") redirect("/portal");

  const { data: portal } = await supabase
    .from("client_project_portals")
    .select("status")
    .eq("project_id", projectId)
    .maybeSingle();
  const portalStatus = portal?.status ?? "not_activated";
  if (portalStatus !== "active" && portalStatus !== "archived") redirect("/portal");

  await supabase
    .from("client_project_portal_members")
    .update({ last_accessed_at: new Date().toISOString() })
    .eq("id", membershipRow.id);

  return { ...session, membership: { ...membershipRow, portal_user: null } as PortalMember, portalStatus };
}
