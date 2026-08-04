export type SubscriptionFrequency = "monthly" | "quarterly" | "biannual" | "annual" | "custom";
export type SubscriptionStatus =
  | "draft"
  | "upcoming"
  | "active"
  | "paused"
  | "late"
  | "notice"
  | "completed"
  | "terminated"
  | "cancelled";
export type RenewalMode = "auto" | "manual" | "none";

export const SUBSCRIPTION_STATUS_LABELS: Record<SubscriptionStatus, string> = {
  draft: "Brouillon",
  upcoming: "À venir",
  active: "Actif",
  paused: "Suspendu",
  late: "En retard",
  notice: "En préavis",
  completed: "Terminé",
  terminated: "Résilié",
  cancelled: "Annulé",
};

export const FREQUENCY_LABELS: Record<SubscriptionFrequency, string> = {
  monthly: "Mensuelle",
  quarterly: "Trimestrielle",
  biannual: "Semestrielle",
  annual: "Annuelle",
  custom: "Personnalisée",
};

export type Subscription = {
  id: string;
  prospect_id: string;
  deal_id: string | null;
  proposal_id: string | null;
  quote_id: string | null;
  name: string;
  description: string | null;
  start_date: string;
  end_date: string | null;
  commitment_months: number | null;
  frequency: SubscriptionFrequency;
  custom_interval_months: number | null;
  amount: number;
  currency: string;
  status: SubscriptionStatus;
  renewal_mode: RenewalMode;
  owner_id: string | null;
  next_due_date: string | null;
  notice_date: string | null;
  pause_keeps_mrr: boolean;
  notes: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  prospect?: { id: string; first_name: string; last_name: string; company: string | null } | null;
  owner?: { id: string; full_name: string | null; email: string | null } | null;
};

export type SubscriptionAmountHistoryEntry = {
  id: string;
  subscription_id: string;
  old_amount: number;
  new_amount: number;
  effective_date: string;
  reason: string | null;
  changed_by: string | null;
  created_at: string;
  changed_by_profile?: { id: string; full_name: string | null; email: string | null } | null;
};

// ---------- Module Paiements v2 : plan -> échéances -> paiements -> affectations ----------
// Un dossier de paiement (payment_plan) porte le montant total contractuel et
// l'acompte prévu. Ses échéances (payment_installments) sont des attentes ;
// les paiements (payments) sont ce qui a réellement été reçu ; les
// affectations (payment_allocations) relient les deux en many-to-many, pour
// permettre les paiements partiels et les paiements répartis sur plusieurs
// échéances sans jamais dupliquer ou approximer un montant.

export type DepositType = "none" | "fixed" | "percent";

export const DEPOSIT_TYPE_LABELS: Record<DepositType, string> = {
  none: "Aucun acompte",
  fixed: "Montant fixe",
  percent: "Pourcentage",
};

export type InstallmentType = "deposit" | "installment" | "balance";
export type InstallmentStatus =
  | "upcoming"
  | "due_today"
  | "partially_paid"
  | "paid"
  | "late"
  | "cancelled"
  | "disputed";

export const INSTALLMENT_STATUS_LABELS: Record<InstallmentStatus, string> = {
  upcoming: "À venir",
  due_today: "Due aujourd'hui",
  partially_paid: "Partiellement payée",
  paid: "Payée",
  late: "En retard",
  cancelled: "Annulée",
  disputed: "Contestée",
};

export const INSTALLMENT_TYPE_LABELS: Record<InstallmentType, string> = {
  deposit: "Acompte",
  installment: "Échéance",
  balance: "Solde",
};

export type PaymentInstallment = {
  id: string;
  payment_plan_id: string;
  type: InstallmentType;
  sequence_number: number;
  installment_count: number;
  due_date: string;
  expected_amount: number;
  status: InstallmentStatus;
  notes: string | null;
  cancelled_at: string | null;
  cancelled_reason: string | null;
  created_at: string;
  updated_at: string;
  // Dérivé : somme des affectations non annulées pour cette échéance —
  // jamais stocké tel quel, toujours recalculé (voir lib/admin/payments.ts).
  allocated_amount: number;
};

export type PaymentMethod = "transfer" | "card" | "direct_debit" | "check" | "cash" | "offset" | "other";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  transfer: "Virement",
  card: "Carte",
  direct_debit: "Prélèvement",
  check: "Chèque",
  cash: "Espèces",
  offset: "Compensation",
  other: "Autre",
};

export type PaymentAllocation = {
  id: string;
  payment_id: string;
  installment_id: string;
  allocated_amount: number;
  created_at: string;
};

export type Payment = {
  id: string;
  payment_plan_id: string;
  amount: number;
  currency: string;
  received_at: string;
  method: PaymentMethod;
  reference: string | null;
  comment: string | null;
  attachment_url: string | null;
  is_cancelled: boolean;
  cancelled_reason: string | null;
  cancelled_at: string | null;
  is_disputed: boolean;
  recorded_by: string | null;
  created_at: string;
  updated_at: string;
  recorded_by_profile?: { id: string; full_name: string | null; email: string | null } | null;
  allocations?: PaymentAllocation[];
};

export type PaymentCorrection = {
  id: string;
  payment_id: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  reason: string;
  corrected_by: string | null;
  corrected_at: string;
  corrected_by_profile?: { id: string; full_name: string | null; email: string | null } | null;
};

export type PaymentReminder = {
  id: string;
  payment_plan_id: string;
  note: string;
  created_by: string | null;
  created_at: string;
  created_by_profile?: { id: string; full_name: string | null; email: string | null } | null;
};

export type PaymentPlan = {
  id: string;
  prospect_id: string;
  deal_id: string | null;
  subscription_id: string | null;
  total_amount: number;
  currency: string;
  deposit_type: DepositType;
  deposit_value: number;
  owner_id: string | null;
  notes: string | null;
  is_archived: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  prospect?: { id: string; first_name: string; last_name: string; company: string | null } | null;
  owner?: { id: string; full_name: string | null; email: string | null } | null;
  deal?: { id: string; name: string } | null;
  subscription?: { id: string; name: string } | null;
};

export type PaymentPlanGlobalStatus =
  | "unpaid"
  | "deposit_paid"
  | "partial"
  | "paid"
  | "late"
  | "upcoming"
  | "overpaid";

export const PAYMENT_PLAN_STATUS_LABELS: Record<PaymentPlanGlobalStatus, string> = {
  unpaid: "Non payé",
  deposit_paid: "Acompte payé",
  partial: "Partiellement payé",
  paid: "Payé",
  late: "En retard",
  upcoming: "À venir",
  overpaid: "Trop-perçu",
};
