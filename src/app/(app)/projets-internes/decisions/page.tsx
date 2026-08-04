import { Gavel } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function DecisionsPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={Gavel}
        title="Décisions — à venir (Phase 2)"
        description="Le registre des décisions (contexte, alternatives, impact, statut) arrivera après les réunions, une fois le socle stabilisé."
      />
    </div>
  );
}
