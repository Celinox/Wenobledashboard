import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getFinanceAlerts, getFinanceCategories, getFinanceOverview, getTransactionsToValidate } from "@/lib/finance/queries";
import { getCategoryBreakdown, getMonthlySeries } from "@/lib/finance/monthly-analytics";
import { getOrCreatePeriod, derivePeriodDisplayStatus, PERIOD_DISPLAY_STATUS_LABELS } from "@/lib/finance/periods";
import { getKpiTransactions } from "@/lib/finance/analytics";
import { ToValidateList } from "./_components/to-validate-list";
import { FinanceOverviewCharts } from "./_components/finance-overview-charts";
import { KpiDrilldownSheet } from "./_components/kpi-drilldown-sheet";

function formatAmount(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

function formatVariation(current: number, previous: number | null): string | null {
  if (previous == null) return null;
  if (previous === 0) return null;
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  const sign = pct >= 0 ? "+" : "";
  return `${sign}${pct.toFixed(0)} % vs mois précédent`;
}

type KpiStatus = "reliable" | "partial" | "unavailable";

function Indicator({
  label,
  value,
  sub,
  status,
}: {
  label: string;
  value: string;
  sub?: string | null;
  status: KpiStatus;
}) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${status === "unavailable" ? "text-muted-foreground" : ""}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
      <p
        className={`mt-1 text-[10px] uppercase tracking-wide ${
          status === "reliable" ? "text-success" : status === "partial" ? "text-accent-orange" : "text-muted-foreground"
        }`}
      >
        {status === "reliable" ? "Fiable" : status === "partial" ? "Partiel" : "Non disponible"}
      </p>
    </div>
  );
}

export default async function FinanceOverviewPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const [overview, alerts, toValidate, categories, monthlySeries, categoryBreakdown, period, cashInTx, cashOutTx, ebitdaTx] = await Promise.all([
    getFinanceOverview(supabase, workspace.id),
    getFinanceAlerts(supabase, workspace.id),
    getTransactionsToValidate(supabase, workspace.id),
    getFinanceCategories(supabase, workspace.id),
    getMonthlySeries(supabase, workspace.id, 12),
    getCategoryBreakdown(supabase, workspace.id, monthStart),
    getOrCreatePeriod(supabase, workspace.id, monthStart),
    getKpiTransactions(supabase, workspace.id, monthStart, "cashIn"),
    getKpiTransactions(supabase, workspace.id, monthStart, "cashOut"),
    getKpiTransactions(supabase, workspace.id, monthStart, "ebitda"),
  ]);
  const monthParam = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, "0")}`;
  const displayStatus = derivePeriodDisplayStatus(period, monthStart);

  const { current, previous } = overview;
  const ebitdaMargin = current.cashIn > 0 ? (current.ebitdaIncluded / current.cashIn) * 100 : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Finance — Vue d&apos;ensemble</h1>
          <p className="text-sm text-muted-foreground">
            Outil de pilotage et de gestion — ne remplace pas la comptabilité officielle. Chaque chiffre indique sa fiabilité.
          </p>
        </div>
        <Link
          href={`/finance/analyse-mensuelle?month=${monthParam}`}
          className="rounded-full border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-surface-subtle"
        >
          Mois en cours : {PERIOD_DISPLAY_STATUS_LABELS[displayStatus]}
        </Link>
      </div>

      {!overview.lastSyncAt && (
        <div className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            Aucune connexion bancaire synchronisée. <Link href="/finance/parametres" className="underline">Connecter Qonto</Link> pour alimenter automatiquement les transactions,
            ou saisir des transactions manuellement en attendant.
          </span>
        </div>
      )}

      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Les 8 indicateurs essentiels</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Indicator
            label="Trésorerie bancaire"
            value={overview.currentBalance != null ? formatAmount(overview.currentBalance) : "—"}
            sub={overview.lastSyncAt ? `Synchronisé ${new Date(overview.lastSyncAt).toLocaleDateString("fr-FR")}` : undefined}
            status={overview.currentBalance != null ? "reliable" : "unavailable"}
          />
          <KpiDrilldownSheet label="Encaissements" field="revenue" series={monthlySeries} transactions={cashInTx}>
            <Indicator
              label="Encaissements du mois"
              value={formatAmount(current.cashIn)}
              sub={formatVariation(current.cashIn, previous?.cashIn ?? null)}
              status="reliable"
            />
          </KpiDrilldownSheet>
          <KpiDrilldownSheet label="Charges" field="expenses" series={monthlySeries} transactions={cashOutTx}>
            <Indicator
              label="Charges du mois"
              value={formatAmount(current.cashOut)}
              sub={formatVariation(current.cashOut, previous?.cashOut ?? null)}
              status="reliable"
            />
          </KpiDrilldownSheet>
          <KpiDrilldownSheet label="EBITDA" field="ebitda" series={monthlySeries} transactions={ebitdaTx}>
            <Indicator
              label="EBITDA du mois"
              value={formatAmount(current.ebitdaIncluded)}
              sub={current.toReviewCount > 0 ? `${current.toReviewCount} transaction(s) à catégoriser` : formatVariation(current.ebitdaIncluded, previous?.ebitdaIncluded ?? null)}
              status={current.toReviewCount > 0 ? "partial" : "reliable"}
            />
          </KpiDrilldownSheet>
          <Indicator
            label="Marge EBITDA"
            value={ebitdaMargin != null ? `${ebitdaMargin.toFixed(0)} %` : "—"}
            status={ebitdaMargin != null && current.toReviewCount === 0 ? "reliable" : "partial"}
          />
          <Indicator label="Reste à encaisser" value="—" sub="Nécessite le suivi des encaissements (à venir)" status="unavailable" />
          <Indicator label="Décaissements prévus à 30 jours" value="—" sub="Nécessite la trésorerie prévisionnelle (à venir)" status="unavailable" />
          <Indicator label="Trésorerie prévisionnelle à 90 jours" value="—" sub="Nécessite la trésorerie prévisionnelle (à venir)" status="unavailable" />
        </div>
      </div>

      <FinanceOverviewCharts monthlySeries={monthlySeries} categoryBreakdown={categoryBreakdown} />

      <ToValidateList transactions={toValidate} categories={categories} />

      {alerts.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Attention requise</h2>
          <div className="space-y-2">
            {alerts.map((a) => (
              <Link
                key={a.key}
                href={a.href}
                className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm hover:bg-surface-subtle"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                  <div>
                    <p className="font-medium text-foreground">{a.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.reason}
                      {a.date && ` · ${new Date(a.date).toLocaleDateString("fr-FR")}`}
                    </p>
                    <p className="text-xs text-accent-orange">{a.action}</p>
                  </div>
                </div>
                {a.amount != null && <span className="shrink-0 font-medium text-foreground">{formatAmount(a.amount)}</span>}
              </Link>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Trésorerie prévisionnelle, encaissements attendus, rentabilité par projet, BFR, CAF et scénarios d&apos;investissement arrivent dans les phases suivantes de ce
        module.
      </p>
    </div>
  );
}
