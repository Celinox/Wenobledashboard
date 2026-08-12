import { requireActiveWorkspace } from "@/lib/workspace/session";
import {
  getExtendedSeries,
  getCashTrajectory,
  getCategoryEvolution,
  getTopVendors,
  getYoYComparison,
  getMovingAverage,
  type RangePreset,
} from "@/lib/finance/analytics";
import { SimpleLineChart, type LineSeries } from "@/components/crm/charts/line-chart";
import { SimpleBarChart } from "@/components/crm/charts/bar-chart";
import { RangeToggle } from "../_components/range-toggle";
import { DataProvenanceBadge } from "../_components/data-provenance-badge";

const RANGE_VALUES: RangePreset[] = ["3M", "6M", "12M", "24M", "YTD", "ALL"];

function shortLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
}

const CHART_COLORS = ["var(--accent-orange)", "var(--accent-purple)", "var(--success)", "var(--warning)", "var(--destructive)", "var(--muted-foreground)"];

export default async function FinanceTrendsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rangeParam } = await searchParams;
  const range: RangePreset = RANGE_VALUES.includes(rangeParam as RangePreset) ? (rangeParam as RangePreset) : "12M";
  const { supabase, workspace } = await requireActiveWorkspace();

  const now = new Date();
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const [series, trajectory, categoryEvolution, topVendors, yoy] = await Promise.all([
    getExtendedSeries(supabase, workspace.id, range),
    getCashTrajectory(supabase, workspace.id, range),
    getCategoryEvolution(supabase, workspace.id, range),
    getTopVendors(supabase, workspace.id, range, 10),
    getYoYComparison(supabase, workspace.id, currentMonthStart),
  ]);

  const movingAvgEbitda = getMovingAverage(series, "ebitda", 3);
  const labels = series.map((m) => shortLabel(m.month));

  const trendSeries: LineSeries[] = [
    { label: "CA", color: "var(--accent-orange)", values: series.map((m) => m.revenue) },
    { label: "Charges", color: "var(--destructive)", values: series.map((m) => m.expenses) },
    { label: "EBITDA", color: "var(--success)", values: series.map((m) => m.ebitda) },
    { label: "EBITDA (moy. mobile 3m)", color: "var(--muted-foreground)", values: movingAvgEbitda.map((p) => p.value ?? 0) },
  ];

  const trajectorySeries: LineSeries[] = [{ label: "Solde reconstruit", color: "var(--accent-purple)", values: trajectory.map((p) => p.endBalance) }];

  const categorySeries: LineSeries[] = categoryEvolution.series.map((s, i) => ({ label: s.categoryName, color: CHART_COLORS[i % CHART_COLORS.length], values: s.values }));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Tendances</h1>
          <p className="text-sm text-muted-foreground">Évolutions, comparaisons et trajectoire de trésorerie sur la plage sélectionnée.</p>
        </div>
        <RangeToggle basePath="/finance/tendances" active={range} />
      </div>

      <div className="rounded-lg border border-border p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">CA / Charges / EBITDA</h2>
          <DataProvenanceBadge provenance="real" />
        </div>
        {series.length === 0 ? <p className="text-sm text-muted-foreground">Aucune donnée sur cette plage.</p> : <SimpleLineChart labels={labels} series={trendSeries} height={200} />}
      </div>

      <div className="rounded-lg border border-border p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Trajectoire de trésorerie (fin de mois)</h2>
          <DataProvenanceBadge provenance="computed" />
        </div>
        <p className="mb-2 text-xs text-muted-foreground">
          Reconstruite à partir du solde bancaire réel actuel et des flux nets mensuels — seul le mois en cours reflète un solde bancaire réel, les mois précédents sont
          une estimation rétrospective.
        </p>
        {trajectory.length === 0 ? <p className="text-sm text-muted-foreground">Aucune donnée.</p> : <SimpleLineChart labels={labels} series={trajectorySeries} height={180} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Évolution des principales catégories de charges</h2>
          {categorySeries.length === 0 ? <p className="text-sm text-muted-foreground">Aucune charge catégorisée sur cette plage.</p> : <SimpleLineChart labels={labels} series={categorySeries} height={180} />}
        </div>

        <div className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Top 10 fournisseurs</h2>
          {topVendors.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune charge sur cette plage.</p>
          ) : (
            <SimpleBarChart
              labels={topVendors.map((v) => v.name)}
              series={[{ label: "Montant", color: "var(--accent-orange)", values: topVendors.map((v) => v.total) }]}
              height={220}
            />
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Comparaison N-1 (même mois, année précédente)</h2>
        <div className="grid grid-cols-3 gap-3 text-sm">
          <p>
            <span className="text-muted-foreground">CA : </span>
            <span className="font-medium text-foreground">{yoy.revenuePctYoY != null ? `${yoy.revenuePctYoY >= 0 ? "+" : ""}${yoy.revenuePctYoY.toFixed(0)} %` : "—"}</span>
          </p>
          <p>
            <span className="text-muted-foreground">Charges : </span>
            <span className="font-medium text-foreground">{yoy.expensesPctYoY != null ? `${yoy.expensesPctYoY >= 0 ? "+" : ""}${yoy.expensesPctYoY.toFixed(0)} %` : "—"}</span>
          </p>
          <p>
            <span className="text-muted-foreground">EBITDA : </span>
            <span className="font-medium text-foreground">{yoy.ebitdaPctYoY != null ? `${yoy.ebitdaPctYoY >= 0 ? "+" : ""}${yoy.ebitdaPctYoY.toFixed(0)} %` : "—"}</span>
          </p>
        </div>
        {yoy.revenuePctYoY == null && <p className="mt-2 text-xs text-muted-foreground">Pas assez d&apos;historique (même mois l&apos;an dernier non synchronisé) pour comparer.</p>}
      </div>

      <p className="text-xs text-muted-foreground">
        Toutes les figures calculées se basent uniquement sur les transactions réellement synchronisées ou saisies — jamais une extrapolation présentée comme un
        historique réel.
      </p>
    </div>
  );
}
