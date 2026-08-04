import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import {
  getCurrentProfileId,
  getTasksForAssignee,
  getOpenDealsForOwner,
  getRecentActivityForOwner,
  getTasksByDealIds,
  getLastActivityDatesByDealIds,
  getProfiles,
} from "@/lib/crm/queries";
import { getAttentionReason } from "@/lib/crm/deal-attention";
import { MonTravailView } from "./_components/mon-travail-view";

async function loadMonTravailData(
  supabase: SupabaseClient,
  currentProfileId: string,
  workspaceId: string
) {
  const [tasks, openDeals, recentActivity, profiles] = await Promise.all([
    getTasksForAssignee(supabase, currentProfileId, workspaceId),
    getOpenDealsForOwner(supabase, currentProfileId, workspaceId),
    getRecentActivityForOwner(supabase, currentProfileId, workspaceId),
    getProfiles(supabase, workspaceId),
  ]);

  const dealIds = openDeals.map((d) => d.id);
  const [tasksForMyDeals, lastActivityByDeal] = await Promise.all([
    getTasksByDealIds(supabase, dealIds),
    getLastActivityDatesByDealIds(supabase, dealIds),
  ]);

  const dealsNeedingAction = openDeals
    .map((deal) => ({
      deal,
      reason: getAttentionReason(deal, {
        tasksForDeal: tasksForMyDeals.filter((t) => t.deal_id === deal.id),
        lastActivityAt: lastActivityByDeal[deal.id] ?? null,
      }),
    }))
    .filter((entry): entry is { deal: (typeof openDeals)[number]; reason: string } => !!entry.reason);

  return { tasks, openDeals, recentActivity, profiles, dealsNeedingAction };
}

export default async function MonTravailPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const currentProfileId = await getCurrentProfileId(supabase);

  if (!currentProfileId) {
    return <div className="p-8 text-muted-foreground">Utilisateur introuvable.</div>;
  }

  let data: Awaited<ReturnType<typeof loadMonTravailData>>;
  try {
    data = await loadMonTravailData(supabase, currentProfileId, workspace.id);
  } catch {
    return (
      <div className="p-8 text-muted-foreground">
        Cette page nécessite la mise à jour de la base de données (migration
        0003_activity_notes_tasks.sql). Reviens une fois qu&apos;elle aura été appliquée.
      </div>
    );
  }

  return (
    <MonTravailView
      tasks={data.tasks}
      openDeals={data.openDeals}
      dealsNeedingAction={data.dealsNeedingAction}
      recentActivity={data.recentActivity}
      profiles={data.profiles}
      currentProfileId={currentProfileId}
    />
  );
}
