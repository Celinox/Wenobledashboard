import { History } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getCrmHistoryDeals } from "@/lib/crm/deal-lifecycle";
import { EmptyState } from "@/components/crm/empty-state";
import { CrmHistoryTable } from "./_components/crm-history-table";

export default async function CrmHistoriquePage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const deals = await getCrmHistoryDeals(supabase, workspace.id);

  return (
    <div className="flex h-full flex-col gap-4 p-8">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Historique CRM</h1>
        <p className="text-sm text-muted-foreground">
          Affaires perdues avant tout passage en Vente, ou rouvertes depuis — rien n&apos;est
          supprimé. Les affaires transférées vers Vente n&apos;apparaissent jamais ici.
        </p>
      </div>

      {deals.length === 0 ? (
        <EmptyState
          icon={History}
          title="Aucune affaire perdue pour l'instant"
          description="Les affaires perdues avant leur passage en Vente apparaîtront ici."
        />
      ) : (
        <CrmHistoryTable deals={deals} />
      )}
    </div>
  );
}
