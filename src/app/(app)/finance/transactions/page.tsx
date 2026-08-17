import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getFinanceCategories, getFinanceTransactions } from "@/lib/finance/queries";
import { TransactionsView } from "../_components/transactions-view";

const PAGE_SIZE = 50;

export default async function FinanceTransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; category?: string; page?: string; direction?: string; chargeType?: string }>;
}) {
  const { filter, category, page: pageParam, direction, chargeType } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);
  const { supabase, workspace } = await requireActiveWorkspace();

  const [{ transactions, totalCount }, categories] = await Promise.all([
    getFinanceTransactions(supabase, workspace.id, {
      onlyMissingAttachments: filter === "missing_attachments",
      onlyUnverified: filter === "unverified",
      categoryId: category,
      direction: direction === "credit" || direction === "debit" ? direction : undefined,
      chargeType,
      page,
      pageSize: PAGE_SIZE,
    }),
    getFinanceCategories(supabase, workspace.id),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Transactions</h1>
        <p className="text-sm text-muted-foreground">Catégorise, vérifie et relie chaque transaction — provenance affichée pour chaque ligne.</p>
      </div>
      <TransactionsView
        transactions={transactions}
        categories={categories}
        totalCount={totalCount}
        page={page}
        pageSize={PAGE_SIZE}
        filter={filter}
        category={category}
        direction={direction}
        chargeType={chargeType}
      />
    </div>
  );
}
