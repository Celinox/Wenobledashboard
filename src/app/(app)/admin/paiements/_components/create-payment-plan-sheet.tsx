"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProspectPicker } from "@/app/(app)/crm/affaires/_components/prospect-picker";
import type { ProfileRow } from "@/lib/crm/queries";
import { createPaymentPlan, createInstallments } from "@/lib/admin/payment-plans-actions";
import { buildInstallmentSchedule } from "@/lib/admin/payments";
import { addMonths, todayIso } from "@/lib/admin/dates";
import { DEPOSIT_TYPE_LABELS, INSTALLMENT_TYPE_LABELS, type DepositType, type Subscription } from "@/lib/admin/types";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };

const STEP_LABELS = ["Client", "Montant", "Échéancier", "Vérification"];
const FREQUENCIES = [
  { value: "1", label: "Mensuelle" },
  { value: "3", label: "Trimestrielle" },
  { value: "6", label: "Semestrielle" },
  { value: "12", label: "Annuelle" },
];

export function CreatePaymentPlanSheet({
  prospects,
  profiles,
  subscriptions,
  currentProfileId,
}: {
  prospects: ProspectOption[];
  profiles: ProfileRow[];
  subscriptions: Subscription[];
  currentProfileId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const [prospectsState, setProspectsState] = useState(prospects);
  const [prospectId, setProspectId] = useState("");
  const [subscriptionId, setSubscriptionId] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const [ownerId, setOwnerId] = useState(currentProfileId ?? "");
  const [notes, setNotes] = useState("");

  const [depositType, setDepositType] = useState<DepositType>("none");
  const [depositValue, setDepositValue] = useState("0");
  const [installmentCount, setInstallmentCount] = useState("1");
  const [firstDueDate, setFirstDueDate] = useState(todayIso());
  const [frequencyMonths, setFrequencyMonths] = useState("1");
  const [editedRows, setEditedRows] = useState<
    { type: string; sequence_number: number; installment_count: number; due_date: string; expected_amount: number }[] | null
  >(null);

  function reset() {
    setStep(0);
    setProspectId("");
    setSubscriptionId("");
    setTotalAmount("");
    setCurrency("EUR");
    setNotes("");
    setDepositType("none");
    setDepositValue("0");
    setInstallmentCount("1");
    setFirstDueDate(todayIso());
    setFrequencyMonths("1");
    setEditedRows(null);
  }

  const amountNumber = Number(totalAmount) || 0;
  const previewRows =
    editedRows ??
    (amountNumber > 0
      ? buildInstallmentSchedule({
          totalAmount: amountNumber,
          depositType,
          depositValue: Number(depositValue) || 0,
          installmentCount: Number(installmentCount) || 0,
          firstDueDate,
          frequencyMonths: Number(frequencyMonths) || 1,
          addMonths,
        })
      : []);

  function regeneratePreview() {
    setEditedRows(null);
  }

  const previewTotal = Math.round(previewRows.reduce((sum, r) => sum + r.expected_amount, 0) * 100) / 100;

  const canGoNext =
    (step === 0 && Boolean(prospectId)) ||
    (step === 1 && amountNumber > 0) ||
    step === 2;

  function handleCreate() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("prospectId", prospectId);
      if (subscriptionId) fd.set("subscriptionId", subscriptionId);
      fd.set("totalAmount", String(amountNumber));
      fd.set("currency", currency);
      fd.set("depositType", depositType);
      fd.set("depositValue", depositValue);
      if (ownerId) fd.set("ownerId", ownerId);
      if (notes.trim()) fd.set("notes", notes.trim());

      const result = await createPaymentPlan(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }

      if (previewRows.length > 0 && result.planId) {
        const scheduleResult = await createInstallments(result.planId, previewRows as never);
        if (scheduleResult?.error) {
          toast.error(`Dossier créé, mais échéancier échoué : ${scheduleResult.error}`);
        }
      }

      toast.success("Dossier de paiement créé");
      router.refresh();
      setOpen(false);
      reset();
    });
  }

  const subscriptionsForClient = subscriptions.filter((s) => s.prospect_id === prospectId);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus className="size-4" />
        Créer un suivi de paiement
      </Button>
      <SheetContent className="w-full overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle>Créer un suivi de paiement</SheetTitle>
          <div className="flex items-center gap-2 pt-2 text-xs text-muted-foreground">
            {STEP_LABELS.map((label, i) => (
              <span
                key={label}
                className={`rounded-full px-2 py-1 ${i === step ? "bg-accent-orange text-white" : "bg-surface-subtle"}`}
              >
                {i + 1}. {label}
              </span>
            ))}
          </div>
        </SheetHeader>

        <div className="space-y-4 px-4 pb-6">
          {step === 0 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Client</Label>
                <ProspectPicker
                  prospects={prospectsState}
                  value={prospectId}
                  onChange={setProspectId}
                  onProspectCreated={(p) => {
                    setProspectsState((prev) => [...prev, p]);
                    setProspectId(p.id);
                  }}
                  currentProfileId={currentProfileId}
                />
              </div>
              {prospectId && subscriptionsForClient.length > 0 && (
                <div className="space-y-1.5">
                  <Label>Abonnement associé (optionnel)</Label>
                  <Select value={subscriptionId || "none"} onValueChange={(v) => setSubscriptionId(v === "none" ? "" : (v ?? ""))}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Aucun">
                        {(v: string | null) =>
                          subscriptionsForClient.find((s) => s.id === v)?.name ?? "Aucun"
                        }
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Aucun</SelectItem>
                      {subscriptionsForClient.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Responsable</Label>
                <Select value={ownerId || undefined} onValueChange={(v) => setOwnerId(v ?? "")}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Choisir">
                      {(v: string | null) => {
                        const p = profiles.find((pr) => pr.id === v);
                        return p ? p.full_name || p.email : "Choisir";
                      }}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {profiles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name || p.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Montant total contractuel</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={totalAmount}
                    onChange={(e) => {
                      setTotalAmount(e.target.value);
                      setEditedRows(null);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Devise</Label>
                  <Select value={currency} onValueChange={(v) => setCurrency(v ?? "EUR")}>
                    <SelectTrigger className="w-full">
                      <SelectValue>{(v: string | null) => v ?? "EUR"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EUR">EUR</SelectItem>
                      <SelectItem value="USD">USD</SelectItem>
                      <SelectItem value="GBP">GBP</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Acompte</Label>
                  <Select
                    value={depositType}
                    onValueChange={(v) => {
                      setDepositType((v as DepositType) ?? "none");
                      setEditedRows(null);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>{(v: string | null) => DEPOSIT_TYPE_LABELS[(v as DepositType) ?? "none"]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(DEPOSIT_TYPE_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {depositType !== "none" && (
                  <div className="space-y-1.5">
                    <Label>{depositType === "percent" ? "Acompte (%)" : "Acompte (montant)"}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={depositValue}
                      onChange={(e) => {
                        setDepositValue(e.target.value);
                        setEditedRows(null);
                      }}
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label>Commentaire interne</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label>Nombre de paiements après acompte</Label>
                  <Input
                    type="number"
                    min={0}
                    value={installmentCount}
                    onChange={(e) => {
                      setInstallmentCount(e.target.value);
                      setEditedRows(null);
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Fréquence</Label>
                  <Select
                    value={frequencyMonths}
                    onValueChange={(v) => {
                      setFrequencyMonths(v ?? "1");
                      setEditedRows(null);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>
                        {(v: string | null) => FREQUENCIES.find((f) => f.value === v)?.label ?? "Mensuelle"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {FREQUENCIES.map((f) => (
                        <SelectItem key={f.value} value={f.value}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Date du premier paiement</Label>
                  <Input
                    type="date"
                    value={firstDueDate}
                    onChange={(e) => {
                      setFirstDueDate(e.target.value);
                      setEditedRows(null);
                    }}
                  />
                </div>
              </div>

              {previewRows.length > 0 && (
                <div className="space-y-2 rounded-md border border-border p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">Aperçu de l&apos;échéancier (modifiable)</p>
                    {editedRows && (
                      <Button type="button" variant="ghost" size="sm" onClick={regeneratePreview}>
                        Régénérer
                      </Button>
                    )}
                  </div>
                  {previewRows.map((row, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <span className="w-24 shrink-0 text-muted-foreground">
                        {INSTALLMENT_TYPE_LABELS[row.type as keyof typeof INSTALLMENT_TYPE_LABELS]}
                      </span>
                      <Input
                        type="date"
                        className="w-40"
                        value={row.due_date}
                        onChange={(e) => {
                          const rows = [...previewRows];
                          rows[i] = { ...rows[i], due_date: e.target.value };
                          setEditedRows(rows);
                        }}
                      />
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        className="flex-1"
                        value={row.expected_amount}
                        onChange={(e) => {
                          const rows = [...previewRows];
                          rows[i] = { ...rows[i], expected_amount: Number(e.target.value) || 0 };
                          setEditedRows(rows);
                        }}
                      />
                    </div>
                  ))}
                  <p
                    className={`text-xs ${previewTotal !== amountNumber ? "text-destructive" : "text-muted-foreground"}`}
                  >
                    Total échéancier : {previewTotal} {currency}
                    {previewTotal !== amountNumber && ` (doit être égal au montant total : ${amountNumber} ${currency})`}
                  </p>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <p className="text-sm font-medium">Récapitulatif</p>
              <ul className="space-y-1 text-sm text-muted-foreground">
                <li>
                  Client : {prospectsState.find((p) => p.id === prospectId)?.first_name}{" "}
                  {prospectsState.find((p) => p.id === prospectId)?.last_name}
                </li>
                <li>
                  Montant total : {amountNumber} {currency}
                </li>
                <li>
                  Acompte : {depositType === "none" ? "aucun" : `${depositValue}${depositType === "percent" ? "%" : ` ${currency}`}`}
                </li>
                <li>Échéances générées : {previewRows.length}</li>
                <li>Responsable : {profiles.find((p) => p.id === ownerId)?.full_name ?? "—"}</li>
              </ul>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>
            Précédent
          </Button>
          {step < 3 ? (
            <Button disabled={!canGoNext} onClick={() => setStep((s) => s + 1)}>
              Suivant
            </Button>
          ) : (
            <Button disabled={isPending || previewTotal !== amountNumber} onClick={handleCreate}>
              Créer le dossier
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
