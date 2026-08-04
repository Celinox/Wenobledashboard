"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { computePaymentPlanSummaries, type PaymentPlanSummary } from "@/lib/admin/client-summary";
import { computeCollectionRate } from "@/lib/admin/payments";
import {
  PAYMENT_PLAN_STATUS_LABELS,
  type Payment,
  type PaymentInstallment,
  type PaymentPlan,
  type PaymentPlanGlobalStatus,
  type PaymentReminder,
} from "@/lib/admin/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { todayIso } from "@/lib/admin/dates";
import { LatePaymentsView } from "./late-payments-view";
import { PaymentPlanDetailSheet } from "./payment-plan-detail-sheet";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };
type PlanEntry = { plan: PaymentPlan; installments: PaymentInstallment[] };

function formatAmount(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

const STATUS_ROW_CLASS: Record<PaymentPlanGlobalStatus, string> = {
  paid: "bg-success/5",
  overpaid: "bg-accent-purple/5",
  late: "bg-destructive/5",
  partial: "bg-warning/5",
  deposit_paid: "bg-warning/5",
  unpaid: "bg-accent-orange/5",
  upcoming: "bg-surface-subtle/50",
};

type QuickFilter =
  | "all"
  | "unpaid"
  | "deposit_pending"
  | "partial"
  | "paid"
  | "late"
  | "due_this_month"
  | "no_next";

const QUICK_FILTERS: { value: QuickFilter; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "unpaid", label: "Non payé" },
  { value: "deposit_pending", label: "Acompte en attente" },
  { value: "partial", label: "Partiellement payé" },
  { value: "paid", label: "Payé" },
  { value: "late", label: "En retard" },
  { value: "due_this_month", label: "À encaisser ce mois" },
  { value: "no_next", label: "Sans prochaine échéance" },
];

function Indicator({ label, value, sub, danger }: { label: string; value: string; sub?: string; danger?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-background p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${danger ? "text-destructive" : ""}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

export function PaymentsDashboard({
  plans,
  payments,
  prospects,
  profiles,
  reminders,
}: {
  plans: PlanEntry[];
  payments: Payment[];
  prospects: ProspectOption[];
  profiles: ProfileRow[];
  reminders: PaymentReminder[];
}) {
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [search, setSearch] = useState("");
  const [openPlanId, setOpenPlanId] = useState<string | null>(null);

  const today = todayIso();
  const currency = plans[0]?.plan.currency ?? "EUR";

  const plansWithPayments = useMemo(
    () =>
      plans.map((p) => ({
        ...p,
        payments: payments.filter((pay) => pay.payment_plan_id === p.plan.id),
      })),
    [plans, payments]
  );

  const summaries = useMemo(
    () => computePaymentPlanSummaries(plansWithPayments, today),
    [plansWithPayments, today]
  );

  const remindersByPlan = useMemo(() => {
    const map: Record<string, PaymentReminder> = {};
    for (const r of reminders) {
      if (!map[r.payment_plan_id]) map[r.payment_plan_id] = r;
    }
    return map;
  }, [reminders]);

  const monthPrefix = today.slice(0, 7);
  const activePayments = payments.filter((p) => !p.is_cancelled);

  const globalIndicators = useMemo(() => {
    const totalToCollect = summaries.reduce((sum, s) => sum + s.totals.remaining, 0);
    const collectedThisMonth = activePayments
      .filter((p) => p.received_at.startsWith(monthPrefix))
      .reduce((sum, p) => sum + p.amount, 0);
    const totalLate = summaries.reduce((sum, s) => sum + s.totals.lateAmount, 0);
    const depositsPending = summaries.filter(
      (s) => s.totals.depositExpected > 0 && s.totals.depositPaid < s.totals.depositExpected
    );
    const weekEnd = new Date(`${today}T00:00:00Z`);
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
    const weekEndIso = weekEnd.toISOString().slice(0, 10);
    const dueThisWeek = plans
      .flatMap((p) => p.installments)
      .filter((i) => i.status !== "cancelled" && i.status !== "paid" && i.due_date >= today && i.due_date <= weekEndIso);
    const allInstallments = plans.flatMap((p) => p.installments);
    const collectionRate = computeCollectionRate(allInstallments, today);

    return {
      totalToCollect,
      collectedThisMonth,
      totalLate,
      depositsPendingCount: depositsPending.length,
      dueThisWeekCount: dueThisWeek.length,
      collectionRate,
    };
  }, [summaries, activePayments, plans, monthPrefix, today]);

  const filtered = useMemo(() => {
    return summaries.filter((s) => {
      if (search.trim()) {
        const name = s.plan.prospect
          ? `${s.plan.prospect.first_name} ${s.plan.prospect.last_name} ${s.plan.prospect.company ?? ""}`
          : "";
        if (!name.toLowerCase().includes(search.trim().toLowerCase())) return false;
      }
      switch (quickFilter) {
        case "unpaid":
          return s.status === "unpaid";
        case "deposit_pending":
          return s.totals.depositExpected > 0 && s.totals.depositPaid < s.totals.depositExpected;
        case "partial":
          return s.status === "partial" || s.status === "deposit_paid";
        case "paid":
          return s.status === "paid";
        case "late":
          return s.status === "late";
        case "due_this_month":
          return s.totals.nextDueDate != null && s.totals.nextDueDate.startsWith(monthPrefix);
        case "no_next":
          return s.totals.nextDueDate == null && s.totals.remaining > 0;
        default:
          return true;
      }
    });
  }, [summaries, search, quickFilter, monthPrefix]);

  const openPlan = plans.find((p) => p.plan.id === openPlanId) ?? null;
  const paymentsForOpenPlan = openPlan ? payments.filter((p) => p.payment_plan_id === openPlan.plan.id) : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Indicator label="Total à encaisser" value={formatAmount(globalIndicators.totalToCollect, currency)} />
        <Indicator label="Encaissé ce mois" value={formatAmount(globalIndicators.collectedThisMonth, currency)} />
        <Indicator
          label="Montant en retard"
          value={formatAmount(globalIndicators.totalLate, currency)}
          danger={globalIndicators.totalLate > 0}
        />
        <Indicator label="Acomptes en attente" value={String(globalIndicators.depositsPendingCount)} />
        <Indicator label="Échéances dues cette semaine" value={String(globalIndicators.dueThisWeekCount)} />
        <Indicator
          label="Taux d'encaissement"
          value={globalIndicators.collectionRate == null ? "Non calculable" : `${Math.round(globalIndicators.collectionRate)}%`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {QUICK_FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setQuickFilter(f.value)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              quickFilter === f.value ? "bg-accent-orange text-white" : "bg-surface-subtle text-foreground hover:bg-sidebar-accent"
            }`}
          >
            {f.label}
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher un client..."
          className="ml-auto rounded-md border border-border bg-background px-3 py-1.5 text-sm"
        />
      </div>

      {quickFilter === "late" ? (
        <LatePaymentsView
          plans={plans}
          prospects={prospects}
          profiles={profiles}
          remindersByPlan={remindersByPlan}
          onOpenPlan={setOpenPlanId}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[1300px] text-sm">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
                <th className="px-3 py-2 text-left font-medium">Client</th>
                <th className="px-3 py-2 text-left font-medium">Statut</th>
                <th className="px-3 py-2 text-right font-medium">Montant total</th>
                <th className="px-3 py-2 text-right font-medium">Acompte prévu</th>
                <th className="px-3 py-2 text-right font-medium">Acompte payé</th>
                <th className="px-3 py-2 text-right font-medium">Total encaissé</th>
                <th className="px-3 py-2 text-right font-medium">Reste à payer</th>
                <th className="px-3 py-2 text-right font-medium">Échéances prévues</th>
                <th className="px-3 py-2 text-right font-medium">Échéances payées</th>
                <th className="px-3 py-2 text-right font-medium">Échéances restantes</th>
                <th className="px-3 py-2 text-left font-medium">Prochaine échéance</th>
                <th className="px-3 py-2 text-right font-medium">Montant prochain</th>
                <th className="px-3 py-2 text-right font-medium">Montant en retard</th>
                <th className="px-3 py-2 text-left font-medium">Responsable</th>
                <th className="px-3 py-2 text-left font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-3 py-6 text-center text-muted-foreground">
                    Aucun dossier ne correspond à ce filtre.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const owner = profiles.find((p) => p.id === s.plan.owner_id);
                  return (
                    <tr
                      key={s.plan.id}
                      className={`border-b border-border last:border-0 ${STATUS_ROW_CLASS[s.status]}`}
                    >
                      <td className="px-3 py-2 font-medium">
                        <button className="hover:text-accent-purple" onClick={() => setOpenPlanId(s.plan.id)}>
                          {s.plan.prospect ? `${s.plan.prospect.first_name} ${s.plan.prospect.last_name}` : "—"}
                        </button>
                        {s.plan.prospect?.company && (
                          <p className="text-xs font-normal text-muted-foreground">{s.plan.prospect.company}</p>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Badge variant="outline" className="text-[10px]">
                          {PAYMENT_PLAN_STATUS_LABELS[s.status]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-right">{formatAmount(s.totals.totalAmount, s.plan.currency)}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">
                        {formatAmount(s.totals.depositExpected, s.plan.currency)}
                      </td>
                      <td className="px-3 py-2 text-right">{formatAmount(s.totals.depositPaid, s.plan.currency)}</td>
                      <td className="px-3 py-2 text-right">{formatAmount(s.totals.totalCollected, s.plan.currency)}</td>
                      <td className="px-3 py-2 text-right font-medium">{formatAmount(s.totals.remaining, s.plan.currency)}</td>
                      <td className="px-3 py-2 text-right">{s.totals.installmentsPlanned}</td>
                      <td className="px-3 py-2 text-right">{s.totals.installmentsPaid}</td>
                      <td className="px-3 py-2 text-right">{s.totals.installmentsRemaining}</td>
                      <td className="px-3 py-2 text-muted-foreground">{s.totals.nextDueDate ?? "—"}</td>
                      <td className="px-3 py-2 text-right text-muted-foreground">
                        {s.totals.nextDueAmount != null ? formatAmount(s.totals.nextDueAmount, s.plan.currency) : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {s.totals.lateAmount > 0 ? (
                          <span className="text-destructive">{formatAmount(s.totals.lateAmount, s.plan.currency)}</span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{owner?.full_name || owner?.email || "—"}</td>
                      <td className="px-3 py-2">
                        <button
                          className="text-xs font-medium text-accent-purple hover:underline"
                          onClick={() => setOpenPlanId(s.plan.id)}
                        >
                          Ouvrir
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <PaymentPlanDetailSheet
        plan={openPlan?.plan ?? null}
        installments={openPlan?.installments ?? []}
        payments={paymentsForOpenPlan}
        prospects={prospects}
        open={openPlanId !== null}
        onOpenChange={(open) => !open && setOpenPlanId(null)}
      />
    </div>
  );
}
