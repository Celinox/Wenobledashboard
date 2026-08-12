// Paramètres > E-mail étend le module Connexions (même fournisseur d'accès
// : owner/admin) — mêmes rôles habilités, même style de garde simple que
// requireConnectionsManager() plutôt que le moteur RBAC (encore en
// déploiement progressif dans ce projet, cf. src/lib/integrations/permissions.ts).
import { redirect } from "next/navigation";
import { requireActiveWorkspace, type ActiveWorkspaceSession } from "@/lib/workspace/session";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";

const EMAIL_MANAGER_ROLES: WorkspaceMemberRole[] = ["owner", "admin"];

export function canManageEmail(role: WorkspaceMemberRole): boolean {
  return EMAIL_MANAGER_ROLES.includes(role);
}

export async function requireEmailManager(): Promise<ActiveWorkspaceSession> {
  const session = await requireActiveWorkspace();
  if (!canManageEmail(session.workspace.role)) {
    redirect("/");
  }
  return session;
}
