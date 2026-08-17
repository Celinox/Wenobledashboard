"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ATTACHMENT_STATUS_LABELS,
  CHARGE_TYPE_LABELS,
  type AttachmentStatus,
  type ChargeType,
  type FinanceCategory,
  type FinanceTransaction,
} from "@/lib/finance/types";
import { categorizeTransaction, createManualTransaction, setTransactionAttachmentStatus, toggleTransactionVerified } from "@/lib/finance/actions";
import { validateTransactionClassification } from "@/lib/finance/classification-actions";

const CHARGE_TYPES: ChargeType[] = ["fixed", "variable", "exceptional", "investment", "to_determine"];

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

  function handleChargeTypeChange(chargeType: ChargeType) {
    const fd = new FormData();
    fd.set("id", tx.id);
    fd.set("categoryId", tx.category_id ?? "");
    fd.set("chargeType", chargeType);
    startTransition(async () => {
      const result = await validateTransactionClassification(fd);
      if ("error" in result) toast.error(result.error);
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
        <Select value={tx.charge_type} onValueChange={(v) => v && handleChargeTypeChange(v as ChargeType)} disabled={isPending}>
          <SelectTrigger className="w-36">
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
        {tx.needs_review && (
          <span className="ml-1.5 rounded-full border border-accent-orange/40 bg-accent-orange/10 px-2 py-0.5 text-xs text-accent-orange">À valider</span>
        )}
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

function buildPageHref(basePath: string, page: number, filter?: string, category?: string, direction?: string, chargeType?: string, extraParams?: Record<string, string>) {
  const params = new URLSearchParams(extraParams);
  if (filter) params.set("filter", filter);
  if (category) params.set("category", category);
  if (direction) params.set("direction", direction);
  if (chargeType) params.set("chargeType", chargeType);
  params.set("page", String(page));
  return `${basePath}?${params.toString()}`;
}

// Pagination serveur — jamais un simple découpage côté client d'une liste
// déjà entièrement chargée. Les filtres actifs sont toujours reportés dans
// le lien de page, jamais perdus en changeant de page. `basePath` permet de
// réutiliser ce composant depuis un autre chemin (ex. l'onglet Transactions
// de la page Charges) sans dupliquer la pagination.
function TransactionsPagination({
  basePath,
  page,
  pageSize,
  totalCount,
  filter,
  category,
  direction,
  chargeType,
  extraParams,
}: {
  basePath: string;
  page: number;
  pageSize: number;
  totalCount: number;
  filter?: string;
  category?: string;
  direction?: string;
  chargeType?: string;
  extraParams?: Record<string, string>;
}) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <p className="text-muted-foreground">
        {from}–{to} sur {totalCount} transaction{totalCount > 1 ? "s" : ""}
      </p>
      <div className="flex items-center gap-1">
        {page > 1 ? (
          <Link href={buildPageHref(basePath, page - 1, filter, category, direction, chargeType, extraParams)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 hover:bg-surface-subtle">
            <ChevronLeft className="size-3.5" /> Précédent
          </Link>
        ) : (
          <span className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-muted-foreground opacity-40">
            <ChevronLeft className="size-3.5" /> Précédent
          </span>
        )}
        <span className="px-2 text-xs text-muted-foreground">
          Page {page} / {totalPages}
        </span>
        {page < totalPages ? (
          <Link href={buildPageHref(basePath, page + 1, filter, category, direction, chargeType, extraParams)} className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 hover:bg-surface-subtle">
            Suivant <ChevronRight className="size-3.5" />
          </Link>
        ) : (
          <span className="flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-muted-foreground opacity-40">
            Suivant <ChevronRight className="size-3.5" />
          </span>
        )}
      </div>
    </div>
  );
}

export function TransactionsView({
  transactions,
  categories,
  totalCount,
  page,
  pageSize,
  filter,
  category,
  direction,
  chargeType,
  basePath = "/finance/transactions",
  showAddForm = true,
  extraParams,
}: {
  transactions: FinanceTransaction[];
  categories: FinanceCategory[];
  totalCount: number;
  page: number;
  pageSize: number;
  filter?: string;
  category?: string;
  direction?: string;
  chargeType?: string;
  basePath?: string;
  showAddForm?: boolean;
  extraParams?: Record<string, string>;
}) {
  const [showAdd, setShowAdd] = useState(false);

  return (
    <div className="space-y-3">
      {showAddForm && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? "Fermer" : "Ajouter une transaction manuelle"}
          </Button>
        </div>
      )}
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
                <th className="px-3 py-2 font-medium">Type de charge</th>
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

      {totalCount > 0 && (
        <TransactionsPagination
          basePath={basePath}
          page={page}
          pageSize={pageSize}
          totalCount={totalCount}
          filter={filter}
          category={category}
          direction={direction}
          chargeType={chargeType}
          extraParams={extraParams}
        />
      )}
    </div>
  );
}
