"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CHARGE_TYPE_LABELS, type ChargeType, type FinanceCategory, type FinanceTransaction } from "@/lib/finance/types";
import { bulkValidateTransactions, ignoreTransactionSuggestion, validateTransactionClassification } from "@/lib/finance/classification-actions";

function formatAmount(amount: number, currency = "EUR") {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency }).format(amount);
}

const CHARGE_TYPES: ChargeType[] = ["fixed", "variable", "exceptional", "investment", "to_determine"];

function ToValidateRow({
  tx,
  categories,
  onDone,
  selectable,
  selected,
  onToggleSelect,
}: {
  tx: FinanceTransaction;
  categories: FinanceCategory[];
  onDone: () => void;
  selectable: boolean;
  selected: boolean;
  onToggleSelect: () => void;
}) {
  const [categoryId, setCategoryId] = useState(tx.suggested_category_id ?? tx.category_id ?? "none");
  const [chargeType, setChargeType] = useState<ChargeType>(tx.suggested_charge_type ?? "to_determine");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function validate() {
    const fd = new FormData();
    fd.set("id", tx.id);
    fd.set("categoryId", categoryId === "none" ? "" : categoryId);
    fd.set("chargeType", chargeType);
    startTransition(async () => {
      const result = await validateTransactionClassification(fd);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      router.refresh();
      onDone();
    });
  }

  function ignore() {
    const fd = new FormData();
    fd.set("id", tx.id);
    startTransition(async () => {
      const result = await ignoreTransactionSuggestion(fd);
      if (result?.error) toast.error(result.error);
      else {
        router.refresh();
        onDone();
      }
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2">
          {selectable && <Checkbox checked={selected} onCheckedChange={() => onToggleSelect()} aria-label={`Sélectionner ${tx.counterparty_name || tx.label || "transaction"}`} className="mt-0.5" />}
          <div>
            <p className="text-sm font-medium text-foreground">{tx.counterparty_name || tx.label || "Transaction sans contrepartie"}</p>
            <p className="text-xs text-muted-foreground">{new Date(tx.occurred_at).toLocaleDateString("fr-FR")}</p>
          </div>
        </div>
        <span className={`shrink-0 font-medium ${tx.direction === "credit" ? "text-success" : "text-destructive"}`}>
          {tx.direction === "credit" ? "+" : "-"}
          {formatAmount(tx.amount, tx.currency)}
        </span>
      </div>

      {tx.suggested_category && (
        <p className="text-xs text-accent-orange">
          Suggestion : {tx.suggested_category.name} · {CHARGE_TYPE_LABELS[tx.suggested_charge_type ?? "to_determine"]}
          {tx.suggested_confidence != null && ` · confiance ${Math.round(tx.suggested_confidence)} %`}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Select value={categoryId} onValueChange={(v) => setCategoryId(v ?? "none")} disabled={isPending}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Catégorie">{() => categories.find((c) => c.id === categoryId)?.name ?? "Sans catégorie"}</SelectValue>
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

        <Select value={chargeType} onValueChange={(v) => setChargeType((v as ChargeType) ?? "to_determine")} disabled={isPending}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Type de charge">{(v: string | null) => CHARGE_TYPE_LABELS[(v as ChargeType) ?? "to_determine"]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {CHARGE_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {CHARGE_TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button size="sm" onClick={validate} disabled={isPending}>
          Valider
        </Button>
        {tx.suggested_category_id && (
          <Button size="sm" variant="ghost" onClick={ignore} disabled={isPending}>
            Ignorer
          </Button>
        )}
      </div>
    </div>
  );
}

function BulkActionsBar({ selectedIds, categories, onDone }: { selectedIds: string[]; categories: FinanceCategory[]; onDone: () => void }) {
  const [categoryId, setCategoryId] = useState("none");
  const [chargeType, setChargeType] = useState<ChargeType>("to_determine");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function apply() {
    const fd = new FormData();
    selectedIds.forEach((id) => fd.append("ids", id));
    fd.set("categoryId", categoryId === "none" ? "" : categoryId);
    fd.set("chargeType", chargeType);
    startTransition(async () => {
      const result = await bulkValidateTransactions(fd);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      if ("partial" in result) toast.warning(`${result.successCount} validée(s), ${result.errors.length} erreur(s).`);
      else toast.success(`${result.successCount} transaction(s) validée(s).`);
      router.refresh();
      onDone();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-accent-orange/40 bg-accent-orange/5 p-3">
      <span className="text-sm font-medium text-foreground">{selectedIds.length} sélectionnée(s)</span>
      <Select value={categoryId} onValueChange={(v) => setCategoryId(v ?? "none")} disabled={isPending}>
        <SelectTrigger className="w-44">
          <SelectValue placeholder="Catégorie">{() => categories.find((c) => c.id === categoryId)?.name ?? "Sans catégorie"}</SelectValue>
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
      <Select value={chargeType} onValueChange={(v) => setChargeType((v as ChargeType) ?? "to_determine")} disabled={isPending}>
        <SelectTrigger className="w-40">
          <SelectValue placeholder="Type de charge">{(v: string | null) => CHARGE_TYPE_LABELS[(v as ChargeType) ?? "to_determine"]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {CHARGE_TYPES.map((t) => (
            <SelectItem key={t} value={t}>
              {CHARGE_TYPE_LABELS[t]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button size="sm" onClick={apply} disabled={isPending}>
        {isPending ? "Validation…" : `Valider les ${selectedIds.length}`}
      </Button>
    </div>
  );
}

// Traite la liste rapidement : après validation/ignore d'un élément, il
// disparaît immédiatement de la liste locale sans attendre le
// router.refresh() (§11 : "passer immédiatement à la transaction suivante").
// Sélection multiple + validation groupée quand plusieurs transactions
// partagent la même catégorie/type de charge (§ B4).
export function ToValidateList({ transactions, categories }: { transactions: FinanceTransaction[]; categories: FinanceCategory[] }) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const visible = transactions.filter((t) => !dismissedIds.has(t.id));

  if (visible.length === 0) return null;

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const selectedArray = Array.from(selectedIds).filter((id) => visible.some((t) => t.id === id));

  return (
    <div>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">À valider · {visible.length}</h2>
      {selectedArray.length > 0 && (
        <div className="mb-2">
          <BulkActionsBar
            selectedIds={selectedArray}
            categories={categories}
            onDone={() => {
              setDismissedIds((prev) => {
                const next = new Set(prev);
                selectedArray.forEach((id) => next.add(id));
                return next;
              });
              setSelectedIds(new Set());
            }}
          />
        </div>
      )}
      <div className="space-y-2">
        {visible.map((tx) => (
          <ToValidateRow
            key={tx.id}
            tx={tx}
            categories={categories}
            selectable
            selected={selectedIds.has(tx.id)}
            onToggleSelect={() => toggleSelect(tx.id)}
            onDone={() => setDismissedIds((prev) => new Set(prev).add(tx.id))}
          />
        ))}
      </div>
    </div>
  );
}
