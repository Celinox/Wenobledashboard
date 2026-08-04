import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getFinanceCategories, getFinanceTransactions } from "@/lib/finance/queries";
import { TransactionsView } from "../_components/transactions-view";

export default async function FinanceTransactionsPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter } = await searchParams;
  const { supabase, workspace } = await requireActiveWorkspace();

  const [transactions, categories] = await Promise.all([
    getFinanceTransactions(supabase, workspace.id, {
      onlyMissingAttachments: filter === "missing_attachments",
      onlyUnverified: filter === "unverified",
    }),
    getFinanceCategories(supabase, workspace.id),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Transactions</h1>
        <p className="text-sm text-muted-foreground">Catégorise, vérifie et relie chaque transaction — provenance affichée pour chaque ligne.</p>
      </div>
      <TransactionsView transactions={transactions} categories={categories} />
    </div>
  );
}
