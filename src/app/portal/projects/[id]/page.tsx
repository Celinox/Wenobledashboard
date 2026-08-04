import { requirePortalProjectAccess } from "@/lib/portal/session";
import {
  getPortalApprovals,
  getPortalDocuments,
  getPortalMilestones,
  getPortalProjectOverview,
  getPortalTasks,
  getPortalTimeline,
} from "@/lib/portal/portal-queries";
import { PortalHeader } from "@/app/portal/_components/portal-header";
import { PortalProjectView } from "./_components/portal-project-view";

export default async function PortalProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, portalUser, membership } = await requirePortalProjectAccess(id);

  const [{ project, portal }, timeline, milestones, tasks, documents, approvals] = await Promise.all([
    getPortalProjectOverview(supabase, id),
    getPortalTimeline(supabase, id),
    getPortalMilestones(supabase, id),
    getPortalTasks(supabase, id),
    getPortalDocuments(supabase, id),
    getPortalApprovals(supabase, id),
  ]);

  const userName = [portalUser.first_name, portalUser.last_name].filter(Boolean).join(" ") || portalUser.email;

  return (
    <div>
      <PortalHeader userName={userName} />
      <PortalProjectView
        projectId={id}
        project={project}
        portal={portal}
        timeline={timeline}
        milestones={milestones}
        tasks={tasks}
        documents={documents}
        approvals={approvals}
        memberRole={membership.role}
      />
    </div>
  );
}
