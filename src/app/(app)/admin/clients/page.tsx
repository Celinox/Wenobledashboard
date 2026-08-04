import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function AdminClientsPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={Building2}
        title="Fiche client administrative — à venir"
        description="La situation financière de chaque client (abonnements, montant dû, retards, historique) sera consultable directement depuis sa fiche prospect existante, sans dupliquer de fiche client séparée."
      />
    </div>
  );
}
