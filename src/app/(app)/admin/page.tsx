import { requireActiveWorkspace } from "@/lib/workspace/session";
import { getSubscriptions, getAllAmountHistory, getAllPaymentPlansWithInstallments, getAllPayments } from "@/lib/admin/queries";
import {
  computeMrrAtDate,
  computeMrrMovements,
  computeArr,
  countActiveSubscriptionsAtDate,
} from "@/lib/admin/mrr";
import { computeCollectionRate } from "@/lib/admin/payments";
import { todayIso, addMonths, startOfMonthIso } from "@/lib/admin/dates";
import { SUBSCRIPTION_STATUS_LABELS } from "@/lib/admin/types";
import { DonutChart } from "@/components/crm/charts/donut-chart";
import { SimpleLineChart } from "@/components/crm/charts/line-chart";
import { SimpleBarChart } from "@/components/crm/charts/bar-chart";

function formatAmount(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

function Indicator({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export default async function AdminOverviewPage() {
  const { supabase, workspace } = await requireActiveWorkspace();
  const [subscriptions, history, plans, payments] = await Promise.all([
    getSubscriptions(supabase, workspace.id, { includeArchived: false }),
    getAllAmountHistory(supabase, workspace.id),
    getAllPaymentPlansWithInstallments(supabase, workspace.id),
    getAllPayments(supabase, workspace.id),
  ]);

  const today = todayIso();
  const monthStart = startOfMonthIso(today);
  const nonCancelledInstallments = plans.flatMap((p) => p.installments).filter((i) => i.status !== "cancelled");
  const activePayments = payments.filter((p) => !p.is_cancelled);

  const mrrNow = computeMrrAtDate(subscriptions, history, today);
  const arrNow = computeArr(mrrNow);
  const activeCount = countActiveSubscriptionsAtDate(subscriptions, today);
  const movements = computeMrrMovements(subscriptions, history, monthStart, today);
  const collectionRate = computeCollectionRate(nonCancelledInstallments, today);

  const monthPrefix = today.slice(0, 7);
  const expectedThisMonth = nonCancelledInstallments
    .filter((i) => i.due_date.startsWith(monthPrefix))
    .reduce((sum, i) => sum + i.expected_amount, 0);
  const collectedThisMonth = activePayments
    .filter((p) => p.received_at.startsWith(monthPrefix))
    .reduce((sum, p) => sum + p.amount, 0);
  const totalRemaining = nonCancelledInstallments.reduce(
    (sum, i) => sum + Math.max(0, i.expected_amount - i.allocated_amount),
    0
  );
  const lateInstallments = nonCancelledInstallments.filter((i) => i.status === "late");
  const lateAmount = lateInstallments.reduce(
    (sum, i) => sum + Math.max(0, i.expected_amount - i.allocated_amount),
    0
  );

  // Évolution du MRR : 6 derniers mois. Pour les mois passés, on évalue au
  // 1er jour du mois suivant (proche de la fin du mois écoulé) ; pour le mois
  // en cours, on évalue à la date du jour.
  const mrrMonths: { label: string; date: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const monthDate = addMonths(monthStart, -i);
    mrrMonths.push({
      label: new Intl.DateTimeFormat("fr-FR", { month: "short" }).format(new Date(`${monthDate}T00:00:00Z`)),
      date: i === 0 ? today : addMonths(monthDate, 1),
    });
  }
  const mrrSeries = mrrMonths.map((m) => computeMrrAtDate(subscriptions, history, m.date));
  const newMrrSeries = mrrMonths.map((m, idx) => {
    const prevDate = idx === 0 ? addMonths(m.date, -1) : mrrMonths[idx - 1].date;
    return computeMrrMovements(subscriptions, history, prevDate, m.date).newMrr;
  });
  const lostMrrSeries = mrrMonths.map((m, idx) => {
    const prevDate = idx === 0 ? addMonths(m.date, -1) : mrrMonths[idx - 1].date;
    return computeMrrMovements(subscriptions, history, prevDate, m.date).churned;
  });

  // Prévisionnel d'encaissement : mois courant + 5 mois suivants, à partir des échéances.
  const forecastMonths: { label: string; monthKey: string }[] = [];
  for (let i = 0; i < 6; i++) {
    const monthDate = addMonths(monthStart, i);
    forecastMonths.push({
      label: new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
        new Date(`${monthDate}T00:00:00Z`)
      ),
      monthKey: monthDate.slice(0, 7),
    });
  }
  const forecastRows = forecastMonths.map(({ label, monthKey }) => {
    const expected = nonCancelledInstallments
      .filter((i) => i.due_date.startsWith(monthKey))
      .reduce((sum, i) => sum + i.expected_amount, 0);
    const collected = activePayments
      .filter((p) => p.received_at.startsWith(monthKey))
      .reduce((sum, p) => sum + p.amount, 0);
    return { label, expected, collected, remaining: Math.max(0, expected - collected) };
  });

  // Répartition des abonnements par statut (un seul donut, section 20).
  const statusCounts: Record<string, number> = {};
  for (const sub of subscriptions) {
    statusCounts[sub.status] = (statusCounts[sub.status] ?? 0) + 1;
  }
  const STATUS_PALETTE = ["#FF8800", "#5100FF", "#10b981", "#94a3b8", "#fdba74", "#c4b5fd", "#050019"];
  const statusSegments = Object.entries(statusCounts)
    .filter(([, count]) => count > 0)
    .map(([status, count], i) => ({
      label: SUBSCRIPTION_STATUS_LABELS[status as keyof typeof SUBSCRIPTION_STATUS_LABELS],
      value: count,
      color: STATUS_PALETTE[i % STATUS_PALETTE.length],
    }));

  // MRR par client (barres triées).
  const mrrByClient = new Map<string, { name: string; mrr: number }>();
  for (const sub of subscriptions) {
    const key = sub.prospect_id;
    const name = sub.prospect ? `${sub.prospect.first_name} ${sub.prospect.last_name}` : "—";
    const entry = mrrByClient.get(key) ?? { name, mrr: 0 };
    entry.mrr += computeMrrAtDate([sub], history, today);
    mrrByClient.set(key, entry);
  }
  const topClients = Array.from(mrrByClient.values())
    .filter((c) => c.mrr > 0)
    .sort((a, b) => b.mrr - a.mrr)
    .slice(0, 8);

  return (
    <div className="space-y-6 p-8">
      <div>
        <h1 className="font-heading text-lg font-semibold">Vue d&apos;ensemble ADMIN</h1>
        <p className="text-sm text-muted-foreground">
          Outil de pilotage commercial et financier interne — ne remplace pas un logiciel de
          comptabilité certifié. Période analysée : {monthStart} → {today}.
        </p>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Abonnements</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Indicator label="MRR actuel" value={formatAmount(mrrNow)} />
          <Indicator label="ARR actuel" value={formatAmount(arrNow)} />
          <Indicator label="Abonnements actifs" value={String(activeCount)} />
          <Indicator label="Nouveau MRR (mois)" value={formatAmount(movements.newMrr)} />
          <Indicator label="MRR perdu (mois)" value={formatAmount(movements.churned)} />
          <Indicator label="MRR net ajouté (mois)" value={formatAmount(movements.netNew)} />
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Paiements</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Indicator label="Attendu ce mois" value={formatAmount(expectedThisMonth)} />
          <Indicator label="Encaissé ce mois" value={formatAmount(collectedThisMonth)} />
          <Indicator label="Restant à encaisser" value={formatAmount(totalRemaining)} />
          <Indicator label="Montant en retard" value={formatAmount(lateAmount)} />
          <Indicator label="Échéances en retard" value={String(lateInstallments.length)} />
          <Indicator
            label="Taux d'encaissement"
            value={collectionRate == null ? "Non calculable" : `${Math.round(collectionRate)}%`}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-background p-4">
          <p className="mb-3 text-sm font-medium">Évolution du MRR</p>
          <SimpleLineChart
            labels={mrrMonths.map((m) => m.label)}
            series={[
              { label: "MRR total", color: "#FF8800", values: mrrSeries },
              { label: "Nouveau MRR", color: "#10b981", values: newMrrSeries },
              { label: "MRR perdu", color: "#5100FF", values: lostMrrSeries },
            ]}
          />
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <p className="mb-3 text-sm font-medium">Encaissements par mois</p>
          <SimpleBarChart
            labels={forecastRows.map((r) => r.label.split(" ")[0])}
            series={[
              { label: "Attendu", color: "#94a3b8", values: forecastRows.map((r) => r.expected) },
              { label: "Encaissé", color: "#10b981", values: forecastRows.map((r) => r.collected) },
            ]}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-border bg-background p-4">
          <p className="mb-3 text-sm font-medium">Répartition des abonnements par statut</p>
          {statusSegments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune donnée MRR pour l&apos;instant.</p>
          ) : (
            <DonutChart segments={statusSegments} centerValue={String(subscriptions.length)} centerLabel="abonnements" />
          )}
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <p className="mb-3 text-sm font-medium">MRR par client</p>
          {topClients.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune donnée MRR pour l&apos;instant.</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {topClients.map((c) => (
                <li key={c.name} className="flex items-center justify-between rounded-md border border-border px-3 py-2">
                  <span>{c.name}</span>
                  <span className="font-medium">{formatAmount(c.mrr)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-medium">Prévisionnel d&apos;encaissement</p>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[600px] text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">Mois</th>
                <th className="px-3 py-2 text-right font-medium">Attendu</th>
                <th className="px-3 py-2 text-right font-medium">Encaissé</th>
                <th className="px-3 py-2 text-right font-medium">Restant</th>
              </tr>
            </thead>
            <tbody>
              {forecastRows.map((r) => (
                <tr key={r.label} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 capitalize">{r.label}</td>
                  <td className="px-3 py-2 text-right">{formatAmount(r.expected)}</td>
                  <td className="px-3 py-2 text-right">{formatAmount(r.collected)}</td>
                  <td className="px-3 py-2 text-right">{formatAmount(r.remaining)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
