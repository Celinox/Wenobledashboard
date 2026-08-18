import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles } from "@/lib/crm/queries";
import {
  getMyClientTasksWithBreadcrumb,
  getClientProjects,
  projectsByOwner,
  getMyClientMentionedComments,
  getMyClientUnblockedTasks,
  getMyClientMilestones,
  getDocumentsToValidateForOwner,
} from "@/lib/client-projects/queries";
import { canSeeAllConfidentialClientProjects } from "@/lib/client-projects/permissions";
import { ClientWorkView } from "./_components/client-work-view";

export default async function MonTravailClientPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();

  const canSeeAllConfidential = await canSeeAllConfidentialClientProjects(supabase, workspace.id, user.id);
  const [tasks, projects, profiles, mentionedComments, unblockedTasks, myMilestones] = await Promise.all([
    getMyClientTasksWithBreadcrumb(supabase, workspace.id, user.id),
    getClientProjects(supabase, workspace.id, user.id, canSeeAllConfidential),
    getProfiles(supabase, workspace.id),
    getMyClientMentionedComments(supabase, workspace.id, user.id),
    getMyClientUnblockedTasks(supabase, workspace.id, user.id),
    getMyClientMilestones(supabase, workspace.id, user.id),
  ]);

  const ownedProjects = projectsByOwner(projects, user.id);
  const documentsToValidate = await getDocumentsToValidateForOwner(
    supabase,
    workspace.id,
    ownedProjects.map((p) => p.id)
  );

  return (
    <ClientWorkView
      tasks={tasks}
      ownedProjects={ownedProjects}
      profiles={profiles}
      currentUserId={user.id}
      mentionedComments={mentionedComments}
      unblockedTasks={unblockedTasks}
      myMilestones={myMilestones}
      documentsToValidate={documentsToValidate}
    />
  );
}
