// Paramètres > Connexions est réservé aux rôles habilités à gérer les
// intégrations d'un workspace — un membre standard ne doit jamais pouvoir
// connecter/déconnecter un service externe (section 1).
import { redirect } from "next/navigation";
import { requireActiveWorkspace, type ActiveWorkspaceSession } from "@/lib/workspace/session";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";

const CONNECTIONS_MANAGER_ROLES: WorkspaceMemberRole[] = ["owner", "admin"];

export function canManageConnections(role: WorkspaceMemberRole): boolean {
  return CONNECTIONS_MANAGER_ROLES.includes(role);
}

/**
 * À utiliser à la place de requireActiveWorkspace() dans toute page ou
 * Server Action de Paramètres > Connexions : redirige si l'utilisateur n'a
 * pas le rôle nécessaire, au lieu de laisser une page vide ou une erreur
 * Supabase remonter.
 */
export async function requireConnectionsManager(): Promise<ActiveWorkspaceSession> {
  const session = await requireActiveWorkspace();
  if (!canManageConnections(session.workspace.role)) {
    redirect("/");
  }
  return session;
}
