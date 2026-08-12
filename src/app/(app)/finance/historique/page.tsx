import Link from "next/link";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getExtendedSeries, monthsBackForRange, type RangePreset } from "@/lib/finance/analytics";
import { listPeriods, derivePeriodDisplayStatus, PERIOD_DISPLAY_STATUS_LABELS, type FinancePeriod } from "@/lib/finance/periods";
import { RangeToggle } from "../_components/range-toggle";

const RANGE_VALUES: RangePreset[] = ["3M", "6M", "12M", "24M", "YTD", "ALL"];

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

function monthParam(iso: string) {
  return iso.slice(0, 7);
}

function monthLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

// Historique mensuel + résumé — version simplifiée d'une vue annuelle
// dédiée (pas de page séparée cette phase) : tout est recalculé depuis
// finance_monthly_summary, jamais stocké manuellement.
export default async function FinanceHistoryPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rangeParam } = await searchParams;
  const range: RangePreset = RANGE_VALUES.includes(rangeParam as RangePreset) ? (rangeParam as RangePreset) : "12M";
  const { supabase, workspace } = await requireActiveWorkspace();
  const [series, periods] = await Promise.all([getExtendedSeries(supabase, workspace.id, range), listPeriods(supabase, workspace.id, monthsBackForRange(range))]);
  const withData = series.filter((m) => m.revenue > 0 || m.expenses > 0);
  const periodsByMonth = new Map<string, FinancePeriod>(periods.map((p) => [p.month.slice(0, 7), p]));

  function statusFor(monthIso: string) {
    const monthKey = monthIso.slice(0, 7);
    const period = periodsByMonth.get(monthKey) ?? null;
    const [y, m] = monthKey.split("-").map(Number);
    return derivePeriodDisplayStatus(period, new Date(y, m - 1, 1));
  }

  const totalRevenue = withData.reduce((s, m) => s + m.revenue, 0);
  const totalExpenses = withData.reduce((s, m) => s + m.expenses, 0);
  const totalEbitda = withData.reduce((s, m) => s + m.ebitda, 0);
  const bestMonth = withData.length > 0 ? withData.reduce((best, m) => (m.ebitda > best.ebitda ? m : best)) : null;
  const worstMonth = withData.length > 0 ? withData.reduce((worst, m) => (m.ebitda < worst.ebitda ? m : worst)) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Historique</h1>
          <p className="text-sm text-muted-foreground">
            Basé sur les transactions réellement synchronisées — un historique plus ancien ou incomplet peut manquer si la synchronisation Qonto ne l&apos;a pas
            encore couvert.
          </p>
        </div>
        <RangeToggle basePath="/finance/historique" active={range} />
      </div>

      {withData.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aucune donnée pour l&apos;instant.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-border p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">CA cumulé</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(totalRevenue)}</p>
            </div>
            <div className="rounded-lg border border-border p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Charges cumulées</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(totalExpenses)}</p>
            </div>
            <div className="rounded-lg border border-border p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">EBITDA cumulé</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(totalEbitda)}</p>
            </div>
            <div className="rounded-lg border border-border p-4">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Meilleur / pire mois</p>
              <p className="mt-1 text-sm text-foreground">
                {bestMonth && <span className="text-success">{monthLabel(bestMonth.month)}</span>}
                {worstMonth && bestMonth?.month !== worstMonth.month && (
                  <>
                    {" "}
                    · <span className="text-destructive">{monthLabel(worstMonth.month)}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Mois</th>
                  <th className="px-3 py-2 font-medium text-right">CA</th>
                  <th className="px-3 py-2 font-medium text-right">Charges</th>
                  <th className="px-3 py-2 font-medium text-right">EBITDA</th>
                  <th className="px-3 py-2 font-medium text-right">Marge</th>
                  <th className="px-3 py-2 font-medium">Statut</th>
                </tr>
              </thead>
              <tbody>
                {withData
                  .slice()
                  .reverse()
                  .map((m) => {
                    const margin = m.revenue > 0 ? (m.ebitda / m.revenue) * 100 : null;
                    const status = statusFor(m.month);
                    return (
                      <tr key={m.month} className="border-b border-border last:border-0 hover:bg-surface-subtle">
                        <td className="px-3 py-2">
                          <Link href={`/finance/analyse-mensuelle?month=${monthParam(m.month)}`} className="text-foreground hover:text-accent-orange">
                            {monthLabel(m.month)}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right text-foreground">{formatAmount(m.revenue)}</td>
                        <td className="px-3 py-2 text-right text-foreground">{formatAmount(m.expenses)}</td>
                        <td className="px-3 py-2 text-right text-foreground">{formatAmount(m.ebitda)}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">{margin != null ? `${margin.toFixed(0)} %` : "—"}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">{PERIOD_DISPLAY_STATUS_LABELS[status]}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
