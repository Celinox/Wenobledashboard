import Link from "next/link";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getFinanceCategories, getFinanceExpenses, getFinanceTransactions, getTransactionsToValidate } from "@/lib/finance/queries";
import { getChargeTypeBreakdown } from "@/lib/finance/finance-engine";
import { getMonthSummary } from "@/lib/finance/monthly-analytics";
import { ChargesOverview } from "../_components/charges-overview";
import { ChargesView } from "../_components/charges-view";
import { TransactionsView } from "../_components/transactions-view";
import { ToValidateList } from "../_components/to-validate-list";

const TABS = [
  { key: "overview", label: "Vue d'ensemble" },
  { key: "transactions", label: "Transactions" },
  { key: "echeances", label: "Échéances attendues" },
  { key: "a-valider", label: "À valider" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const PAGE_SIZE = 50;

export default async function FinanceChargesPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const { tab: tabParam, page: pageParam } = await searchParams;
  const tab: TabKey = (TABS.find((t) => t.key === tabParam)?.key ?? "overview") as TabKey;
  const page = Math.max(1, Number(pageParam) || 1);
  const { supabase, workspace } = await requireActiveWorkspace();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthLabel = monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

  const categories = await getFinanceCategories(supabase, workspace.id);
  const expenseCategories = categories.filter((c) => c.category_type === "expense");

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Charges</h1>
        <p className="text-sm text-muted-foreground">
          Vue analytique des transactions sortantes réellement synchronisées — jamais une base séparée. Les échéances attendues sont distinctes (voir cet onglet).
        </p>
      </div>

      <div className="flex gap-1 border-b border-border">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/finance/charges?tab=${t.key}`}
            className={`border-b-2 px-3 py-2 text-sm ${tab === t.key ? "border-accent-orange font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab === "overview" && <OverviewTab supabase={supabase} workspaceId={workspace.id} monthStart={monthStart} monthLabel={monthLabel} />}
      {tab === "transactions" && <TransactionsTab supabase={supabase} workspaceId={workspace.id} categories={categories} page={page} />}
      {tab === "echeances" && <EcheancesTab supabase={supabase} workspaceId={workspace.id} categories={expenseCategories} />}
      {tab === "a-valider" && <AValiderTab supabase={supabase} workspaceId={workspace.id} categories={categories} />}
    </div>
  );
}

async function OverviewTab({ supabase, workspaceId, monthStart, monthLabel }: { supabase: Awaited<ReturnType<typeof requireActiveWorkspace>>["supabase"]; workspaceId: string; monthStart: Date; monthLabel: string }) {
  const [summary, breakdown] = await Promise.all([getMonthSummary(supabase, workspaceId, monthStart), getChargeTypeBreakdown(supabase, workspaceId, monthStart)]);
  return <ChargesOverview monthLabel={monthLabel} totalExpenses={summary.expenses} breakdown={breakdown} />;
}

async function TransactionsTab({
  supabase,
  workspaceId,
  categories,
  page,
}: {
  supabase: Awaited<ReturnType<typeof requireActiveWorkspace>>["supabase"];
  workspaceId: string;
  categories: Awaited<ReturnType<typeof getFinanceCategories>>;
  page: number;
}) {
  const { transactions, totalCount } = await getFinanceTransactions(supabase, workspaceId, { direction: "debit", page, pageSize: PAGE_SIZE });
  return (
    <TransactionsView
      transactions={transactions}
      categories={categories}
      totalCount={totalCount}
      page={page}
      pageSize={PAGE_SIZE}
      direction="debit"
      basePath="/finance/charges"
      showAddForm={false}
      extraParams={{ tab: "transactions" }}
    />
  );
}

async function EcheancesTab({
  supabase,
  workspaceId,
  categories,
}: {
  supabase: Awaited<ReturnType<typeof requireActiveWorkspace>>["supabase"];
  workspaceId: string;
  categories: Awaited<ReturnType<typeof getFinanceCategories>>;
}) {
  const expenses = await getFinanceExpenses(supabase, workspaceId);
  return <ChargesView expenses={expenses} categories={categories} />;
}

async function AValiderTab({
  supabase,
  workspaceId,
  categories,
}: {
  supabase: Awaited<ReturnType<typeof requireActiveWorkspace>>["supabase"];
  workspaceId: string;
  categories: Awaited<ReturnType<typeof getFinanceCategories>>;
}) {
  const toValidate = await getTransactionsToValidate(supabase, workspaceId);
  const debitOnly = toValidate.filter((t) => t.direction === "debit");
  return <ToValidateList transactions={debitOnly} categories={categories} />;
}
