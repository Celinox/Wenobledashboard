import { History } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles } from "@/lib/crm/queries";
import { getSalesHistoryDeals } from "@/lib/sales/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { SalesHistoryTable } from "./_components/sales-history-table";

export default async function VentesHistoriquePage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [deals, profiles] = await Promise.all([
    getSalesHistoryDeals(supabase, workspace.id),
    getProfiles(supabase, workspace.id),
  ]);

  return (
    <div className="flex h-full flex-col gap-4 p-8">
      <div>
        <h1 className="font-heading text-2xl font-bold text-foreground">Historique Vente</h1>
        <p className="text-sm text-muted-foreground">
          Affaires gagnées ou perdues dans le Pipeline Vente — vente réellement remportée ou
          définitivement perdue, distinct de l&apos;Historique CRM.
        </p>
      </div>

      {deals.length === 0 ? (
        <EmptyState
          icon={History}
          title="Aucune affaire clôturée dans Vente pour l'instant"
          description="Les affaires gagnées ou perdues dans le Pipeline Vente apparaîtront ici."
        />
      ) : (
        <SalesHistoryTable deals={deals} profiles={profiles} />
      )}
    </div>
  );
}
