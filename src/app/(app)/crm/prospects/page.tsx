import { Users } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import {
  getProspects,
  getProfiles,
  getDealsSummary,
  getCurrentProfileId,
} from "@/lib/crm/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { CreateProspectDialog } from "./_components/create-prospect-dialog";
import { ImportProspectsDialog } from "./_components/import-prospects-dialog";
import { ProspectsTable } from "./_components/prospects-table";

export default async function ProspectsPage({
  searchParams,
}: {
  searchParams: Promise<{ prospect?: string }>;
}) {
  const { prospect: openProspectId } = await searchParams;
  const { supabase, workspace } = await requireActiveWorkspace();
  const [prospects, profiles, deals, currentProfileId] = await Promise.all([
    getProspects(supabase, workspace.id),
    getProfiles(supabase, workspace.id),
    getDealsSummary(supabase, workspace.id),
    getCurrentProfileId(supabase),
  ]);

  const dealsByProspect: Record<
    string,
    { id: string; name: string; status: string; current_phase: "crm" | "sales" | "closed" }[]
  > = {};
  for (const deal of deals) {
    if (!dealsByProspect[deal.prospect_id]) dealsByProspect[deal.prospect_id] = [];
    dealsByProspect[deal.prospect_id].push({
      id: deal.id,
      name: deal.name,
      status: deal.status,
      current_phase: deal.current_phase,
    });
  }

  return (
    <div className="p-8">
      <div className="mb-4 flex items-center justify-end gap-2">
        <ImportProspectsDialog />
        <CreateProspectDialog profiles={profiles} currentProfileId={currentProfileId} />
      </div>

      {prospects.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Aucun prospect pour l'instant"
          description="Ajoute ton premier prospect pour commencer à le relier à des affaires."
          action={<CreateProspectDialog profiles={profiles} currentProfileId={currentProfileId} />}
        />
      ) : (
        <ProspectsTable
          prospects={prospects}
          profiles={profiles}
          currentProfileId={currentProfileId}
          dealsByProspect={dealsByProspect}
          openProspectId={openProspectId ?? null}
        />
      )}
    </div>
  );
}
