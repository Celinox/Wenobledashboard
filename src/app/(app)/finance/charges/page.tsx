import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getFinanceCategories, getFinanceExpenses } from "@/lib/finance/queries";
import { ChargesView } from "../_components/charges-view";

export default async function FinanceChargesPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [expenses, categories] = await Promise.all([getFinanceExpenses(supabase, workspace.id), getFinanceCategories(supabase, workspace.id)]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Charges</h1>
        <p className="text-sm text-muted-foreground">Fournisseur, montant HT/TVA/TTC, périodicité — indépendant de la transaction bancaire correspondante.</p>
      </div>
      <ChargesView expenses={expenses} categories={categories.filter((c) => c.category_type === "expense")} />
    </div>
  );
}
