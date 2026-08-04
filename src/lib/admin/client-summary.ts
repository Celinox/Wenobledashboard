// Une ligne de synthèse par dossier de paiement — réutilisée par toutes les
// vues (tableau principal, "En retard", fiche client) pour ne jamais
// dupliquer le calcul (section 8/18).
import type { Payment, PaymentInstallment, PaymentPlan, PaymentPlanGlobalStatus } from "./types";
import { computePlanStatus, computePlanTotals, type PaymentPlanTotals } from "./payments";
import { todayIso } from "./dates";

export type PaymentPlanSummary = {
  plan: PaymentPlan;
  totals: PaymentPlanTotals;
  status: PaymentPlanGlobalStatus;
};

export function computePaymentPlanSummaries(
  plans: { plan: PaymentPlan; installments: PaymentInstallment[]; payments: Payment[] }[],
  today: string = todayIso()
): PaymentPlanSummary[] {
  return plans
    .map(({ plan, installments, payments }) => {
      const totals = computePlanTotals(plan, installments, payments, today);
      const status = computePlanStatus(totals, today);
      return { plan, totals, status };
    })
    .sort((a, b) => {
      const nameA = a.plan.prospect ? `${a.plan.prospect.first_name} ${a.plan.prospect.last_name}` : "";
      const nameB = b.plan.prospect ? `${b.plan.prospect.first_name} ${b.plan.prospect.last_name}` : "";
      return nameA.localeCompare(nameB);
    });
}
