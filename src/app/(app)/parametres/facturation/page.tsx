import { CreditCard } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function ParametresFacturationPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={CreditCard}
        title="Facturation — à venir"
        description="Plan, moyen de paiement et factures du workspace seront disponibles ici prochainement."
      />
    </div>
  );
}
