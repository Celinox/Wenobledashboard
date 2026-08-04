import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getFinanceCategories } from "@/lib/finance/queries";
import { getQontoConnection } from "@/lib/qonto/actions";
import { isQontoConfigured } from "@/lib/qonto/oauth";
import { QontoConnectionPanel } from "../_components/qonto-connection-panel";
import { CategoriesPanel } from "../_components/categories-panel";

export default async function FinanceParametresPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [connection, categories] = await Promise.all([getQontoConnection(supabase, workspace.id), getFinanceCategories(supabase, workspace.id)]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Paramètres financiers</h1>
        <p className="text-sm text-muted-foreground">Connexion bancaire et catégories — chaque catégorie déclare explicitement son traitement EBITDA.</p>
      </div>

      <QontoConnectionPanel connection={connection} isConfigured={isQontoConfigured()} />
      <CategoriesPanel categories={categories} />
    </div>
  );
}
