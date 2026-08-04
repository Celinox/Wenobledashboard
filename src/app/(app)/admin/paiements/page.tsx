import { Wallet } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getProspects, getProfiles } from "@/lib/crm/queries";
import { getAllPaymentPlansWithInstallments, getAllPayments, getAllReminders, getSubscriptions } from "@/lib/admin/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { PaymentsDashboard } from "./_components/payments-dashboard";
import { CreatePaymentPlanSheet } from "./_components/create-payment-plan-sheet";
import { RecordPaymentDialog } from "./_components/record-payment-dialog";

export default async function PaiementsPage() {
  const { supabase, user, workspace } = await requireActiveWorkspace();
  const [plans, payments, reminders, prospects, profiles, subscriptions] = await Promise.all([
    getAllPaymentPlansWithInstallments(supabase, workspace.id),
    getAllPayments(supabase, workspace.id),
    getAllReminders(supabase, workspace.id),
    getProspects(supabase, workspace.id),
    getProfiles(supabase, workspace.id),
    getSubscriptions(supabase, workspace.id, { includeArchived: true }),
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
          <h1 className="font-heading text-lg font-semibold">Paiements</h1>
          <p className="text-sm text-muted-foreground">
            Montant total → acompte → échéances → paiements réellement reçus. Le reste à payer est
            toujours calculé depuis les paiements réels, jamais saisi à la main.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RecordPaymentDialog prospects={prospectOptions} plans={plans} />
          <CreatePaymentPlanSheet
            prospects={prospectOptions}
            profiles={profiles}
            subscriptions={subscriptions}
            currentProfileId={user.id}
          />
        </div>
      </div>

      {plans.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="Aucun dossier de paiement pour l'instant."
          description="Crée un suivi de paiement pour commencer à générer un échéancier et enregistrer des encaissements."
        />
      ) : (
        <PaymentsDashboard
          plans={plans}
          payments={payments}
          prospects={prospectOptions}
          profiles={profiles}
          reminders={reminders}
        />
      )}
    </div>
  );
}
