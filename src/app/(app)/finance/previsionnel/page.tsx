import { requireActiveWorkspace } from "@/lib/workspace/session";
import { canManageFinanceAdmin } from "@/lib/finance/permissions";
import {
  getForecastAssumptions,
  computeForecast,
  getCashForecast13Weeks,
  getRunway,
  getBreakEvenPoint,
  getCostStructure,
  getCostDriftAlerts,
  type ForecastScenarioKey,
} from "@/lib/finance/forecast";
import { SimpleLineChart, type LineSeries } from "@/components/crm/charts/line-chart";
import { ForecastAssumptionsForm } from "../_components/forecast-assumptions-form";
import { DataProvenanceBadge } from "../_components/data-provenance-badge";

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

const SCENARIO_LABELS: Record<ForecastScenarioKey, string> = { prudent: "Prudent", central: "Central", optimiste: "Optimiste" };
const SCENARIO_ORDER: ForecastScenarioKey[] = ["prudent", "central", "optimiste"];

function monthShortLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
}

export default async function FinanceForecastPage() {
  const { supabase, workspace } = await requireActiveWorkspace();

  const [assumptions, forecast, cashForecast, runway, breakEven, costStructure, driftAlerts] = await Promise.all([
    getForecastAssumptions(supabase, workspace.id),
    computeForecast(supabase, workspace.id, 6),
    getCashForecast13Weeks(supabase, workspace.id),
    getRunway(supabase, workspace.id),
    getBreakEvenPoint(supabase, workspace.id, 12),
    getCostStructure(supabase, workspace.id, 6),
    getCostDriftAlerts(supabase, workspace.id),
  ]);

  const canManage = canManageFinanceAdmin(workspace.role);
  const months = forecast.central.map((p) => monthShortLabel(p.month));

  const ebitdaSeries: LineSeries[] = SCENARIO_ORDER.map((scenario, i) => ({
    label: SCENARIO_LABELS[scenario],
    color: i === 0 ? "var(--warning)" : i === 1 ? "var(--accent-orange)" : "var(--success)",
    values: forecast[scenario].map((p) => p.ebitda),
  }));

  const cashForecastSeries: LineSeries[] = [{ label: "Solde projeté", color: "var(--accent-purple)", values: cashForecast.map((p) => p.balance) }];

  const breakEvenLabels = breakEven.map((p) => monthShortLabel(p.month));
  const breakEvenSeries: LineSeries[] = [
    { label: "CA réalisé", color: "var(--accent-orange)", values: breakEven.map((p) => p.realizedRevenue) },
    { label: "Point mort", color: "var(--destructive)", values: breakEven.map((p) => p.breakEvenRevenue ?? 0) },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Prévisionnel</h1>
        <p className="text-sm text-muted-foreground">Projections basées sur des hypothèses éditables et des charges réellement détectées — jamais présenté comme un chiffre réel.</p>
      </div>

      <ForecastAssumptionsForm assumptions={assumptions} canManage={canManage} />

      <div className="rounded-lg border border-border p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">EBITDA projeté — 3 scénarios (6 mois)</h2>
          <DataProvenanceBadge provenance="forecast" />
        </div>
        <SimpleLineChart labels={months} series={ebitdaSeries} height={200} />
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          {SCENARIO_ORDER.map((scenario) => {
            const last = forecast[scenario][forecast[scenario].length - 1];
            return (
              <div key={scenario} className="rounded-lg border border-border p-3">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{SCENARIO_LABELS[scenario]}</p>
                <p className="mt-1 font-semibold text-foreground">{formatAmount(last.ebitda)}</p>
                <p className="text-xs text-muted-foreground">EBITDA à 6 mois</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-lg border border-border p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Trésorerie — 13 semaines</h2>
          <DataProvenanceBadge provenance="forecast" />
        </div>
        <SimpleLineChart labels={cashForecast.map((p) => monthShortLabel(p.weekStart))} series={cashForecastSeries} height={180} />
      </div>

      {runway && (
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-destructive">Runway</h2>
          <p className="mt-1 text-2xl font-semibold text-foreground">{runway.months.toFixed(1)} mois</p>
          <p className="text-xs text-muted-foreground">Cash-flow net moyen négatif sur les 3 derniers mois — estimation au rythme actuel de consommation de trésorerie.</p>
        </div>
      )}

      <div className="rounded-lg border border-border p-4">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Point mort dynamique (12 mois)</h2>
        {breakEven.length === 0 ? <p className="text-sm text-muted-foreground">Pas assez de données.</p> : <SimpleLineChart labels={breakEvenLabels} series={breakEvenSeries} height={180} />}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Structure de coûts (% du CA, 6 mois)</h2>
          <div className="space-y-2">
            {costStructure.map((item) => (
              <div key={item.label} className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">{item.label}</span>
                <span className="font-medium text-foreground">{formatAmount(item.amount)}{item.pctOfRevenue != null && ` · ${item.pctOfRevenue.toFixed(0)}% du CA`}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-border p-4">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Alertes de dérive de coûts</h2>
          {driftAlerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune dérive détectée (seuil : +20% vs moyenne des 5 mois précédents).</p>
          ) : (
            <ul className="space-y-1.5">
              {driftAlerts.map((a) => (
                <li key={a.categoryName} className="text-sm">
                  <span className="text-foreground">{a.categoryName}</span>
                  <span className="text-destructive"> · +{a.driftPct.toFixed(0)}%</span>
                  <span className="text-xs text-muted-foreground"> ({formatAmount(a.currentAmount)} vs moyenne {formatAmount(a.historicalAverage)})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
