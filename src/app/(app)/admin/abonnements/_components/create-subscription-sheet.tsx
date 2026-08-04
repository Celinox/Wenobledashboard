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
import { createSubscription } from "@/lib/admin/subscriptions-actions";
import { createPaymentPlan, createInstallments } from "@/lib/admin/payment-plans-actions";
import { monthlyEquivalentAmount, computeArr, monthsForFrequency } from "@/lib/admin/mrr";
import { computeDepositAmount, splitIntoInstallments, buildInstallmentSchedule } from "@/lib/admin/payments";
import { FREQUENCY_LABELS, type DepositType, type SubscriptionFrequency } from "@/lib/admin/types";
import { addMonths, todayIso } from "@/lib/admin/dates";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };

const STEP_LABELS = ["Client", "Conditions", "Facturation", "Vérification"];

export function CreateSubscriptionSheet({
  prospects,
  profiles,
  currentProfileId,
}: {
  prospects: ProspectOption[];
  profiles: ProfileRow[];
  currentProfileId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const [prospectsState, setProspectsState] = useState(prospects);
  const [prospectId, setProspectId] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<SubscriptionFrequency>("monthly");
  const [customIntervalMonths, setCustomIntervalMonths] = useState("2");
  const [startDate, setStartDate] = useState(todayIso());
  const [endDate, setEndDate] = useState("");
  const [commitmentMonths, setCommitmentMonths] = useState("12");
  const [currency, setCurrency] = useState("EUR");
  const [ownerId, setOwnerId] = useState(currentProfileId ?? "");
  const [notes, setNotes] = useState("");

  const [depositType, setDepositType] = useState<DepositType>("none");
  const [depositValue, setDepositValue] = useState("0");
  const [installmentCount, setInstallmentCount] = useState("1");
  const [generateSchedule, setGenerateSchedule] = useState(false);

  function reset() {
    setStep(0);
    setProspectId("");
    setName("");
    setAmount("");
    setFrequency("monthly");
    setStartDate(todayIso());
    setEndDate("");
    setCommitmentMonths("12");
    setNotes("");
    setDepositType("none");
    setDepositValue("0");
    setInstallmentCount("1");
    setGenerateSchedule(false);
  }

  const amountNumber = Number(amount) || 0;
  const mrr = monthlyEquivalentAmount(amountNumber, frequency, Number(customIntervalMonths) || null);
  const arr = computeArr(mrr);
  const totalContractual =
    commitmentMonths && Number(commitmentMonths) > 0 ? Math.round(mrr * Number(commitmentMonths) * 100) / 100 : null;

  const deposit = generateSchedule ? computeDepositAmount(amountNumber, depositType, Number(depositValue) || 0) : 0;
  const previewInstallments =
    generateSchedule && amountNumber > 0
      ? splitIntoInstallments(Math.round((amountNumber - deposit) * 100) / 100, Number(installmentCount) || 0)
      : [];

  const canGoNext =
    (step === 0 && Boolean(prospectId)) ||
    (step === 1 && Boolean(name.trim()) && amountNumber > 0 && Boolean(startDate)) ||
    step === 2;

  function handleCreate() {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("prospectId", prospectId);
      fd.set("name", name.trim());
      fd.set("amount", String(amountNumber));
      fd.set("frequency", frequency);
      if (frequency === "custom") fd.set("customIntervalMonths", customIntervalMonths);
      fd.set("startDate", startDate);
      if (endDate) fd.set("endDate", endDate);
      if (commitmentMonths) fd.set("commitmentMonths", commitmentMonths);
      fd.set("currency", currency);
      if (ownerId) fd.set("ownerId", ownerId);
      if (notes.trim()) fd.set("notes", notes.trim());

      const result = await createSubscription(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }

      if (generateSchedule && result.subscriptionId) {
        const planFd = new FormData();
        planFd.set("prospectId", prospectId);
        planFd.set("subscriptionId", result.subscriptionId);
        planFd.set("totalAmount", String(amountNumber));
        planFd.set("currency", currency);
        planFd.set("depositType", depositType);
        planFd.set("depositValue", String(Number(depositValue) || 0));
        if (ownerId) planFd.set("ownerId", ownerId);

        const planResult = await createPaymentPlan(planFd);
        if (planResult?.error) {
          toast.error(`Abonnement créé, mais dossier de paiement échoué : ${planResult.error}`);
        } else if (planResult.planId) {
          const rows = buildInstallmentSchedule({
            totalAmount: amountNumber,
            depositType,
            depositValue: Number(depositValue) || 0,
            installmentCount: Number(installmentCount) || 0,
            firstDueDate: startDate,
            frequencyMonths: monthsForFrequency(frequency, Number(customIntervalMonths) || null),
            addMonths,
          });
          const scheduleResult = await createInstallments(planResult.planId, rows);
          if (scheduleResult?.error) toast.error(`Abonnement créé, mais échéancier échoué : ${scheduleResult.error}`);
        }
      }

      toast.success("Abonnement créé");
      router.refresh();
      setOpen(false);
      reset();
    });
  }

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
        Ajouter un abonnement
      </Button>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>Ajouter un abonnement</SheetTitle>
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
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Nom de l&apos;abonnement</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Accompagnement SEO mensuel" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Montant</Label>
                  <Input type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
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
                  <Label>Fréquence</Label>
                  <Select value={frequency} onValueChange={(v) => setFrequency((v as SubscriptionFrequency) ?? "monthly")}>
                    <SelectTrigger className="w-full">
                      <SelectValue>{(v: string | null) => FREQUENCY_LABELS[(v as SubscriptionFrequency) ?? "monthly"]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(FREQUENCY_LABELS).map(([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {frequency === "custom" && (
                  <div className="space-y-1.5">
                    <Label>Intervalle (mois)</Label>
                    <Input
                      type="number"
                      min={1}
                      value={customIntervalMonths}
                      onChange={(e) => setCustomIntervalMonths(e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Date de début</Label>
                  <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Date de fin (optionnel)</Label>
                  <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Engagement (mois)</Label>
                  <Input type="number" min={0} value={commitmentMonths} onChange={(e) => setCommitmentMonths(e.target.value)} />
                </div>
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
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={generateSchedule}
                  onChange={(e) => setGenerateSchedule(e.target.checked)}
                  className="size-4 accent-accent-orange"
                />
                Générer un échéancier de paiement pour cet abonnement
              </label>

              {generateSchedule && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Acompte</Label>
                      <Select value={depositType} onValueChange={(v) => setDepositType((v as DepositType) ?? "none")}>
                        <SelectTrigger className="w-full">
                          <SelectValue>
                            {(v: string | null) =>
                              v === "fixed" ? "Montant fixe" : v === "percent" ? "Pourcentage" : "Aucun"
                            }
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Aucun</SelectItem>
                          <SelectItem value="fixed">Montant fixe</SelectItem>
                          <SelectItem value="percent">Pourcentage</SelectItem>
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
                          onChange={(e) => setDepositValue(e.target.value)}
                        />
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label>Nombre d&apos;échéances après acompte</Label>
                    <Input
                      type="number"
                      min={0}
                      value={installmentCount}
                      onChange={(e) => setInstallmentCount(e.target.value)}
                    />
                  </div>
                  {previewInstallments.length > 0 && (
                    <div className="rounded-md border border-border p-3 text-sm">
                      <p className="mb-1.5 font-medium">Aperçu</p>
                      {deposit > 0 && <p>Acompte : {deposit} {currency}</p>}
                      {previewInstallments.map((amt, i) => (
                        <p key={i} className="text-muted-foreground">
                          Échéance {i + 1} : {amt} {currency}
                        </p>
                      ))}
                    </div>
                  )}
                </>
              )}

              <div className="space-y-1.5">
                <Label>Commentaire interne</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <p className="text-sm font-medium">Récapitulatif</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">MRR généré</p>
                  <p className="text-lg font-semibold">{mrr.toFixed(2)} {currency}</p>
                </div>
                <div className="rounded-md border border-border p-3">
                  <p className="text-xs text-muted-foreground">ARR équivalent</p>
                  <p className="text-lg font-semibold">{arr.toFixed(2)} {currency}</p>
                </div>
              </div>
              <ul className="space-y-1 text-sm text-muted-foreground">
                <li>Client : {prospectsState.find((p) => p.id === prospectId)?.first_name} {prospectsState.find((p) => p.id === prospectId)?.last_name}</li>
                <li>Abonnement : {name}</li>
                <li>Du {startDate} {endDate ? `au ${endDate}` : "(sans date de fin)"}</li>
                {totalContractual != null && <li>Montant total contractuel estimé : {totalContractual} {currency}</li>}
                <li>Responsable : {profiles.find((p) => p.id === ownerId)?.full_name ?? "—"}</li>
                {generateSchedule && <li>Échéancier : {deposit > 0 ? `acompte ${deposit} ${currency} + ` : ""}{previewInstallments.length} échéance(s)</li>}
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
            <Button disabled={isPending} onClick={handleCreate}>
              Créer l&apos;abonnement
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
