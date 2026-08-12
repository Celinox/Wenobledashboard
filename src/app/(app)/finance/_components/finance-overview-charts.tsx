import Link from "next/link";
import { SimpleLineChart } from "@/components/crm/charts/line-chart";
import { DonutChart } from "@/components/crm/charts/donut-chart";
import type { MonthlySummary } from "@/lib/finance/monthly-analytics";
import type { CategoryBreakdownItem } from "@/lib/finance/monthly-analytics";

const DONUT_COLORS = ["var(--accent-orange)", "var(--accent-purple)", "var(--success)", "var(--warning)", "var(--destructive)", "var(--muted-foreground)"];

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

function monthLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { month: "short" });
}

// Graphiques réels sur la Vue d'ensemble — délibérément 2 seulement (§30 : ne
// pas surcharger), le fixe/variable du mois reste un résumé texte plutôt
// qu'un 3e graphique.
export function FinanceOverviewCharts({
  monthlySeries,
  categoryBreakdown,
}: {
  monthlySeries: MonthlySummary[];
  categoryBreakdown: CategoryBreakdownItem[];
}) {
  if (monthlySeries.every((m) => m.revenue === 0 && m.expenses === 0)) return null;

  const currentMonth = monthlySeries[monthlySeries.length - 1];
  const fixedVsVariableTotal = (currentMonth?.fixedExpenses ?? 0) + (currentMonth?.variableExpenses ?? 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-lg border border-border p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Revenus / Charges / EBITDA — 6 derniers mois</h2>
        <SimpleLineChart
          labels={monthlySeries.map((m) => monthLabel(m.month))}
          series={[
            { label: "Revenus", color: "var(--success)", values: monthlySeries.map((m) => m.revenue) },
            { label: "Charges", color: "var(--destructive)", values: monthlySeries.map((m) => m.expenses) },
            { label: "EBITDA", color: "var(--accent-orange)", values: monthlySeries.map((m) => m.ebitda) },
          ]}
        />
        <p className="mt-2 text-[11px] text-muted-foreground">
          Basé sur les transactions synchronisées — un compte avec beaucoup de mouvements peut avoir un historique incomplet tant que la synchronisation ne couvre pas
          toute la période.
        </p>
      </div>

      <div className="rounded-lg border border-border p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Répartition des charges — ce mois-ci</h2>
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

      {currentMonth && fixedVsVariableTotal > 0 && (
        <div className="rounded-lg border border-border p-4 lg:col-span-2">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Charges fixes vs variables — ce mois-ci</h2>
          <div className="flex flex-wrap items-center gap-6 text-sm">
            <p>
              <span className="text-muted-foreground">Fixes : </span>
              <span className="font-medium text-foreground">{formatAmount(currentMonth.fixedExpenses)}</span>
              <span className="text-muted-foreground"> ({Math.round((currentMonth.fixedExpenses / fixedVsVariableTotal) * 100)}%)</span>
            </p>
            <p>
              <span className="text-muted-foreground">Variables : </span>
              <span className="font-medium text-foreground">{formatAmount(currentMonth.variableExpenses)}</span>
              <span className="text-muted-foreground"> ({Math.round((currentMonth.variableExpenses / fixedVsVariableTotal) * 100)}%)</span>
            </p>
            <Link href="/finance/analyse-mensuelle" className="text-xs text-accent-orange hover:underline">
              Voir l&apos;analyse détaillée du mois
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
