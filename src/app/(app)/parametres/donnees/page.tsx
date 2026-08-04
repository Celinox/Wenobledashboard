import { Database } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function ParametresDonneesPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={Database}
        title="Données — à venir"
        description="Exports, rétention et suppression de données seront configurables ici prochainement."
      />
    </div>
  );
}
