"use client";

import { useCallback, useEffect, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import {
  getPaymentPlanForSubscription,
  getInstallmentsForPlan,
  getPaymentsForPlan,
  getAmountHistoryForSubscription,
} from "@/lib/admin/queries";
import type { ProfileRow } from "@/lib/crm/queries";
import type {
  Subscription,
  PaymentInstallment,
  Payment,
  SubscriptionAmountHistoryEntry,
} from "@/lib/admin/types";
import {
  SUBSCRIPTION_STATUS_LABELS,
  FREQUENCY_LABELS,
  INSTALLMENT_STATUS_LABELS,
  INSTALLMENT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
} from "@/lib/admin/types";
import { monthlyEquivalentAmount, computeArr } from "@/lib/admin/mrr";
import { remainingOnInstallment } from "@/lib/admin/payments";

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

export function SubscriptionDetailSheet({
  subscription,
  open,
  onOpenChange,
  profiles,
}: {
  subscription: Subscription | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profiles: ProfileRow[];
}) {
  const [installments, setInstallments] = useState<PaymentInstallment[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [amountHistory, setAmountHistory] = useState<SubscriptionAmountHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const refetch = useCallback(() => {
    if (!subscription) return;
    setLoading(true);
    const supabase = createClient();
    Promise.all([
      getPaymentPlanForSubscription(supabase, subscription.id),
      getAmountHistoryForSubscription(supabase, subscription.id),
    ]).then(async ([plan, history]) => {
      setAmountHistory(history);
      if (!plan) {
        setInstallments([]);
        setPayments([]);
        setLoading(false);
        return;
      }
      const [inst, pays] = await Promise.all([
        getInstallmentsForPlan(supabase, plan.id),
        getPaymentsForPlan(supabase, plan.id),
      ]);
      setInstallments(inst);
      setPayments(pays);
      setLoading(false);
    });
  }, [subscription]);

  useEffect(() => {
    if (!open || !subscription) return;
    refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, subscription?.id]);

  if (!subscription) return null;

  const mrr = monthlyEquivalentAmount(
    subscription.amount,
    subscription.frequency,
    subscription.custom_interval_months
  );
  const arr = computeArr(mrr);
  const totalRemaining = installments.reduce((sum, i) => sum + remainingOnInstallment(i), 0);
  const ownerName = profiles.find((p) => p.id === subscription.owner_id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="text-xl">{subscription.name}</SheetTitle>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">{SUBSCRIPTION_STATUS_LABELS[subscription.status]}</Badge>
            <span>
              {subscription.prospect
                ? `${subscription.prospect.first_name} ${subscription.prospect.last_name}`
                : "—"}
              {subscription.prospect?.company ? ` · ${subscription.prospect.company}` : ""}
            </span>
            <span>· Responsable : {ownerName?.full_name || ownerName?.email || "—"}</span>
          </div>
        </SheetHeader>

        <div className="px-4 pb-6">
          <Tabs defaultValue="apercu">
            <TabsList>
              <TabsTrigger value="apercu">Aperçu</TabsTrigger>
              <TabsTrigger value="echeancier">Échéancier</TabsTrigger>
              <TabsTrigger value="paiements">Paiements</TabsTrigger>
              <TabsTrigger value="historique">Historique</TabsTrigger>
            </TabsList>

            <TabsContent value="apercu" className="space-y-4 pt-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">MRR</p>
                  <p className="text-lg font-semibold">{formatAmount(mrr, subscription.currency)}</p>
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">ARR</p>
                  <p className="text-lg font-semibold">{formatAmount(arr, subscription.currency)}</p>
                </div>
              </div>
              <ul className="space-y-1.5 text-sm">
                <li>Montant : {formatAmount(subscription.amount, subscription.currency)} ({FREQUENCY_LABELS[subscription.frequency]})</li>
                <li>
                  Du {subscription.start_date} {subscription.end_date ? `au ${subscription.end_date}` : "(sans date de fin)"}
                </li>
                {subscription.commitment_months && <li>Engagement : {subscription.commitment_months} mois</li>}
                <li>Prochaine échéance : {subscription.next_due_date ?? "—"}</li>
                <li>Solde restant sur les échéances : {formatAmount(totalRemaining, subscription.currency)}</li>
                {subscription.notice_date && <li>Préavis : {subscription.notice_date}</li>}
                {subscription.notes && <li>Notes : {subscription.notes}</li>}
              </ul>
            </TabsContent>

            <TabsContent value="echeancier" className="pt-4">
              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : installments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune échéance prévue.</p>
              ) : (
                <ul className="space-y-1.5">
                  {installments.map((inst) => (
                    <li
                      key={inst.id}
                      className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                    >
                      <span>
                        {INSTALLMENT_TYPE_LABELS[inst.type]} {inst.sequence_number}/
                        {inst.installment_count} · {inst.due_date}
                      </span>
                      <span className="flex items-center gap-2">
                        <span>{formatAmount(inst.expected_amount, subscription.currency)}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {INSTALLMENT_STATUS_LABELS[inst.status]}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="paiements" className="pt-4">
              {loading ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun paiement enregistré.</p>
              ) : (
                <ul className="space-y-1.5">
                  {payments.map((p) => (
                    <li
                      key={p.id}
                      className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm ${
                        p.is_cancelled ? "border-border opacity-50 line-through" : "border-border"
                      }`}
                    >
                      <span>
                        {p.received_at} · {PAYMENT_METHOD_LABELS[p.method]}
                        {p.reference ? ` · ${p.reference}` : ""}
                      </span>
                      <span>{formatAmount(p.amount, p.currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="historique" className="pt-4">
              {amountHistory.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune modification de montant enregistrée.</p>
              ) : (
                <ul className="space-y-1.5">
                  {amountHistory.map((h) => (
                    <li key={h.id} className="rounded-md border border-border px-3 py-2 text-sm">
                      <p>
                        {formatAmount(h.old_amount, subscription.currency)} →{" "}
                        {formatAmount(h.new_amount, subscription.currency)}{" "}
                        <span className="text-xs text-muted-foreground">à partir du {h.effective_date}</span>
                      </p>
                      {h.reason && <p className="text-xs text-muted-foreground">{h.reason}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
