// Le catalogue RBAC (ticket.view.workspace, ticket.create, ticket.assign,
// ticket.close, ticket.internal_note.write — migration 0052) est seedé pour
// une future montée en granularité, mais suit le même rythme de déploiement
// progressif que le reste du projet : client_projects lui-même ne s'appuie
// pas encore sur `can`/`requirePermission` pour l'essentiel de ses actions
// (cf. commentaire src/lib/permissions/service.ts). Pour cette phase,
// l'accès Support est donc géré au niveau "membre actif du workspace",
// cohérent avec le reste de l'app — à durcir plus tard via `can()` sans
// changer le schéma (les permissions existent déjà en base).
import { requireActiveWorkspace, type ActiveWorkspaceSession } from "@/lib/workspace/session";

export async function requireTicketWorkspaceAccess(): Promise<ActiveWorkspaceSession> {
  return requireActiveWorkspace();
}
