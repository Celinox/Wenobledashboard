"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ATTACHMENT_STATUS_LABELS,
  type AttachmentStatus,
  type FinanceCategory,
  type FinanceTransaction,
} from "@/lib/finance/types";
import { categorizeTransaction, createManualTransaction, setTransactionAttachmentStatus, toggleTransactionVerified } from "@/lib/finance/actions";

function formatAmount(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(amount);
}

function TransactionRow({ tx, categories }: { tx: FinanceTransaction; categories: FinanceCategory[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleCategoryChange(categoryId: string) {
    const fd = new FormData();
    fd.set("id", tx.id);
    fd.set("categoryId", categoryId === "none" ? "" : categoryId);
    startTransition(async () => {
      const result = await categorizeTransaction(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleAttachmentChange(status: AttachmentStatus) {
    const fd = new FormData();
    fd.set("id", tx.id);
    fd.set("status", status);
    startTransition(async () => {
      const result = await setTransactionAttachmentStatus(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleToggleVerified() {
    const fd = new FormData();
    fd.set("id", tx.id);
    fd.set("verified", (!tx.is_verified).toString());
    startTransition(async () => {
      const result = await toggleTransactionVerified(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <tr className="border-b border-border last:border-0">
      <td className="px-3 py-2 text-muted-foreground">{new Date(tx.occurred_at).toLocaleDateString("fr-FR")}</td>
      <td className="px-3 py-2 text-foreground">{tx.counterparty_name || tx.label || "—"}</td>
      <td className="px-3 py-2 text-right">
        <span className={tx.direction === "credit" ? "text-success" : "text-destructive"}>
          {tx.direction === "credit" ? "+" : "-"}
          {formatAmount(tx.amount, tx.currency)}
        </span>
      </td>
      <td className="px-3 py-2">
        <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
          {tx.source === "qonto" ? "Qonto" : tx.source === "manual" ? "Saisie manuelle" : "Import"}
        </span>
      </td>
      <td className="px-3 py-2">
        <Select value={tx.category_id ?? "none"} onValueChange={(v) => v && handleCategoryChange(v)} disabled={isPending}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Sans catégorie">
              {() => tx.category?.name ?? "Sans catégorie"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sans catégorie</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className="px-3 py-2">
        <Select value={tx.attachment_status} onValueChange={(v) => v && handleAttachmentChange(v as AttachmentStatus)} disabled={isPending}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Justificatif">{(value: string | null) => ATTACHMENT_STATUS_LABELS[(value as AttachmentStatus) ?? "missing"]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {Object.entries(ATTACHMENT_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className="px-3 py-2">
        <button
          type="button"
          onClick={handleToggleVerified}
          disabled={isPending}
          className={`rounded-full border px-2 py-0.5 text-xs ${tx.is_verified ? "border-success/40 bg-success/10 text-success" : "border-border text-muted-foreground"}`}
        >
          {tx.is_verified ? "Vérifiée" : "Non vérifiée"}
        </button>
      </td>
    </tr>
  );
}

function AddManualTransactionForm() {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit(formData: FormData) {
    startTransition(async () => {
      const result = await createManualTransaction(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Transaction ajoutée.");
        router.refresh();
      }
    });
  }

  return (
    <form action={submit} className="flex flex-wrap items-end gap-2 rounded-lg border border-border p-3">
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Libellé</label>
        <Input name="label" placeholder="Ex. Remboursement client" className="w-48" required />
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Sens</label>
        <select name="direction" className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm" required>
          <option value="credit">Encaissement</option>
          <option value="debit">Décaissement</option>
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Montant</label>
        <Input name="amount" type="number" step="0.01" min="0" className="w-28" required />
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Date</label>
        <Input name="occurredAt" type="date" required />
      </div>
      <Button type="submit" disabled={isPending}>
        Ajouter
      </Button>
    </form>
  );
}

export function TransactionsView({ transactions, categories }: { transactions: FinanceTransaction[]; categories: FinanceCategory[] }) {
  const [showAdd, setShowAdd] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => setShowAdd((v) => !v)}>
          {showAdd ? "Fermer" : "Ajouter une transaction manuelle"}
        </Button>
      </div>
      {showAdd && <AddManualTransactionForm />}

      {transactions.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Aucune transaction. Connecte Qonto depuis Paramètres financiers ou ajoute une transaction manuelle.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Contrepartie</th>
                <th className="px-3 py-2 font-medium text-right">Montant</th>
                <th className="px-3 py-2 font-medium">Source</th>
                <th className="px-3 py-2 font-medium">Catégorie</th>
                <th className="px-3 py-2 font-medium">Justificatif</th>
                <th className="px-3 py-2 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <TransactionRow key={tx.id} tx={tx} categories={categories} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
