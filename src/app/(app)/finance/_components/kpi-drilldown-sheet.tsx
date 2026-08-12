"use client";

import { useState } from "react";
import Link from "next/link";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";
import { SimpleLineChart } from "@/components/crm/charts/line-chart";
import type { MonthlySummary } from "@/lib/finance/monthly-analytics";
import type { KpiDrilldownTransaction } from "@/lib/finance/analytics";

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(amount);
}

function monthShortLabel(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", { month: "short" });
}

// Drill-down générique par KPI — historique 12 mois + transactions qui
// composent le mois courant. Les données sont déjà chargées côté serveur
// (pas de fetch supplémentaire ici) pour rester cohérent avec ce qui est
// affiché sur la carte KPI elle-même.
export function KpiDrilldownSheet({
  label,
  field,
  series,
  transactions,
  children,
}: {
  label: string;
  field: "revenue" | "expenses" | "ebitda";
  series: MonthlySummary[];
  transactions: KpiDrilldownTransaction[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="block w-full text-left">{children}</SheetTrigger>
      <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-md">
        <SheetHeader className="p-0">
          <SheetTitle>{label} — détail</SheetTitle>
          <SheetDescription>Historique 12 mois et transactions du mois en cours qui composent ce chiffre.</SheetDescription>
        </SheetHeader>

        <div className="mt-4">
          <SimpleLineChart labels={series.map((m) => monthShortLabel(m.month))} series={[{ label, color: "var(--accent-orange)", values: series.map((m) => m[field]) }]} height={140} />
        </div>

        <div className="mt-4 space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Transactions du mois ({transactions.length})</p>
          {transactions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune transaction identifiée pour ce KPI ce mois-ci.</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {transactions.map((tx) => (
                <li key={tx.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <div>
                    <p className="text-foreground">{tx.label}</p>
                    <p className="text-xs text-muted-foreground">{new Date(tx.date).toLocaleDateString("fr-FR")}</p>
                  </div>
                  <span className="shrink-0 font-medium text-foreground">{formatAmount(tx.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/finance/transactions" className="inline-block pt-1 text-xs text-accent-orange hover:underline">
            Voir toutes les transactions →
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
