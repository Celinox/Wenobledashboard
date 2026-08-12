// Réutilise le rôle workspace (owner/admin) — même famille que
// requireConnectionsManager() (src/lib/integrations/permissions.ts). Le
// module Finance n'a pas encore de permissions RBAC dédiées ; les actions
// destructives (reset des transactions synchronisées) doivent au minimum
// être réservées aux rôles d'administration du workspace.
import { redirect } from "next/navigation";
import { requireActiveWorkspace, type ActiveWorkspaceSession } from "@/lib/workspace/session";
import type { WorkspaceMemberRole } from "@/lib/workspace/types";

const FINANCE_ADMIN_ROLES: WorkspaceMemberRole[] = ["owner", "admin"];

export function canManageFinanceAdmin(role: WorkspaceMemberRole): boolean {
  return FINANCE_ADMIN_ROLES.includes(role);
}

export async function requireFinanceAdmin(): Promise<ActiveWorkspaceSession> {
  const session = await requireActiveWorkspace();
  if (!canManageFinanceAdmin(session.workspace.role)) {
    redirect("/");
  }
  return session;
}
