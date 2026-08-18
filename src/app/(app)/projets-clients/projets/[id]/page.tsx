import { notFound } from "next/navigation";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles, getProspects } from "@/lib/crm/queries";
import {
  getClientProjectById,
  getProjectSections,
  getProjectTasks,
  getProjectDocuments,
  getProjectMilestones,
  getProjectBlockers,
  getProjectActivity,
  getProjectTaskMembers,
  getProjectCustomFields,
  getProjectCustomValues,
} from "@/lib/client-projects/queries";
import { computeClientProjectProgress } from "@/lib/client-projects/types";
import { can } from "@/lib/permissions/service";
import { listWorkspaceTickets } from "@/lib/tickets/queries";
import {
  getApprovals,
  getPortalConfig,
  getPortalMembers,
  getShareableDocuments,
  getShareableMilestones,
  getShareableTasks,
  getTimelineEvents,
} from "@/lib/portal/queries";
import { ClientProjectHeader } from "./_components/project-header";
import { ProjectWorkspace } from "./_components/project-workspace";

export default async function ClientProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, workspace, user } = await requireActiveWorkspace();

  const project = await getClientProjectById(supabase, workspace.id, id, { userId: user.id, role: workspace.role });
  if (!project) notFound();

  const [sections, tasks, documents, milestones, blockers, activity, taskMembers, customFields, customValues, tickets, profiles, prospects] = await Promise.all([
    getProjectSections(supabase, id),
    getProjectTasks(supabase, id),
    getProjectDocuments(supabase, id),
    getProjectMilestones(supabase, id),
    getProjectBlockers(supabase, id),
    getProjectActivity(supabase, id),
    getProjectTaskMembers(supabase, id),
    getProjectCustomFields(supabase, id),
    getProjectCustomValues(supabase, id),
    listWorkspaceTickets(supabase, workspace.id, { projectId: id }),
    getProfiles(supabase, workspace.id),
    getProspects(supabase, workspace.id),
  ]);

  const progress = computeClientProjectProgress(tasks);

  const canViewPortalTab = await can(supabase, workspace.id, user.id, "portal.configure");
  const [portalConfig, portalMembers, timelineEvents, approvals, shareableTasks, shareableMilestones, shareableDocuments] = canViewPortalTab.allowed
    ? await Promise.all([
        getPortalConfig(supabase, id),
        getPortalMembers(supabase, id),
        getTimelineEvents(supabase, id),
        getApprovals(supabase, id),
        getShareableTasks(supabase, id),
        getShareableMilestones(supabase, id),
        getShareableDocuments(supabase, id),
      ])
    : [null, [], [], [], [], [], []];

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <ClientProjectHeader project={project} progress={progress} profiles={profiles} prospects={prospects} />

      <ProjectWorkspace
        project={project}
        progress={progress}
        sections={sections}
        tasks={tasks}
        documents={documents}
        milestones={milestones}
        blockers={blockers}
        activity={activity}
        taskMembers={taskMembers}
        customFields={customFields}
        customValues={customValues}
        tickets={tickets}
        profiles={profiles}
        currentUserId={user.id}
        canViewPortalTab={canViewPortalTab.allowed}
        portalConfig={portalConfig}
        portalMembers={portalMembers}
        timelineEvents={timelineEvents}
        approvals={approvals}
        shareableTasks={shareableTasks}
        shareableMilestones={shareableMilestones}
        shareableDocuments={shareableDocuments}
      />
    </div>
  );
}
