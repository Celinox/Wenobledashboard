import { notFound } from "next/navigation";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles } from "@/lib/crm/queries";
import { getInternalProjectById, getProjectTasks, getProjectActivity } from "@/lib/internal-projects/queries";
import { computeProjectProgress } from "@/lib/internal-projects/types";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ProjectHeader } from "./_components/project-header";
import { TaskList } from "./_components/task-list";
import { ActivityTab } from "./_components/activity-tab";

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, workspace } = await requireActiveWorkspace();

  const project = await getInternalProjectById(supabase, workspace.id, id);
  if (!project) notFound();

  const [tasks, activity, profiles] = await Promise.all([
    getProjectTasks(supabase, id),
    getProjectActivity(supabase, id),
    getProfiles(supabase, workspace.id),
  ]);

  const progress = computeProjectProgress(tasks);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <ProjectHeader project={project} progress={progress} profiles={profiles} />

      {project.expected_outcome && (
        <div className="rounded-md border border-border bg-surface-subtle p-3 text-sm">
          <p className="font-medium text-foreground">Résultat attendu</p>
          <p className="text-muted-foreground">{project.expected_outcome}</p>
        </div>
      )}

      <Tabs defaultValue="apercu">
        <TabsList>
          <TabsTrigger value="apercu">Aperçu</TabsTrigger>
          <TabsTrigger value="taches">Tâches ({tasks.length})</TabsTrigger>
          <TabsTrigger value="activite">Activité</TabsTrigger>
        </TabsList>

        <TabsContent value="apercu" className="space-y-4 pt-4">
          {project.description && <p className="text-sm text-foreground">{project.description}</p>}
          {project.backup_dri && (
            <p className="text-sm text-muted-foreground">
              DRI suppléant : <span className="text-foreground">{project.backup_dri.full_name || project.backup_dri.email}</span>
            </p>
          )}
          <p className="text-sm text-muted-foreground">
            Confidentialité : <span className="text-foreground">{project.confidentiality_level === "confidential" ? "Confidentiel" : "Standard"}</span>
          </p>
        </TabsContent>

        <TabsContent value="taches" className="pt-4">
          <TaskList tasks={tasks} projectId={id} profiles={profiles} />
        </TabsContent>

        <TabsContent value="activite" className="pt-4">
          <ActivityTab activity={activity} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
