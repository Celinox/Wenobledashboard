import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles } from "@/lib/crm/queries";
import { getInternalProjects } from "@/lib/internal-projects/queries";
import { canSeeAllConfidentialProjects } from "@/lib/internal-projects/permissions";
import { EmptyState } from "@/components/crm/empty-state";
import { FolderKanban } from "lucide-react";
import { CreateProjectDialog } from "../_components/create-project-dialog";
import { ProjectsTable } from "../_components/projects-table";

export default async function ProjetsInternesListPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const [projects, profiles] = await Promise.all([
    getInternalProjects(supabase, workspace.id, user.id, canSeeAllConfidentialProjects(workspace.role)),
    getProfiles(supabase, workspace.id),
  ]);

  const taskCounts: Record<string, { total: number; done: number; blocked: number; overdue: number }> = {};
  if (projects.length > 0) {
    const { data: tasks } = await supabase
      .from("internal_tasks")
      .select("project_id, status, due_date")
      .in("project_id", projects.map((p) => p.id))
      .neq("status", "cancelled");
    for (const t of tasks ?? []) {
      const pid = t.project_id as string;
      taskCounts[pid] ??= { total: 0, done: 0, blocked: 0, overdue: 0 };
      taskCounts[pid].total += 1;
      if (t.status === "done") taskCounts[pid].done += 1;
      if (t.status === "blocked") taskCounts[pid].blocked += 1;
      if (t.due_date && t.status !== "done" && new Date(t.due_date as string) < new Date(new Date().toDateString())) {
        taskCounts[pid].overdue += 1;
      }
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Projets internes</h1>
          <p className="text-sm text-muted-foreground">
            Sujets stratégiques, opérations, produit, recrutements — coordination interne de Wenoble.
          </p>
        </div>
        <CreateProjectDialog profiles={profiles} />
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="Aucun projet interne pour le moment"
          description="Crée ton premier projet interne pour commencer à piloter les sujets stratégiques de l'équipe."
        />
      ) : (
        <ProjectsTable projects={projects} profiles={profiles} taskCounts={taskCounts} />
      )}
    </div>
  );
}
