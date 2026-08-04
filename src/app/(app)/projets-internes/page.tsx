import Link from "next/link";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getInternalProjects, getMyTasks, projectsAtRisk, projectsByDri } from "@/lib/internal-projects/queries";
import { canSeeAllConfidentialProjects } from "@/lib/internal-projects/permissions";
import { ACTIVE_PROJECT_STATUSES, isOverdue, daysUntil } from "@/lib/internal-projects/types";
import { ProjectStatusBadge } from "@/lib/internal-projects/badges";
import { EmptyState } from "@/components/crm/empty-state";
import { LayoutDashboard } from "lucide-react";

export default async function ProjetsInternesOverviewPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const [projects, myTasks] = await Promise.all([
    getInternalProjects(supabase, workspace.id, user.id, canSeeAllConfidentialProjects(workspace.role)),
    getMyTasks(supabase, workspace.id, user.id),
  ]);

  const activeProjects = projects.filter((p) => ACTIVE_PROJECT_STATUSES.includes(p.status));
  const atRisk = projectsAtRisk(projects);
  const overdueTasks = myTasks.filter((t) => isOverdue(t.due_date, t.status));
  const dueThisWeek = myTasks.filter((t) => {
    const diff = daysUntil(t.due_date);
    return diff !== null && diff >= 0 && diff <= 7;
  });
  const myDriProjects = projectsByDri(projects, user.id);

  if (projects.length === 0) {
    return (
      <div className="p-8">
        <EmptyState
          icon={LayoutDashboard}
          title="Aucun projet interne pour le moment"
          description="Crée ton premier projet interne depuis l'onglet Projets pour voir apparaître la vue d'ensemble."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Vue d&apos;ensemble</h1>
        <p className="text-sm text-muted-foreground">Ce sur quoi l&apos;équipe travaille en interne, en un coup d&apos;œil.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{activeProjects.length}</p>
          <p className="text-xs text-muted-foreground">Projets actifs</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-destructive">{atRisk.length}</p>
          <p className="text-xs text-muted-foreground">À risque / bloqués</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-destructive">{overdueTasks.length}</p>
          <p className="text-xs text-muted-foreground">Mes tâches en retard</p>
        </div>
        <div className="rounded-md border border-border p-3">
          <p className="text-2xl font-bold text-foreground">{dueThisWeek.length}</p>
          <p className="text-xs text-muted-foreground">Mes tâches cette semaine</p>
        </div>
      </div>

      {atRisk.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">Projets à risque ou bloqués</h2>
          <div className="space-y-2">
            {atRisk.map((p) => (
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
        </div>
      )}

      {myDriProjects.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-medium text-foreground">Projets dont je suis DRI</h2>
          <div className="space-y-2">
            {myDriProjects.map((p) => (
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
        </div>
      )}
    </div>
  );
}
