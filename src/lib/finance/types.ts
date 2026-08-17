export type EbitdaTreatment = "included" | "excluded" | "to_review";
export type FinanceCategoryType = "revenue" | "expense";

export type FinanceCategory = {
  id: string;
  workspace_id: string;
  name: string;
  parent_id: string | null;
  category_type: FinanceCategoryType;
  ebitda_treatment: EbitdaTreatment;
  is_fixed_cost: boolean;
  is_investment: boolean;
  created_at: string;
  updated_at: string;
};

export const EBITDA_TREATMENT_LABELS: Record<EbitdaTreatment, string> = {
  included: "Incluse dans l'EBITDA",
  excluded: "Exclue de l'EBITDA",
  to_review: "À vérifier",
};

export type FinanceBankAccount = {
  id: string;
  workspace_id: string;
  workspace_integration_id: string | null;
  name: string;
  iban_last4: string | null;
  currency: string;
  external_account_id: string | null;
  current_balance: number | null;
  balance_synced_at: string | null;
  is_active: boolean;
};

export type TransactionSource = "qonto" | "manual" | "import";
export type AttachmentStatus = "missing" | "present" | "illegible" | "incomplete" | "not_applicable";
export type ReconciliationStatus = "unmatched" | "suggested" | "matched" | "excluded";

export type ChargeType = "fixed" | "variable" | "exceptional" | "investment" | "to_determine";
export type ClassificationSource = "manual" | "rule" | "none";

export const CHARGE_TYPE_LABELS: Record<ChargeType, string> = {
  fixed: "Fixe",
  variable: "Variable",
  exceptional: "Exceptionnelle",
  investment: "Investissement",
  to_determine: "À déterminer",
};

export type FinanceTransaction = {
  id: string;
  workspace_id: string;
  bank_account_id: string | null;
  source: TransactionSource;
  external_transaction_id: string | null;
  direction: "credit" | "debit";
  amount: number;
  currency: string;
  occurred_at: string;
  settled_at: string | null;
  counterparty_name: string | null;
  label: string | null;
  category_id: string | null;
  category: { id: string; name: string; ebitda_treatment: EbitdaTreatment } | null;
  vat_amount: number | null;
  attachment_status: AttachmentStatus;
  reconciliation_status: ReconciliationStatus;
  is_verified: boolean;
  excluded_from_kpi_reason: string | null;
  charge_type: ChargeType;
  needs_review: boolean;
  suggested_category_id: string | null;
  suggested_category: { id: string; name: string } | null;
  suggested_charge_type: ChargeType | null;
  suggested_confidence: number | null;
  classification_source: ClassificationSource;
};

export type FinanceClassificationRule = {
  id: string;
  workspace_id: string;
  match_field: "counterparty_name" | "label";
  match_value: string;
  category_id: string | null;
  category: { id: string; name: string } | null;
  charge_type: ChargeType | null;
  times_applied: number;
  last_applied_at: string | null;
  created_at: string;
};

export const ATTACHMENT_STATUS_LABELS: Record<AttachmentStatus, string> = {
  missing: "Justificatif manquant",
  present: "Justificatif présent",
  illegible: "Justificatif illisible",
  incomplete: "Justificatif incomplet",
  not_applicable: "Sans objet",
};

export const RECONCILIATION_STATUS_LABELS: Record<ReconciliationStatus, string> = {
  unmatched: "Non rapproché",
  suggested: "Suggestion à valider",
  matched: "Rapproché",
  excluded: "Exclu du rapprochement",
};

export type FinanceExpenseStatus = "pending" | "paid" | "overdue" | "cancelled";
export type RecurrenceType = "none" | "monthly" | "quarterly" | "yearly";

export type FinanceExpense = {
  id: string;
  workspace_id: string;
  transaction_id: string | null;
  category_id: string | null;
  category: { id: string; name: string } | null;
  supplier_name: string | null;
  project_id: string | null;
  amount_excluding_tax: number;
  vat_amount: number;
  amount_including_tax: number;
  currency: string;
  invoice_date: string | null;
  due_date: string | null;
  payment_date: string | null;
  recurrence_type: RecurrenceType;
  status: FinanceExpenseStatus;
  reconciled_at: string | null;
};

export const EXPENSE_STATUS_LABELS: Record<FinanceExpenseStatus, string> = {
  pending: "En attente",
  paid: "Payée",
  overdue: "En retard",
  cancelled: "Annulée",
};
