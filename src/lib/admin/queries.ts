import type { SupabaseClient } from "@supabase/supabase-js";
import { isMissingTableError } from "@/lib/supabase/errors";
import { computeInstallmentStatus } from "./payments";
import { todayIso } from "./dates";
import type {
  Subscription,
  SubscriptionAmountHistoryEntry,
  PaymentPlan,
  PaymentInstallment,
  Payment,
  PaymentAllocation,
  PaymentCorrection,
  PaymentReminder,
} from "./types";

// ---------- Abonnements (MRR/ARR) — inchangé par le module Paiements v2 ----------

const SUBSCRIPTION_COLUMNS =
  "id, prospect_id, deal_id, proposal_id, quote_id, name, description, start_date, end_date, commitment_months, frequency, custom_interval_months, amount, currency, status, renewal_mode, owner_id, next_due_date, notice_date, pause_keeps_mrr, notes, is_archived, created_by, updated_by, created_at, updated_at, prospect:prospects(id, first_name, last_name, company), owner:profiles!subscriptions_owner_id_fkey(id, full_name, email)";

export async function getSubscriptions(
  supabase: SupabaseClient,
  workspaceId: string,
  options: { includeArchived?: boolean } = {}
): Promise<Subscription[]> {
  let query = supabase
    .from("subscriptions")
    .select(SUBSCRIPTION_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("start_date", { ascending: false });
  if (!options.includeArchived) query = query.eq("is_archived", false);

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as Subscription[];
}

export async function getSubscriptionById(
  supabase: SupabaseClient,
  id: string,
  workspaceId: string
): Promise<Subscription | null> {
  const { data, error } = await supabase
    .from("subscriptions")
    .select(SUBSCRIPTION_COLUMNS)
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .single();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data as unknown as Subscription;
}

export async function getAmountHistoryForSubscription(
  supabase: SupabaseClient,
  subscriptionId: string
): Promise<SubscriptionAmountHistoryEntry[]> {
  const { data, error } = await supabase
    .from("subscription_amount_history")
    .select(
      "id, subscription_id, old_amount, new_amount, effective_date, reason, changed_by, created_at, changed_by_profile:profiles(id, full_name, email)"
    )
    .eq("subscription_id", subscriptionId)
    .order("effective_date", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as SubscriptionAmountHistoryEntry[];
}

export async function getAllAmountHistory(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<SubscriptionAmountHistoryEntry[]> {
  const { data, error } = await supabase
    .from("subscription_amount_history")
    .select(
      "id, subscription_id, old_amount, new_amount, effective_date, reason, changed_by, created_at, subscription:subscriptions!inner(workspace_id)"
    )
    .eq("subscription.workspace_id", workspaceId)
    .order("effective_date", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as SubscriptionAmountHistoryEntry[];
}

// ---------- Module Paiements v2 : plan -> échéances -> paiements -> affectations ----------

const PLAN_COLUMNS =
  "id, prospect_id, deal_id, subscription_id, total_amount, currency, deposit_type, deposit_value, owner_id, notes, is_archived, created_by, updated_by, created_at, updated_at, prospect:prospects(id, first_name, last_name, company), owner:profiles!payment_plans_owner_id_fkey(id, full_name, email), deal:deals(id, name), subscription:subscriptions(id, name)";

export async function getPaymentPlans(
  supabase: SupabaseClient,
  workspaceId: string,
  options: { includeArchived?: boolean } = {}
): Promise<PaymentPlan[]> {
  let query = supabase
    .from("payment_plans")
    .select(PLAN_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (!options.includeArchived) query = query.eq("is_archived", false);

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as PaymentPlan[];
}

export async function getPaymentPlanById(
  supabase: SupabaseClient,
  id: string,
  workspaceId: string
): Promise<PaymentPlan | null> {
  const { data, error } = await supabase
    .from("payment_plans")
    .select(PLAN_COLUMNS)
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .single();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data as unknown as PaymentPlan;
}

const RAW_INSTALLMENT_COLUMNS =
  "id, payment_plan_id, type, sequence_number, installment_count, due_date, expected_amount, status, notes, cancelled_at, cancelled_reason, created_at, updated_at";

type RawInstallment = Omit<PaymentInstallment, "allocated_amount">;

// L'allocated_amount n'est jamais stocké : il est calculé ici à partir des
// affectations reliées à des paiements non annulés, puis le statut est
// recalculé pour rester cohérent avec ce montant (jamais avec un champ
// amount_paid qui pourrait dévier de la réalité — section 21).
async function hydrateInstallments(
  supabase: SupabaseClient,
  raw: RawInstallment[]
): Promise<PaymentInstallment[]> {
  if (raw.length === 0) return [];
  const ids = raw.map((i) => i.id);

  const { data: allocations, error } = await supabase
    .from("payment_allocations")
    .select("installment_id, allocated_amount, payment:payments!inner(is_cancelled)")
    .in("installment_id", ids);
  if (error && !isMissingTableError(error.code)) throw error;

  const sums = new Map<string, number>();
  for (const row of (allocations ?? []) as unknown as {
    installment_id: string;
    allocated_amount: number;
    payment: { is_cancelled: boolean } | { is_cancelled: boolean }[];
  }[]) {
    const payment = Array.isArray(row.payment) ? row.payment[0] : row.payment;
    if (payment?.is_cancelled) continue;
    sums.set(row.installment_id, (sums.get(row.installment_id) ?? 0) + row.allocated_amount);
  }

  const today = todayIso();
  return raw.map((inst) => {
    const allocated_amount = Math.round((sums.get(inst.id) ?? 0) * 100) / 100;
    const status = computeInstallmentStatus(
      { ...inst, allocated_amount, isDisputed: inst.status === "disputed" },
      today
    );
    return { ...inst, allocated_amount, status };
  });
}

export async function getInstallmentsForPlan(
  supabase: SupabaseClient,
  planId: string
): Promise<PaymentInstallment[]> {
  const { data, error } = await supabase
    .from("payment_installments")
    .select(RAW_INSTALLMENT_COLUMNS)
    .eq("payment_plan_id", planId)
    .order("sequence_number", { ascending: true });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return hydrateInstallments(supabase, (data ?? []) as unknown as RawInstallment[]);
}

// Source unique pour tout le module Paiements : un plan + ses échéances déjà
// hydratées (allocated_amount, statut). Le tableau principal, la vue "En
// retard" et la fiche client dérivent tous de cette même fonction.
export async function getAllPaymentPlansWithInstallments(
  supabase: SupabaseClient,
  workspaceId: string,
  options: { includeArchived?: boolean } = {}
): Promise<{ plan: PaymentPlan; installments: PaymentInstallment[] }[]> {
  const plans = await getPaymentPlans(supabase, workspaceId, options);
  if (plans.length === 0) return [];

  const { data, error } = await supabase
    .from("payment_installments")
    .select(RAW_INSTALLMENT_COLUMNS)
    .in("payment_plan_id", plans.map((p) => p.id))
    .order("sequence_number", { ascending: true });
  if (error && !isMissingTableError(error.code)) throw error;

  const hydrated = await hydrateInstallments(supabase, (data ?? []) as unknown as RawInstallment[]);
  const byPlan = new Map<string, PaymentInstallment[]>();
  for (const inst of hydrated) {
    if (!byPlan.has(inst.payment_plan_id)) byPlan.set(inst.payment_plan_id, []);
    byPlan.get(inst.payment_plan_id)!.push(inst);
  }

  return plans.map((plan) => ({ plan, installments: byPlan.get(plan.id) ?? [] }));
}

// `subscriptionId` provient toujours d'un abonnement déjà filtré par workspace.
export async function getPaymentPlanForSubscription(
  supabase: SupabaseClient,
  subscriptionId: string
): Promise<PaymentPlan | null> {
  const { data, error } = await supabase
    .from("payment_plans")
    .select(PLAN_COLUMNS)
    .eq("subscription_id", subscriptionId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (isMissingTableError(error.code)) return null;
    throw error;
  }
  return data as unknown as PaymentPlan | null;
}

const PAYMENT_COLUMNS =
  "id, payment_plan_id, amount, currency, received_at, method, reference, comment, attachment_url, is_cancelled, cancelled_reason, cancelled_at, is_disputed, recorded_by, created_at, updated_at, recorded_by_profile:profiles!payments_recorded_by_fkey(id, full_name, email)";

export async function getPaymentsForPlan(supabase: SupabaseClient, planId: string): Promise<Payment[]> {
  const { data, error } = await supabase
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("payment_plan_id", planId)
    .order("received_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as Payment[];
}

export async function getAllPayments(supabase: SupabaseClient, workspaceId: string): Promise<Payment[]> {
  const { data, error } = await supabase
    .from("payments")
    .select(PAYMENT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("received_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as Payment[];
}

export async function getAllocationsForPayment(
  supabase: SupabaseClient,
  paymentId: string
): Promise<PaymentAllocation[]> {
  const { data, error } = await supabase
    .from("payment_allocations")
    .select("id, payment_id, installment_id, allocated_amount, created_at")
    .eq("payment_id", paymentId);
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as PaymentAllocation[];
}

export async function getCorrectionsForPayment(
  supabase: SupabaseClient,
  paymentId: string
): Promise<PaymentCorrection[]> {
  const { data, error } = await supabase
    .from("payment_corrections")
    .select(
      "id, payment_id, field, old_value, new_value, reason, corrected_by, corrected_at, corrected_by_profile:profiles(id, full_name, email)"
    )
    .eq("payment_id", paymentId)
    .order("corrected_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as PaymentCorrection[];
}

export async function getAllReminders(
  supabase: SupabaseClient,
  workspaceId: string
): Promise<PaymentReminder[]> {
  const { data, error } = await supabase
    .from("payment_reminders")
    .select("id, payment_plan_id, note, created_by, created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as PaymentReminder[];
}

export async function getRemindersForPlan(
  supabase: SupabaseClient,
  planId: string
): Promise<PaymentReminder[]> {
  const { data, error } = await supabase
    .from("payment_reminders")
    .select("id, payment_plan_id, note, created_by, created_at, created_by_profile:profiles(id, full_name, email)")
    .eq("payment_plan_id", planId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTableError(error.code)) return [];
    throw error;
  }
  return (data ?? []) as unknown as PaymentReminder[];
}
