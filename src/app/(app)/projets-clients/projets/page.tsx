import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles, getProspects } from "@/lib/crm/queries";
import { getClientProjects } from "@/lib/client-projects/queries";
import { canSeeAllConfidentialClientProjects } from "@/lib/client-projects/permissions";
import { EmptyState } from "@/components/crm/empty-state";
import { FolderOpen } from "lucide-react";
import { CreateClientProjectDialog } from "../_components/create-project-dialog";
import { ClientProjectsTable } from "../_components/projects-table";

export default async function ClientProjectsListPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const canSeeAllConfidential = await canSeeAllConfidentialClientProjects(supabase, workspace.id, user.id);
  const [projects, profiles, prospects] = await Promise.all([
    getClientProjects(supabase, workspace.id, user.id, canSeeAllConfidential),
    getProfiles(supabase, workspace.id),
    getProspects(supabase, workspace.id),
  ]);

  const taskCounts: Record<string, { total: number; done: number; blocked: number }> = {};
  if (projects.length > 0) {
    const { data: tasks } = await supabase
      .from("client_project_tasks")
      .select("project_id, status")
      .in("project_id", projects.map((p) => p.id))
      .neq("status", "cancelled");
    for (const t of tasks ?? []) {
      const pid = t.project_id as string;
      taskCounts[pid] ??= { total: 0, done: 0, blocked: 0 };
      taskCounts[pid].total += 1;
      if (t.status === "done") taskCounts[pid].done += 1;
      if (t.status === "blocked") taskCounts[pid].blocked += 1;
    }
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Projets clients</h1>
          <p className="text-sm text-muted-foreground">Prestations vendues et réalisées pour les clients de Wenoble.</p>
        </div>
        <CreateClientProjectDialog profiles={profiles} prospects={prospects} />
      </div>

      {projects.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title="Aucun projet client pour le moment"
          description="Crée ton premier projet client pour commencer à organiser une prestation vendue."
        />
      ) : (
        <ClientProjectsTable projects={projects} profiles={profiles} taskCounts={taskCounts} />
      )}
    </div>
  );
}
