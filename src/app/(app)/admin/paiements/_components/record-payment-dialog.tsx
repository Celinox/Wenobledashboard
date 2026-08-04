"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { recordPayment } from "@/lib/admin/payments-actions";
import { remainingOnInstallment, suggestAllocation } from "@/lib/admin/payments";
import { PAYMENT_METHOD_LABELS, INSTALLMENT_TYPE_LABELS, type PaymentInstallment, type PaymentMethod, type PaymentPlan } from "@/lib/admin/types";
import { todayIso } from "@/lib/admin/dates";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };
type PlanEntry = { plan: PaymentPlan; installments: PaymentInstallment[] };

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
}

export function RecordPaymentDialog({
  prospects,
  plans,
  defaultPlanId,
  trigger,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: {
  prospects: ProspectOption[];
  plans: PlanEntry[];
  defaultPlanId?: string;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = setControlledOpen ?? setInternalOpen;
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const [prospectId, setProspectId] = useState("");
  const [planId, setPlanId] = useState(defaultPlanId ?? "");
  const [amount, setAmount] = useState("");
  const [receivedAt, setReceivedAt] = useState(todayIso());
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [reference, setReference] = useState("");
  const [comment, setComment] = useState("");
  const [allocations, setAllocations] = useState<Record<string, string>>({});

  useEffect(() => {
    if (defaultPlanId) {
      setPlanId(defaultPlanId);
      const entry = plans.find((p) => p.plan.id === defaultPlanId);
      if (entry) setProspectId(entry.plan.prospect_id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultPlanId, open]);

  const plansForClient = useMemo(
    () => plans.filter((p) => p.plan.prospect_id === prospectId),
    [plans, prospectId]
  );
  const selectedPlan = plans.find((p) => p.plan.id === planId);
  const outstandingInstallments = (selectedPlan?.installments ?? []).filter(
    (i) => i.status !== "cancelled" && i.status !== "paid"
  );

  const amountNumber = Number(amount) || 0;
  const allocatedTotal = Object.values(allocations).reduce((sum, v) => sum + (Number(v) || 0), 0);
  const unallocated = Math.round((amountNumber - allocatedTotal) * 100) / 100;

  function reset() {
    setProspectId("");
    setPlanId(defaultPlanId ?? "");
    setAmount("");
    setReceivedAt(todayIso());
    setMethod("transfer");
    setReference("");
    setComment("");
    setAllocations({});
  }

  function applyAutoAllocation() {
    if (!selectedPlan) return;
    const suggestion = suggestAllocation(amountNumber, selectedPlan.installments);
    const next: Record<string, string> = {};
    for (const s of suggestion) next[s.installmentId] = String(s.amount);
    setAllocations(next);
  }

  function handleSubmit() {
    if (!planId || !amount || !receivedAt) {
      toast.error("Dossier, montant et date sont requis.");
      return;
    }
    if (allocatedTotal > amountNumber + 0.01) {
      toast.error("Le total réparti dépasse le montant du paiement.");
      return;
    }

    startTransition(async () => {
      const fd = new FormData();
      fd.set("planId", planId);
      fd.set("amount", amount);
      fd.set("receivedAt", receivedAt);
      fd.set("method", method);
      if (reference.trim()) fd.set("reference", reference.trim());
      if (comment.trim()) fd.set("comment", comment.trim());
      const allocationsPayload = Object.entries(allocations)
        .filter(([, v]) => Number(v) > 0)
        .map(([installmentId, v]) => ({ installmentId, amount: Number(v) }));
      fd.set("allocations", JSON.stringify(allocationsPayload));

      const result = await recordPayment(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success(
        result.unallocated && result.unallocated > 0
          ? `Paiement enregistré — ${formatAmount(result.unallocated, selectedPlan?.plan.currency ?? "EUR")} restent à affecter`
          : "Paiement enregistré"
      );
      router.refresh();
      setOpen(false);
      reset();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      {trigger ? (
        <DialogTrigger render={trigger as React.ReactElement} />
      ) : (
        <DialogTrigger
          render={
            <Button size="sm">
              <Plus className="size-4" />
              Enregistrer un paiement
            </Button>
          }
        />
      )}
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Enregistrer un paiement</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {!defaultPlanId && (
            <div className="space-y-1.5">
              <Label>Client</Label>
              <Select
                value={prospectId || undefined}
                onValueChange={(v) => {
                  setProspectId(v ?? "");
                  setPlanId("");
                  setAllocations({});
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choisir un client">
                    {(v: string | null) => {
                      const p = prospects.find((pr) => pr.id === v);
                      return p ? `${p.first_name} ${p.last_name}` : "Choisir un client";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {prospects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.first_name} {p.last_name}
                      {p.company ? ` — ${p.company}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {!defaultPlanId && prospectId && (
            <div className="space-y-1.5">
              <Label>Dossier de paiement</Label>
              {plansForClient.length === 0 ? (
                <p className="rounded-md border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                  Ce client n&apos;a aucun dossier de paiement. Crée d&apos;abord un suivi de paiement.
                </p>
              ) : (
                <Select
                  value={planId || undefined}
                  onValueChange={(v) => {
                    setPlanId(v ?? "");
                    setAllocations({});
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choisir un dossier">
                      {(v: string | null) => {
                        const entry = plansForClient.find((p) => p.plan.id === v);
                        return entry ? formatAmount(entry.plan.total_amount, entry.plan.currency) : "Choisir un dossier";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {plansForClient.map((p) => (
                      <SelectItem key={p.plan.id} value={p.plan.id}>
                        {formatAmount(p.plan.total_amount, p.plan.currency)}
                        {p.plan.notes ? ` — ${p.plan.notes}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Montant reçu</Label>
              <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Date de réception</Label>
              <Input type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Moyen de paiement</Label>
              <Select value={method} onValueChange={(v) => setMethod((v as PaymentMethod) ?? "transfer")}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string | null) => PAYMENT_METHOD_LABELS[(v as PaymentMethod) ?? "transfer"]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Référence</Label>
              <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Ex. virement #1234" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Commentaire</Label>
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={2} />
          </div>

          {planId && (
            <div className="space-y-2 rounded-md border border-border p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Affectation aux échéances (optionnel)</p>
                {amountNumber > 0 && outstandingInstallments.length > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={applyAutoAllocation}>
                    <Wand2 className="size-3.5" />
                    Répartir automatiquement
                  </Button>
                )}
              </div>

              {outstandingInstallments.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Aucune échéance en attente sur ce dossier. Le paiement sera enregistré comme « à
                  affecter ».
                </p>
              ) : (
                <div className="space-y-2">
                  {outstandingInstallments.map((inst) => (
                    <div key={inst.id} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 truncate text-muted-foreground">
                        {INSTALLMENT_TYPE_LABELS[inst.type]} · {inst.due_date} · reste{" "}
                        {formatAmount(remainingOnInstallment(inst), selectedPlan?.plan.currency ?? "EUR")}
                      </span>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        className="w-28"
                        value={allocations[inst.id] ?? ""}
                        onChange={(e) =>
                          setAllocations((prev) => ({ ...prev, [inst.id]: e.target.value }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              <p className={`text-xs ${unallocated < 0 ? "text-destructive" : "text-muted-foreground"}`}>
                {unallocated === 0
                  ? "Montant entièrement affecté."
                  : unallocated > 0
                    ? `${formatAmount(unallocated, selectedPlan?.plan.currency ?? "EUR")} resteront à affecter.`
                    : "Le total affecté dépasse le montant du paiement."}
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button onClick={handleSubmit} disabled={isPending} className="w-full">
            Enregistrer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
