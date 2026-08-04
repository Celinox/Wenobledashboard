import Link from "next/link";
import { ArrowLeft, Tags } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getSources, getSourceUsage } from "@/lib/crm/sources-queries";
import { getProfiles } from "@/lib/crm/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { SourcesManager } from "./_components/sources-manager";

export default async function SourcesPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [sources, usage, profiles] = await Promise.all([
    getSources(supabase, workspace.id, { includeArchived: true }),
    getSourceUsage(supabase, workspace.id),
    getProfiles(supabase, workspace.id),
  ]);

  return (
    <div className="space-y-6 p-8">
      <div>
        <Link
          href="/ventes/statistiques"
          className="mb-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Retour aux statistiques
        </Link>
        <h1 className="font-heading text-lg font-semibold">Gérer les sources</h1>
        <p className="text-sm text-muted-foreground">
          Les sources actives sont proposées pour les nouvelles affaires et le passage en R1.
          Une source archivée reste visible sur les affaires existantes et dans les statistiques.
        </p>
      </div>

      {sources.length === 0 ? (
        <EmptyState
          icon={Tags}
          title="La gestion des sources n'est pas encore configurée"
          description="La migration de base de données 0007 doit d'abord être appliquée."
        />
      ) : (
        <SourcesManager sources={sources} usage={usage} profiles={profiles} />
      )}
    </div>
  );
}
