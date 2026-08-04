import { AlertTriangle } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function BlocagesPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={AlertTriangle}
        title="Blocages — à venir (Phase 2)"
        description="Le registre des blocages (propriétaire, gravité, personne pouvant débloquer) arrivera après les réunions et décisions, une fois le socle stabilisé."
      />
    </div>
  );
}
