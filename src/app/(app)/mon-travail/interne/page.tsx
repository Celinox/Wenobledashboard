import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles } from "@/lib/crm/queries";
import { getMyTasks, getInternalProjects, projectsByDri } from "@/lib/internal-projects/queries";
import { canSeeAllConfidentialProjects } from "@/lib/internal-projects/permissions";
import { InternalWorkView } from "./_components/internal-work-view";

export default async function MonTravailInternePage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const [tasks, projects, profiles] = await Promise.all([
    getMyTasks(supabase, workspace.id, user.id),
    getInternalProjects(supabase, workspace.id, user.id, canSeeAllConfidentialProjects(workspace.role)),
    getProfiles(supabase, workspace.id),
  ]);

  const driProjects = projectsByDri(projects, user.id);

  return (
    <InternalWorkView tasks={tasks} driProjects={driProjects} allProjects={projects} profiles={profiles} />
  );
}
