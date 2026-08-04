"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { createClient } from "@/lib/supabase/client";
import {
  getCorrectionsForPayment,
  getRemindersForPlan,
} from "@/lib/admin/queries";
import { cancelPayment } from "@/lib/admin/payments-actions";
import { cancelInstallment, addReminder, updatePaymentPlanNotes } from "@/lib/admin/payment-plans-actions";
import {
  computePlanTotals,
  computePlanStatus,
  remainingOnInstallment,
} from "@/lib/admin/payments";
import {
  PAYMENT_PLAN_STATUS_LABELS,
  INSTALLMENT_STATUS_LABELS,
  INSTALLMENT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  type PaymentPlan,
  type PaymentInstallment,
  type Payment,
  type PaymentCorrection,
  type PaymentReminder,
} from "@/lib/admin/types";
import { todayIso } from "@/lib/admin/dates";
import { RecordPaymentDialog } from "./record-payment-dialog";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
}

const STATUS_BADGE: Record<string, string> = {
  paid: "bg-success/10 text-success",
  overpaid: "bg-accent-purple/10 text-accent-purple",
  late: "bg-destructive/10 text-destructive",
  partial: "bg-warning/10 text-warning",
  deposit_paid: "bg-warning/10 text-warning",
  unpaid: "bg-surface-subtle text-foreground",
  upcoming: "bg-surface-subtle text-muted-foreground",
};

export function PaymentPlanDetailSheet({
  plan,
  installments,
  payments,
  prospects,
  open,
  onOpenChange,
}: {
  plan: PaymentPlan | null;
  installments: PaymentInstallment[];
  payments: Payment[];
  prospects: ProspectOption[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reminders, setReminders] = useState<PaymentReminder[]>([]);
  const [corrections, setCorrections] = useState<Record<string, PaymentCorrection[]>>({});
  const [reminderNote, setReminderNote] = useState("");
  const [notesDraft, setNotesDraft] = useState(plan?.notes ?? "");
  const [cancelTarget, setCancelTarget] = useState<{ type: "payment" | "installment"; id: string } | null>(null);

  const refetch = useCallback(() => {
    if (!plan) return;
    const supabase = createClient();
    getRemindersForPlan(supabase, plan.id).then(setReminders);
    Promise.all(payments.map((p) => getCorrectionsForPayment(supabase, p.id).then((c) => [p.id, c] as const))).then(
      (entries) => setCorrections(Object.fromEntries(entries))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan?.id]);

  useEffect(() => {
    if (!open || !plan) return;
    setNotesDraft(plan.notes ?? "");
    refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plan?.id]);

  if (!plan) return null;

  const today = todayIso();
  const totals = computePlanTotals(plan, installments, payments, today);
  const status = computePlanStatus(totals, today);
  const percentCollected = plan.total_amount > 0 ? Math.min(100, (totals.totalCollected / plan.total_amount) * 100) : 0;

  function handleCancel(reason: string) {
    if (!cancelTarget) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", cancelTarget.id);
      if (reason) fd.set("reason", reason);
      const result = cancelTarget.type === "payment" ? await cancelPayment(fd) : await cancelInstallment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(cancelTarget.type === "payment" ? "Paiement annulé" : "Échéance annulée");
      router.refresh();
      setCancelTarget(null);
    });
  }

  function handleAddReminder() {
    if (!reminderNote.trim()) return;
    startTransition(async () => {
      const fd = new FormData();
      fd.set("planId", plan!.id);
      fd.set("note", reminderNote.trim());
      const result = await addReminder(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      setReminderNote("");
      refetch();
      router.refresh();
    });
  }

  function handleSaveNotes() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", plan!.id);
      fd.set("notes", notesDraft);
      const result = await updatePaymentPlanNotes(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Notes enregistrées");
      router.refresh();
    });
  }

  const documentedPayments = payments.filter((p) => p.attachment_url);

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
          <SheetHeader>
            <SheetTitle className="text-xl">
              {plan.prospect ? `${plan.prospect.first_name} ${plan.prospect.last_name}` : "Dossier"}
            </SheetTitle>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <Badge className={STATUS_BADGE[status]}>{PAYMENT_PLAN_STATUS_LABELS[status]}</Badge>
              {plan.prospect?.company && <span>{plan.prospect.company}</span>}
              {plan.subscription && <span>· Abonnement lié : {plan.subscription.name}</span>}
            </div>
          </SheetHeader>

          <div className="px-4 pb-6">
            <div className="mb-4 rounded-lg border border-border bg-surface-subtle/40 p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-medium">
                  {formatAmount(totals.totalCollected, plan.currency)} encaissés sur{" "}
                  {formatAmount(plan.total_amount, plan.currency)}
                </p>
                <p className="text-sm font-semibold text-accent-orange">{Math.round(percentCollected)}% encaissé</p>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className="h-full rounded-full bg-accent-orange transition-[width]"
                  style={{ width: `${percentCollected}%` }}
                />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-muted-foreground sm:grid-cols-4">
                <span>Reste à payer : {formatAmount(totals.remaining, plan.currency)}</span>
                <span>
                  Acompte : {formatAmount(totals.depositPaid, plan.currency)} /{" "}
                  {formatAmount(totals.depositExpected, plan.currency)}
                </span>
                <span>
                  Échéances : {totals.installmentsPaid}/{totals.installmentsPlanned} payées
                </span>
                <span>Prochaine : {totals.nextDueDate ?? "—"}</span>
                {totals.lateAmount > 0 && (
                  <span className="text-destructive">En retard : {formatAmount(totals.lateAmount, plan.currency)}</span>
                )}
                {totals.overpaid > 0 && (
                  <span className="text-accent-purple">
                    Crédit client (trop-perçu) : {formatAmount(totals.overpaid, plan.currency)}
                  </span>
                )}
              </div>
              <div className="mt-3">
                <RecordPaymentDialog
                  prospects={prospects}
                  plans={[{ plan, installments }]}
                  defaultPlanId={plan.id}
                  trigger={<Button size="sm">Enregistrer un paiement</Button>}
                />
              </div>
            </div>

            <Tabs defaultValue="resume">
              <TabsList>
                <TabsTrigger value="resume">Résumé</TabsTrigger>
                <TabsTrigger value="echeancier">Échéancier</TabsTrigger>
                <TabsTrigger value="paiements">Paiements reçus</TabsTrigger>
                <TabsTrigger value="historique">Historique</TabsTrigger>
                <TabsTrigger value="documents">Documents</TabsTrigger>
                <TabsTrigger value="notes">Notes</TabsTrigger>
              </TabsList>

              <TabsContent value="resume" className="space-y-2 pt-4 text-sm">
                <ul className="space-y-1.5">
                  <li>Montant total contractuel : {formatAmount(plan.total_amount, plan.currency)}</li>
                  <li>Acompte prévu : {formatAmount(totals.depositExpected, plan.currency)}</li>
                  <li>Acompte payé : {formatAmount(totals.depositPaid, plan.currency)}</li>
                  <li>Reste après acompte (théorique) : {formatAmount(totals.remainingAfterDeposit, plan.currency)}</li>
                  <li>Total encaissé : {formatAmount(totals.totalCollected, plan.currency)}</li>
                  <li>Reste à payer : {formatAmount(totals.remaining, plan.currency)}</li>
                  <li>
                    Échéances : {totals.installmentsPlanned} prévues · {totals.installmentsPaid} payées ·{" "}
                    {totals.installmentsRemaining} restantes
                  </li>
                  {plan.deal && <li>Affaire liée : {plan.deal.name}</li>}
                  {plan.subscription && <li>Abonnement lié : {plan.subscription.name}</li>}
                </ul>

                <div className="mt-4 space-y-1.5">
                  <p className="font-medium">Ajouter une relance</p>
                  <div className="flex gap-2">
                    <Textarea
                      value={reminderNote}
                      onChange={(e) => setReminderNote(e.target.value)}
                      rows={2}
                      placeholder="Ex. relance envoyée par e-mail le..."
                    />
                    <Button disabled={isPending || !reminderNote.trim()} onClick={handleAddReminder}>
                      Ajouter
                    </Button>
                  </div>
                  {reminders[0] && (
                    <p className="text-xs text-muted-foreground">
                      Dernière relance : {reminders[0].created_at.slice(0, 10)} — {reminders[0].note}
                    </p>
                  )}
                </div>
              </TabsContent>

              <TabsContent value="echeancier" className="pt-4">
                {installments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune échéance générée pour ce dossier.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {installments.map((inst) => (
                      <li
                        key={inst.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                      >
                        <span className="flex-1">
                          {INSTALLMENT_TYPE_LABELS[inst.type]} {inst.sequence_number}/{inst.installment_count} ·{" "}
                          {inst.due_date}
                        </span>
                        <span className="text-muted-foreground">
                          {formatAmount(inst.allocated_amount, plan.currency)} /{" "}
                          {formatAmount(inst.expected_amount, plan.currency)}
                        </span>
                        <span className="text-muted-foreground">
                          reste {formatAmount(remainingOnInstallment(inst), plan.currency)}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {INSTALLMENT_STATUS_LABELS[inst.status]}
                        </Badge>
                        {inst.status !== "cancelled" && inst.status !== "paid" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setCancelTarget({ type: "installment", id: inst.id })}
                          >
                            Annuler
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>

              <TabsContent value="paiements" className="pt-4">
                {payments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucun paiement enregistré.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {payments.map((p) => (
                      <li
                        key={p.id}
                        className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${p.is_cancelled ? "border-border opacity-50" : "border-border"}`}
                      >
                        <span className="flex-1">
                          {p.received_at} · {PAYMENT_METHOD_LABELS[p.method]}
                          {p.reference ? ` · ${p.reference}` : ""}
                        </span>
                        <span>{formatAmount(p.amount, p.currency)}</span>
                        {p.is_cancelled ? (
                          <Badge variant="outline" className="text-[10px]">
                            Annulé
                          </Badge>
                        ) : (
                          <Button variant="ghost" size="sm" onClick={() => setCancelTarget({ type: "payment", id: p.id })}>
                            Annuler
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>

              <TabsContent value="historique" className="pt-4">
                <div className="space-y-3">
                  <div>
                    <p className="mb-1.5 text-sm font-medium">Relances</p>
                    {reminders.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Aucune relance enregistrée.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {reminders.map((r) => (
                          <li key={r.id} className="rounded-md border border-border px-3 py-2 text-sm">
                            <p className="text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</p>
                            <p>{r.note}</p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="mb-1.5 text-sm font-medium">Corrections de paiements</p>
                    {Object.values(corrections).flat().length === 0 ? (
                      <p className="text-sm text-muted-foreground">Aucune correction enregistrée.</p>
                    ) : (
                      <ul className="space-y-1.5">
                        {Object.values(corrections)
                          .flat()
                          .map((c) => (
                            <li key={c.id} className="rounded-md border border-border px-3 py-2 text-sm">
                              <p className="text-xs text-muted-foreground">{c.corrected_at.slice(0, 10)}</p>
                              <p>
                                {c.field} : {c.old_value} → {c.new_value}
                              </p>
                              <p className="text-xs text-muted-foreground">{c.reason}</p>
                            </li>
                          ))}
                      </ul>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="documents" className="pt-4">
                {documentedPayments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Aucune pièce jointe. Ajoute un lien vers un document lors de l&apos;enregistrement d&apos;un paiement.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {documentedPayments.map((p) => (
                      <li key={p.id} className="rounded-md border border-border px-3 py-2 text-sm">
                        <a href={p.attachment_url!} target="_blank" rel="noreferrer" className="text-accent-purple underline">
                          {p.reference || p.attachment_url}
                        </a>
                        <span className="ml-2 text-xs text-muted-foreground">{p.received_at}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>

              <TabsContent value="notes" className="space-y-2 pt-4">
                <Textarea value={notesDraft} onChange={(e) => setNotesDraft(e.target.value)} rows={5} />
                <Button size="sm" disabled={isPending} onClick={handleSaveNotes}>
                  Enregistrer les notes
                </Button>
              </TabsContent>
            </Tabs>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={cancelTarget !== null} onOpenChange={(open) => !open && setCancelTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {cancelTarget?.type === "payment" ? "Annuler ce paiement ?" : "Annuler cette échéance ?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Rien n&apos;est supprimé : l&apos;élément reste dans l&apos;historique, marqué comme annulé, et n&apos;est
              plus compté dans les calculs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Retour</AlertDialogCancel>
            <AlertDialogAction disabled={isPending} onClick={() => handleCancel("")}>
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
