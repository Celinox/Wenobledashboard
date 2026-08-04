import Link from "next/link";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getInternalProjects } from "@/lib/internal-projects/queries";
import { canSeeAllConfidentialProjects } from "@/lib/internal-projects/permissions";
import { ProjectStatusBadge } from "@/lib/internal-projects/badges";
import { EmptyState } from "@/components/crm/empty-state";
import { Archive } from "lucide-react";

export default async function ArchivesPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const allProjects = await getInternalProjects(
    supabase,
    workspace.id,
    user.id,
    canSeeAllConfidentialProjects(workspace.role),
    { includeArchived: true }
  );
  const archived = allProjects.filter((p) => p.status === "archived" || p.status === "abandoned" || p.status === "done");

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Archives</h1>
        <p className="text-sm text-muted-foreground">Projets internes terminés, abandonnés ou archivés.</p>
      </div>

      {archived.length === 0 ? (
        <EmptyState icon={Archive} title="Aucun projet archivé" description="Les projets terminés, abandonnés ou archivés apparaîtront ici." />
      ) : (
        <div className="space-y-2">
          {archived.map((p) => (
            <Link
              key={p.id}
              href={`/projets-internes/projets/${p.id}`}
              className="flex items-center justify-between rounded-md border border-border p-3 hover:bg-surface-subtle"
            >
              <span className="text-sm font-medium">{p.name}</span>
              <ProjectStatusBadge status={p.status} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
