import { Settings } from "lucide-react";
import { EmptyState } from "@/components/crm/empty-state";

export default function AdminParametresPage() {
  return (
    <div className="p-8">
      <EmptyState
        icon={Settings}
        title="Paramètres ADMIN — à venir"
        description="Connexions Qonto/facturation, permissions par rôle et export seront configurables ici dans une prochaine étape."
      />
    </div>
  );
}
