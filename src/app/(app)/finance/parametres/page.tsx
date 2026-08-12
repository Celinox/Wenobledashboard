import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getClassificationRules, getFinanceCategories } from "@/lib/finance/queries";
import { getQontoConnection } from "@/lib/qonto/actions";
import { isQontoConfigured } from "@/lib/qonto/oauth";
import { QontoConnectionPanel } from "../_components/qonto-connection-panel";
import { QontoSyncPanel } from "../_components/qonto-sync-panel";
import { CategoriesPanel } from "../_components/categories-panel";
import { ClassificationRulesPanel } from "../_components/classification-rules-panel";
import { ResetTransactionsPanel } from "../_components/reset-transactions-panel";

export default async function FinanceParametresPage({
  searchParams,
}: {
  searchParams: Promise<{ qonto_error?: string; qonto_connected?: string }>;
}) {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [connection, categories, rules] = await Promise.all([
    getQontoConnection(supabase, workspace.id),
    getFinanceCategories(supabase, workspace.id),
    getClassificationRules(supabase, workspace.id),
  ]);
  const { qonto_error: qontoError, qonto_connected: qontoConnected } = await searchParams;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Paramètres financiers</h1>
        <p className="text-sm text-muted-foreground">Connexion bancaire et catégories — chaque catégorie déclare explicitement son traitement EBITDA.</p>
      </div>

      <QontoConnectionPanel
        connection={connection}
        isConfigured={isQontoConfigured()}
        qontoError={qontoError}
        qontoConnected={qontoConnected === "1"}
      />
      {connection && <QontoSyncPanel />}
      <CategoriesPanel categories={categories} />
      <ClassificationRulesPanel rules={rules} categories={categories} />
      <ResetTransactionsPanel />
    </div>
  );
}
