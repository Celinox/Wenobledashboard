import { requireConnectionsManager } from "@/lib/integrations/permissions";
import { getProviders, getWorkspaceIntegrations } from "@/lib/integrations/queries";
import { ConnectionsDashboard } from "./_components/connections-dashboard";

export default async function ConnexionsPage() {
  const { supabase, workspace } = await requireConnectionsManager();
  const [providers, integrations] = await Promise.all([
    getProviders(supabase),
    getWorkspaceIntegrations(supabase, workspace.id),
  ]);

  return (
    <div className="space-y-4 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold">Connexions</h1>
        <p className="text-sm text-muted-foreground">
          Centre de gestion des intégrations du workspace « {workspace.name} ». Seuls les
          logiciels avec un adaptateur réel peuvent être connectés — les autres apparaissent en
          « Bientôt disponible ».
        </p>
      </div>

      <ConnectionsDashboard providers={providers} integrations={integrations} workspaceName={workspace.name} />
    </div>
  );
}
