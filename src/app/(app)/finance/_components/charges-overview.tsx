import Link from "next/link";
import type { ChargeTypeBreakdown } from "@/lib/finance/finance-engine";

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

// KPI calculés depuis finance_transactions (via finance-engine) — jamais
// depuis finance_expenses. Chaque tuile renvoie vers Transactions
// pré-filtrée par type de charge (drill-down).
export function ChargesOverview({ monthLabel, totalExpenses, breakdown }: { monthLabel: string; totalExpenses: number; breakdown: ChargeTypeBreakdown }) {
  const tiles = [
    { label: `Charges ${monthLabel}`, value: totalExpenses, href: "/finance/transactions?direction=debit" },
    { label: "Fixes", value: breakdown.fixed, href: "/finance/transactions?direction=debit&chargeType=fixed" },
    { label: "Variables", value: breakdown.variable, href: "/finance/transactions?direction=debit&chargeType=variable" },
    { label: "Exceptionnelles", value: breakdown.exceptional, href: "/finance/transactions?direction=debit&chargeType=exceptional" },
    { label: "Investissements", value: breakdown.investment, href: "/finance/transactions?direction=debit&chargeType=investment" },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((t) => (
        <Link key={t.label} href={t.href} className="rounded-lg border border-border bg-background p-4 hover:bg-surface-subtle">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{t.label}</p>
          <p className="mt-1 text-2xl font-semibold text-foreground">{formatAmount(t.value)}</p>
        </Link>
      ))}
      {breakdown.toDetermine > 0 && (
        <p className="col-span-full text-xs text-accent-orange">
          {formatAmount(breakdown.toDetermine)} de charges pas encore classées fixe/variable/exceptionnelle/investissement —{" "}
          <Link href="/finance/transactions?direction=debit&chargeType=to_determine" className="underline">
            à classer
          </Link>
          .
        </p>
      )}
    </div>
  );
}
