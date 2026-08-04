import { ShieldCheck } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function ParametresSecuritePage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={ShieldCheck}
        title="Sécurité — à venir"
        description="Journal d'accès, sessions actives et politiques de sécurité seront configurables ici prochainement."
      />
    </div>
  );
}
