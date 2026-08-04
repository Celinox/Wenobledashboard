import { Repeat } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProfiles, getProspects, getCurrentProfileId } from "@/lib/crm/queries";
import { getSubscriptions, getAllPaymentPlansWithInstallments } from "@/lib/admin/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { SubscriptionsTable } from "./_components/subscriptions-table";
import { CreateSubscriptionSheet } from "./_components/create-subscription-sheet";

export default async function AbonnementsPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [subscriptions, plans, profiles, prospects, currentProfileId] = await Promise.all([
    getSubscriptions(supabase, workspace.id, { includeArchived: false }),
    getAllPaymentPlansWithInstallments(supabase, workspace.id, { includeArchived: true }),
    getProfiles(supabase, workspace.id),
    getProspects(supabase, workspace.id),
    getCurrentProfileId(supabase),
  ]);

  const prospectOptions = prospects.map((p) => ({
    id: p.id,
    first_name: p.first_name,
    last_name: p.last_name,
    company: p.company,
  }));

  return (
    <div className="space-y-4 p-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold">Abonnements</h1>
          <p className="text-sm text-muted-foreground">
            Revenus récurrents actifs — le MRR affiché est calculé à partir des abonnements
            contractuels, pas seulement des paiements reçus.
          </p>
        </div>
        <CreateSubscriptionSheet
          prospects={prospectOptions}
          profiles={profiles}
          currentProfileId={currentProfileId}
        />
      </div>

      {subscriptions.length === 0 ? (
        <EmptyState
          icon={Repeat}
          title="Aucun abonnement n'a encore été enregistré."
          description="Le MRR apparaîtra lorsque des abonnements actifs seront enregistrés."
          action={
            <CreateSubscriptionSheet
              prospects={prospectOptions}
              profiles={profiles}
              currentProfileId={currentProfileId}
            />
          }
        />
      ) : (
        <SubscriptionsTable
          subscriptions={subscriptions}
          plans={plans}
          profiles={profiles}
          prospects={prospectOptions}
          currentProfileId={currentProfileId}
        />
      )}
    </div>
  );
}
