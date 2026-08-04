import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getClientProjectTemplates } from "@/lib/client-projects/queries";
import { EmptyState } from "@/components/crm/empty-state";
import { LayoutTemplate } from "lucide-react";
import { CreateTemplateDialog } from "./_components/create-template-dialog";

export default async function ClientProjectTemplatesPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const templates = await getClientProjectTemplates(supabase, workspace.id);

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Modèles</h1>
          <p className="text-sm text-muted-foreground">
            Structures de projet réutilisables — le contenu détaillé (sections, tâches, jalons) arrivera dans une
            prochaine version.
          </p>
        </div>
        <CreateTemplateDialog />
      </div>

      {templates.length === 0 ? (
        <EmptyState
          icon={LayoutTemplate}
          title="Aucun modèle de projet n'a encore été créé."
          description="Crée un modèle pour préparer la structuration future de tes projets récurrents."
        />
      ) : (
        <div className="space-y-2">
          {templates.map((t) => (
            <div key={t.id} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium text-foreground">{t.name}</p>
              {t.description && <p className="text-sm text-muted-foreground">{t.description}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
