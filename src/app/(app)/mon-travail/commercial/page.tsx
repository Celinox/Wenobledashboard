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

// Même raisonnement que RECENT_ACTIVITY_ENTITY_CAP dans queries.ts : un
// propriétaire avec beaucoup d'affaires ouvertes (import Pipedrive) peut
// produire un filtre .in(deal_id, ...) assez long pour être rejeté par
// Supabase ("Bad Request", corps non-JSON). On limite aux affaires les plus
// proches de leur date de clôture — déjà l'ordre de openDeals.
const OPEN_DEALS_ID_CAP = 200;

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

  const dealIds = openDeals.slice(0, OPEN_DEALS_ID_CAP).map((d) => d.id);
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
  } catch (err) {
    // Capture large : les erreurs Postgrest ont message/details/hint/code
    // mais peuvent aussi arriver comme objet brut selon où elles sont levées
    // — on affiche tout ce qui est exploitable plutôt que de deviner.
    const raw = err as Record<string, unknown> & { message?: string; stack?: string };
    const details = {
      constructorName: err?.constructor?.name,
      message: raw?.message,
      code: raw?.code,
      details: raw?.details,
      hint: raw?.hint,
      status: raw?.status,
      stack: typeof raw?.stack === "string" ? raw.stack.split("\n").slice(0, 5).join("\n") : undefined,
    };
    return (
      <div className="p-8 text-muted-foreground">
        <p>Cette page n&apos;a pas pu charger ses données.</p>
        <pre className="mt-2 whitespace-pre-wrap rounded-md bg-destructive/10 p-3 font-mono text-xs text-destructive">
          {JSON.stringify(details, null, 2)}
        </pre>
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
