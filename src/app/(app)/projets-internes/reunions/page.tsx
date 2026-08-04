import { Video } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function ReunionsPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={Video}
        title="Réunions — à venir (Phase 2)"
        description="Le suivi des réunions internes (import Fireflies, résumés, décisions, actions) arrivera une fois le socle Projets/DRI/Tâches stabilisé."
      />
    </div>
  );
}
