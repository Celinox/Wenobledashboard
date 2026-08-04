// Moteur de calcul centralisé du module Paiements v2 — reste à payer, statuts
// d'échéance et de dossier, acompte, échéancier, répartition d'un paiement.
// Toutes les valeurs de synthèse sont dérivées ici, jamais saisies par
// l'utilisateur ni stockées comme source de vérité : un composant qui a
// besoin d'un total ou d'un statut doit appeler l'une de ces fonctions.
import type {
  DepositType,
  InstallmentStatus,
  InstallmentType,
  Payment,
  PaymentInstallment,
  PaymentPlan,
  PaymentPlanGlobalStatus,
} from "./types";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function computeDepositAmount(total: number, depositType: DepositType, depositValue: number): number {
  if (depositType === "none") return 0;
  if (depositType === "fixed") return round2(Math.min(Math.max(depositValue, 0), total));
  if (depositType === "percent") return round2(total * (Math.max(depositValue, 0) / 100));
  return 0;
}

// Reste après acompte : échéancier théorique restant à répartir, distinct du
// reste réellement dû (qui dépend des paiements effectifs — section 2).
export function computeRemainingAfterDeposit(total: number, depositAmount: number): number {
  return round2(Math.max(0, total - depositAmount));
}

// Répartit un montant sur N échéances sans jamais faire dévier le total : les
// arrondis sont absorbés par la dernière échéance.
export function splitIntoInstallments(totalAmount: number, count: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [round2(totalAmount)];

  const base = Math.floor((totalAmount / count) * 100) / 100;
  const amounts = new Array(count).fill(base);
  const allocated = round2(base * count);
  const remainder = round2(totalAmount - allocated);
  amounts[amounts.length - 1] = round2(amounts[amounts.length - 1] + remainder);
  return amounts;
}

export type ScheduleRow = {
  type: InstallmentType;
  sequence_number: number;
  installment_count: number;
  due_date: string;
  expected_amount: number;
};

// Génère un échéancier complet (acompte optionnel + N échéances) à partir des
// paramètres du dossier — la somme des échéances est toujours exactement
// égale au montant total contractuel.
export function buildInstallmentSchedule(params: {
  totalAmount: number;
  depositType: DepositType;
  depositValue: number;
  installmentCount: number;
  firstDueDate: string;
  frequencyMonths: number;
  addMonths: (date: string, months: number) => string;
}): ScheduleRow[] {
  const { totalAmount, depositType, depositValue, installmentCount, firstDueDate, frequencyMonths, addMonths } =
    params;

  const deposit = computeDepositAmount(totalAmount, depositType, depositValue);
  const remaining = computeRemainingAfterDeposit(totalAmount, deposit);
  const amounts = installmentCount > 0 ? splitIntoInstallments(remaining, installmentCount) : [];

  const rows: ScheduleRow[] = [];
  const totalCount = (deposit > 0 ? 1 : 0) + amounts.length;
  let number = 1;

  if (deposit > 0) {
    rows.push({
      type: "deposit",
      sequence_number: number,
      installment_count: totalCount,
      due_date: firstDueDate,
      expected_amount: deposit,
    });
    number += 1;
  }

  amounts.forEach((amount, index) => {
    const offset = deposit > 0 ? index + 1 : index;
    rows.push({
      type: index === amounts.length - 1 ? "balance" : "installment",
      sequence_number: number + index,
      installment_count: totalCount,
      due_date: addMonths(firstDueDate, offset * frequencyMonths),
      expected_amount: amount,
    });
  });

  return rows;
}

export function remainingOnInstallment(installment: Pick<PaymentInstallment, "expected_amount" | "allocated_amount">): number {
  return round2(Math.max(0, installment.expected_amount - installment.allocated_amount));
}

export function isInstallmentOverpaid(
  installment: Pick<PaymentInstallment, "expected_amount" | "allocated_amount">
): boolean {
  return installment.allocated_amount > installment.expected_amount;
}

// Statut calculé à partir du montant affecté (somme des payment_allocations
// non annulées) et de la date d'échéance — "cancelled" et "disputed" restent
// des états manuels.
export function computeInstallmentStatus(
  installment: Pick<PaymentInstallment, "expected_amount" | "allocated_amount" | "due_date" | "cancelled_at"> & {
    isDisputed?: boolean;
  },
  today: string
): InstallmentStatus {
  if (installment.cancelled_at) return "cancelled";
  if (installment.isDisputed) return "disputed";

  const remaining = round2(installment.expected_amount - installment.allocated_amount);
  if (remaining <= 0) return "paid";
  if (installment.due_date < today) return "late";
  if (installment.allocated_amount > 0) return "partially_paid";
  if (installment.due_date === today) return "due_today";
  return "upcoming";
}

export type PaymentPlanTotals = {
  totalAmount: number;
  depositExpected: number;
  depositPaid: number;
  remainingAfterDeposit: number;
  totalCollected: number;
  remaining: number;
  overpaid: number;
  installmentsPlanned: number;
  installmentsPaid: number;
  installmentsRemaining: number;
  nextDueDate: string | null;
  nextDueAmount: number | null;
  lateAmount: number;
  lateCount: number;
};

// Toutes les valeurs ci-dessus sont dérivées des échéances (avec leur
// allocated_amount déjà calculé) et des paiements réels — jamais d'un champ
// saisi directement. Le total encaissé est la somme de TOUS les paiements
// validés du dossier, y compris ceux pas encore affectés à une échéance
// précise ("à affecter") : ne pas confondre avec la somme des affectations,
// qui ne reflète que ce qui est déjà résolu échéance par échéance (section 2).
export function computePlanTotals(
  plan: Pick<PaymentPlan, "total_amount" | "deposit_type" | "deposit_value">,
  installments: PaymentInstallment[],
  payments: Pick<Payment, "amount" | "is_cancelled">[],
  today: string
): PaymentPlanTotals {
  const active = installments.filter((i) => i.status !== "cancelled");

  const depositExpected = computeDepositAmount(plan.total_amount, plan.deposit_type, plan.deposit_value);
  const depositInstallment = active.find((i) => i.type === "deposit");
  const depositPaid = round2(depositInstallment?.allocated_amount ?? 0);
  const remainingAfterDeposit = computeRemainingAfterDeposit(plan.total_amount, depositExpected);

  const totalCollected = round2(
    payments.filter((p) => !p.is_cancelled).reduce((sum, p) => sum + p.amount, 0)
  );
  const remaining = round2(Math.max(0, plan.total_amount - totalCollected));
  const overpaid = round2(Math.max(0, totalCollected - plan.total_amount));

  const paidInstallments = active.filter((i) => i.status === "paid");
  const remainingInstallments = active.filter((i) => i.status !== "paid");

  const upcoming = remainingInstallments
    .slice()
    .sort((a, b) => (a.due_date < b.due_date ? -1 : 1));
  const next = upcoming[0];

  const lateList = active.filter((i) => i.status === "late");
  const lateAmount = round2(lateList.reduce((sum, i) => sum + remainingOnInstallment(i), 0));

  return {
    totalAmount: plan.total_amount,
    depositExpected,
    depositPaid,
    remainingAfterDeposit,
    totalCollected,
    remaining,
    overpaid,
    installmentsPlanned: active.length,
    installmentsPaid: paidInstallments.length,
    installmentsRemaining: remainingInstallments.length,
    nextDueDate: next?.due_date ?? null,
    nextDueAmount: next ? remainingOnInstallment(next) : null,
    lateAmount,
    lateCount: lateList.length,
  };
}

// Priorité des statuts : trop-perçu > en retard > payé > partiellement payé >
// acompte payé (rien d'autre encore reçu) > non payé (mais des échéances
// existent déjà) > à venir (rien n'est encore dû) — un dossier partiellement
// payé avec une échéance en retard doit toujours ressortir "En retard".
export function computePlanStatus(totals: PaymentPlanTotals, today: string): PaymentPlanGlobalStatus {
  if (totals.overpaid > 0) return "overpaid";
  if (totals.lateCount > 0) return "late";
  if (totals.remaining <= 0) return "paid";
  if (totals.totalCollected > totals.depositPaid) return "partial";
  if (totals.depositExpected > 0 && totals.depositPaid >= totals.depositExpected && totals.totalCollected > 0) {
    return "deposit_paid";
  }
  if (totals.totalCollected === 0 && (totals.nextDueDate === null || totals.nextDueDate > today)) {
    return "upcoming";
  }
  return "unpaid";
}

// Taux d'encaissement = montant encaissé ÷ montant arrivé à échéance × 100.
export function computeCollectionRate(
  installments: PaymentInstallment[],
  today: string
): number | null {
  const due = installments.filter((i) => i.due_date <= today && i.status !== "cancelled");
  const totalDue = due.reduce((sum, i) => sum + i.expected_amount, 0);
  if (totalDue <= 0) return null;
  const totalPaid = due.reduce((sum, i) => sum + Math.min(i.allocated_amount, i.expected_amount), 0);
  return round2((totalPaid / totalDue) * 100);
}

// Proposition de répartition automatique d'un paiement sur les échéances
// suivantes (les plus anciennes d'abord), jamais appliquée sans confirmation
// explicite de l'utilisateur (section 12).
export function suggestAllocation(
  paymentAmount: number,
  installments: PaymentInstallment[]
): { installmentId: string; amount: number }[] {
  const targets = installments
    .filter((i) => i.status !== "cancelled" && i.status !== "paid")
    .sort((a, b) => (a.due_date < b.due_date ? -1 : 1));

  let left = round2(paymentAmount);
  const proposal: { installmentId: string; amount: number }[] = [];
  for (const inst of targets) {
    if (left <= 0) break;
    const remaining = remainingOnInstallment(inst);
    if (remaining <= 0) continue;
    const amount = round2(Math.min(remaining, left));
    proposal.push({ installmentId: inst.id, amount });
    left = round2(left - amount);
  }
  return proposal;
}
