"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { remainingOnInstallment } from "@/lib/admin/payments";
import { INSTALLMENT_TYPE_LABELS, type PaymentInstallment, type PaymentPlan, type PaymentReminder } from "@/lib/admin/types";
import type { ProfileRow } from "@/lib/crm/queries";
import { todayIso } from "@/lib/admin/dates";
import { RecordPaymentDialog } from "./record-payment-dialog";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };
type PlanEntry = { plan: PaymentPlan; installments: PaymentInstallment[] };

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
}

function daysLate(dueDate: string, today: string) {
  const due = new Date(`${dueDate}T00:00:00Z`).getTime();
  const now = new Date(`${today}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((now - due) / (1000 * 60 * 60 * 24)));
}

export function LatePaymentsView({
  plans,
  prospects,
  profiles,
  remindersByPlan,
  onOpenPlan,
}: {
  plans: PlanEntry[];
  prospects: ProspectOption[];
  profiles: ProfileRow[];
  remindersByPlan: Record<string, PaymentReminder>;
  onOpenPlan: (planId: string) => void;
}) {
  const [ownerFilter, setOwnerFilter] = useState("all");
  const today = todayIso();

  const rows = useMemo(() => {
    const list: { plan: PaymentPlan; installment: PaymentInstallment }[] = [];
    for (const { plan, installments } of plans) {
      for (const inst of installments) {
        if (inst.status === "late") list.push({ plan, installment: inst });
      }
    }
    return list
      .filter((r) => ownerFilter === "all" || r.plan.owner_id === ownerFilter)
      .sort((a, b) => (a.installment.due_date < b.installment.due_date ? -1 : 1));
  }, [plans, ownerFilter]);

  if (plans.every(({ installments }) => installments.every((i) => i.status !== "late"))) {
    return <p className="text-sm text-muted-foreground">Aucune échéance en retard. 🎉</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <select
          value={ownerFilter}
          onChange={(e) => setOwnerFilter(e.target.value)}
          className="rounded-md border border-border bg-background px-2 py-1.5 text-sm"
        >
          <option value="all">Tous les responsables</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name || p.email}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[1000px] text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Client</th>
              <th className="px-3 py-2 text-left font-medium">Échéance</th>
              <th className="px-3 py-2 text-right font-medium">Montant initial</th>
              <th className="px-3 py-2 text-right font-medium">Déjà payé</th>
              <th className="px-3 py-2 text-right font-medium">Reste en retard</th>
              <th className="px-3 py-2 text-right font-medium">Jours de retard</th>
              <th className="px-3 py-2 text-left font-medium">Responsable</th>
              <th className="px-3 py-2 text-left font-medium">Dernière relance</th>
              <th className="px-3 py-2 text-left font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ plan, installment }) => {
              const owner = profiles.find((p) => p.id === plan.owner_id);
              const reminder = remindersByPlan[plan.id];
              return (
                <tr key={installment.id} className="border-b border-border bg-destructive/5 last:border-0">
                  <td className="px-3 py-2 font-medium">
                    <button className="hover:text-accent-purple" onClick={() => onOpenPlan(plan.id)}>
                      {plan.prospect ? `${plan.prospect.first_name} ${plan.prospect.last_name}` : "—"}
                    </button>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {INSTALLMENT_TYPE_LABELS[installment.type]} · {installment.due_date}
                  </td>
                  <td className="px-3 py-2 text-right">{formatAmount(installment.expected_amount, plan.currency)}</td>
                  <td className="px-3 py-2 text-right">{formatAmount(installment.allocated_amount, plan.currency)}</td>
                  <td className="px-3 py-2 text-right font-medium text-destructive">
                    {formatAmount(remainingOnInstallment(installment), plan.currency)}
                  </td>
                  <td className="px-3 py-2 text-right">{daysLate(installment.due_date, today)} j</td>
                  <td className="px-3 py-2 text-muted-foreground">{owner?.full_name || owner?.email || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {reminder ? `${reminder.created_at.slice(0, 10)}` : "Aucune"}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <RecordPaymentDialog
                        prospects={prospects}
                        plans={[{ plan, installments: plans.find((p) => p.plan.id === plan.id)?.installments ?? [] }]}
                        defaultPlanId={plan.id}
                        trigger={
                          <Button variant="outline" size="sm">
                            Enregistrer
                          </Button>
                        }
                      />
                      <Button variant="ghost" size="sm" onClick={() => onOpenPlan(plan.id)}>
                        Ouvrir
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
