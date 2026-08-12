import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getCategoryBreakdown, getMonthSummary, getMonthlyComparison } from "@/lib/finance/monthly-analytics";
import { getOrCreatePeriod, derivePeriodDisplayStatus, PERIOD_DATE_FIELD_POLICY, type SyncStatus } from "@/lib/finance/periods";
import { canManageFinanceAdmin } from "@/lib/finance/permissions";
import { getCashBridge } from "@/lib/finance/analytics";
import { DonutChart } from "@/components/crm/charts/donut-chart";
import { PeriodStatusPanel } from "../_components/period-status-panel";
import { ComputationDetailSheet } from "../_components/computation-detail-sheet";
import { DataProvenanceBadge } from "../_components/data-provenance-badge";

const DONUT_COLORS = ["var(--accent-orange)", "var(--accent-purple)", "var(--success)", "var(--warning)", "var(--destructive)", "var(--muted-foreground)"];

const SYNC_STATUS_LABELS: Record<SyncStatus, string> = {
  partial: "partielle",
  syncing: "en cours",
  complete: "complète",
  error: "en erreur",
};

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

function formatPct(pct: number | null) {
  if (pct == null) return null;
  const sign = pct >= 0 ? "+" : "";
  return `${sign}${pct.toFixed(0)} % vs mois précédent`;
}

function parseMonthParam(month: string | undefined): Date {
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    return new Date(y, m - 1, 1);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function monthParam(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(d: Date, delta: number) {
  return new Date(d.getFullYear(), d.getMonth() + delta, 1);
}

export default async function FinanceMonthlyAnalysisPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month } = await searchParams;
  const { supabase, workspace } = await requireActiveWorkspace();

  const monthStart = parseMonthParam(month);
  const previousMonthStart = shiftMonth(monthStart, -1);
  const nextMonthStart = shiftMonth(monthStart, 1);
  const isFutureMonth = nextMonthStart.getTime() > new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();

  const [current, previous, categoryBreakdown, period, cashBridge] = await Promise.all([
    getMonthSummary(supabase, workspace.id, monthStart),
    getMonthSummary(supabase, workspace.id, previousMonthStart),
    getCategoryBreakdown(supabase, workspace.id, monthStart),
    getOrCreatePeriod(supabase, workspace.id, monthStart),
    getCashBridge(supabase, workspace.id, monthStart),
  ]);
  const displayStatus = derivePeriodDisplayStatus(period, monthStart);

  const comparison = getMonthlyComparison(current, previous);
  const ebitdaMargin = current.revenue > 0 ? (current.ebitda / current.revenue) * 100 : null;
  const fixedVsVariableTotal = current.fixedExpenses + current.variableExpenses;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Analyse mensuelle</h1>
        <p className="text-sm text-muted-foreground">Résumé calculé depuis les transactions synchronisées — jamais une donnée stockée manuellement.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={`/finance/analyse-mensuelle?month=${monthParam(previousMonthStart)}`} className="rounded-lg border border-border p-1.5 hover:bg-surface-subtle" aria-label="Mois précédent">
            <ChevronLeft className="size-4" />
          </Link>
          <p className="min-w-32 text-center font-medium text-foreground">
            {monthStart.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}
          </p>
          {isFutureMonth ? (
            <span className="rounded-lg border border-border p-1.5 text-muted-foreground opacity-40">
              <ChevronRight className="size-4" />
            </span>
          ) : (
            <Link href={`/finance/analyse-mensuelle?month=${monthParam(nextMonthStart)}`} className="rounded-lg border border-border p-1.5 hover:bg-surface-subtle" aria-label="Mois suivant">
              <ChevronRight className="size-4" />
            </Link>
          )}
        </div>
        <PeriodStatusPanel month={monthParam(monthStart)} displayStatus={displayStatus} canManage={canManageFinanceAdmin(workspace.role)} needsReviewCount={current.toReviewCount} />
      </div>

      <p className="text-xs text-muted-foreground" title={PERIOD_DATE_FIELD_POLICY}>
        Synchro : {SYNC_STATUS_LABELS[period.sync_status]}
        {period.data_quality_score != null && ` · Qualité des données : ${period.data_quality_score}%`}
        {period.first_transaction_fetched_at && period.last_transaction_fetched_at && (
          <> · Transactions du {new Date(period.first_transaction_fetched_at).toLocaleDateString("fr-FR")} au {new Date(period.last_transaction_fetched_at).toLocaleDateString("fr-FR")}</>
        )}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">CA</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(current.revenue)}</p>
          {formatPct(comparison.revenuePct) && <p className="mt-0.5 text-xs text-muted-foreground">{formatPct(comparison.revenuePct)}</p>}
          <ComputationDetailSheet
            label="CA"
            formula="Somme des transactions en encaissement (direction=credit) du mois, selon settled_at."
            inputs={[
              { label: "Transactions créditrices", value: `voir Transactions` },
              { label: "Total CA", value: formatAmount(current.revenue) },
            ]}
          >
            Voir le calcul
          </ComputationDetailSheet>
        </div>
        <div className="rounded-lg border border-border p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Charges</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(current.expenses)}</p>
          {formatPct(comparison.expensesPct) && <p className="mt-0.5 text-xs text-muted-foreground">{formatPct(comparison.expensesPct)}</p>}
        </div>
        <div className="rounded-lg border border-border p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">EBITDA</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(current.ebitda)}</p>
          {formatPct(comparison.ebitdaPct) && <p className="mt-0.5 text-xs text-muted-foreground">{formatPct(comparison.ebitdaPct)}</p>}
          <ComputationDetailSheet
            label="EBITDA"
            formula="Somme des encaissements moins somme des décaissements des catégories dont le traitement EBITDA = « included » (jamais les catégories « to_review » ou « excluded »)."
            inputs={[
              { label: "CA", value: formatAmount(current.revenue) },
              { label: "Charges incluses EBITDA", value: formatAmount(current.expenses) },
              { label: "EBITDA", value: formatAmount(current.ebitda) },
            ]}
          >
            Voir le calcul
          </ComputationDetailSheet>
        </div>
        <div className="rounded-lg border border-border p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Marge EBITDA</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{ebitdaMargin != null ? `${ebitdaMargin.toFixed(0)} %` : "—"}</p>
          {ebitdaMargin != null && (
            <ComputationDetailSheet
              label="Marge EBITDA"
              formula="EBITDA / CA × 100"
              inputs={[
                { label: "EBITDA", value: formatAmount(current.ebitda) },
                { label: "CA", value: formatAmount(current.revenue) },
                { label: "Marge", value: `${ebitdaMargin.toFixed(1)} %` },
              ]}
            >
              Voir le calcul
            </ComputationDetailSheet>
          )}
        </div>
      </div>

      {current.toReviewCount > 0 && (
        <p className="text-xs text-accent-orange">
          {current.toReviewCount} transaction(s) de ce mois restent à valider — les chiffres ci-dessus peuvent évoluer une fois classées.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Répartition des charges</h2>
          {categoryBreakdown.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune charge catégorisée ce mois-ci.</p>
          ) : (
            <DonutChart
              centerLabel="Charges"
              centerValue={formatAmount(categoryBreakdown.reduce((s, c) => s + c.amount, 0))}
              segments={categoryBreakdown.map((c, i) => ({
                label: c.categoryName,
                value: c.amount,
                color: DONUT_COLORS[i % DONUT_COLORS.length],
                href: c.categoryId ? `/finance/transactions?category=${c.categoryId}` : undefined,
              }))}
            />
          )}
        </div>

        <div className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fixe vs variable</h2>
          {fixedVsVariableTotal === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune charge classée fixe/variable ce mois-ci.</p>
          ) : (
            <div className="space-y-2 text-sm">
              <p>
                <span className="text-muted-foreground">Fixes : </span>
                <span className="font-medium text-foreground">{formatAmount(current.fixedExpenses)}</span>
                <span className="text-muted-foreground"> ({Math.round((current.fixedExpenses / fixedVsVariableTotal) * 100)}%)</span>
              </p>
              <p>
                <span className="text-muted-foreground">Variables : </span>
                <span className="font-medium text-foreground">{formatAmount(current.variableExpenses)}</span>
                <span className="text-muted-foreground"> ({Math.round((current.variableExpenses / fixedVsVariableTotal) * 100)}%)</span>
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Pont de trésorerie</h2>
          <DataProvenanceBadge provenance="computed" />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-lg border border-border px-2.5 py-1 text-foreground">Début : {formatAmount(cashBridge.startBalance)}</span>
          <span className="text-muted-foreground">+</span>
          <span className="rounded-lg border border-success/40 bg-success/10 px-2.5 py-1 text-success">{formatAmount(cashBridge.cashIn)}</span>
          <span className="text-muted-foreground">−</span>
          <span className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-destructive">Fixes {formatAmount(cashBridge.fixedOut)}</span>
          <span className="text-muted-foreground">−</span>
          <span className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-1 text-destructive">Variables {formatAmount(cashBridge.variableOut)}</span>
          <span className="text-muted-foreground">=</span>
          <span className="rounded-lg border border-border px-2.5 py-1 font-medium text-foreground">Fin : {formatAmount(cashBridge.endBalance)}</span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Solde de début/fin reconstruit à partir du solde bancaire réel actuel — cf. Tendances pour la méthode complète.</p>
      </div>
    </div>
  );
}
