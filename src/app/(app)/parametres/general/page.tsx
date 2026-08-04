import { SlidersHorizontal } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function ParametresGeneralPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={SlidersHorizontal}
        title="Paramètres généraux — à venir"
        description="Nom du workspace, logo et préférences générales seront configurables ici prochainement."
      />
    </div>
  );
}
