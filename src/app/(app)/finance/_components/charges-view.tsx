"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EXPENSE_STATUS_LABELS, type FinanceCategory, type FinanceExpense } from "@/lib/finance/types";
import { createExpense } from "@/lib/finance/actions";

function formatAmount(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(amount);
}

function AddExpenseForm({ categories }: { categories: FinanceCategory[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function submit(formData: FormData) {
    startTransition(async () => {
      const result = await createExpense(formData);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Charge ajoutée.");
        router.refresh();
      }
    });
  }

  return (
    <form action={submit} className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Fournisseur</label>
        <Input name="supplierName" required />
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Catégorie</label>
        <select name="categoryId" className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
          <option value="">Sans catégorie</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Montant HT</label>
        <Input name="amountExcludingTax" type="number" step="0.01" min="0" required />
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">TVA</label>
        <Input name="vatAmount" type="number" step="0.01" min="0" defaultValue="0" />
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Date de facture</label>
        <Input name="invoiceDate" type="date" />
      </div>
      <div className="space-y-1">
        <label className="text-xs text-muted-foreground">Périodicité</label>
        <select name="recurrenceType" className="h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm">
          <option value="none">Ponctuelle</option>
          <option value="monthly">Mensuelle</option>
          <option value="quarterly">Trimestrielle</option>
          <option value="yearly">Annuelle</option>
        </select>
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={isPending}>
          Ajouter
        </Button>
      </div>
    </form>
  );
}

export function ChargesView({ expenses, categories }: { expenses: FinanceExpense[]; categories: FinanceCategory[] }) {
  const [showAdd, setShowAdd] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={() => setShowAdd((v) => !v)}>
          {showAdd ? "Fermer" : "Ajouter une charge"}
        </Button>
      </div>
      {showAdd && <AddExpenseForm categories={categories} />}

      {expenses.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aucune charge enregistrée.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Fournisseur</th>
                <th className="px-3 py-2 font-medium">Catégorie</th>
                <th className="px-3 py-2 font-medium text-right">Montant TTC</th>
                <th className="px-3 py-2 font-medium">Périodicité</th>
                <th className="px-3 py-2 font-medium">Date facture</th>
                <th className="px-3 py-2 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((e) => (
                <tr key={e.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 text-foreground">{e.supplier_name || "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{e.category?.name ?? "Sans catégorie"}</td>
                  <td className="px-3 py-2 text-right text-foreground">{formatAmount(e.amount_including_tax, e.currency)}</td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {e.recurrence_type === "none" ? "Ponctuelle" : e.recurrence_type === "monthly" ? "Mensuelle" : e.recurrence_type === "quarterly" ? "Trimestrielle" : "Annuelle"}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{e.invoice_date ? new Date(e.invoice_date).toLocaleDateString("fr-FR") : "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{EXPENSE_STATUS_LABELS[e.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
