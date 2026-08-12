"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CHARGE_TYPE_LABELS, type ChargeType, type FinanceCategory, type FinanceClassificationRule } from "@/lib/finance/types";
import { deleteClassificationRule, updateClassificationRule } from "@/lib/finance/classification-actions";

const CHARGE_TYPES: ChargeType[] = ["fixed", "variable", "exceptional", "investment"];

function RuleRow({ rule, categories }: { rule: FinanceClassificationRule; categories: FinanceCategory[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function update(categoryId: string | null, chargeType: ChargeType | null) {
    const fd = new FormData();
    fd.set("id", rule.id);
    fd.set("categoryId", categoryId ?? "");
    fd.set("chargeType", chargeType ?? "");
    startTransition(async () => {
      const result = await updateClassificationRule(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  function remove() {
    const fd = new FormData();
    fd.set("id", rule.id);
    startTransition(async () => {
      const result = await deleteClassificationRule(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
      <div className="min-w-0">
        <p className="truncate text-foreground">{rule.match_value}</p>
        <p className="text-xs text-muted-foreground">
          Appliquée {rule.times_applied} fois{rule.last_applied_at && ` · dernière fois le ${new Date(rule.last_applied_at).toLocaleDateString("fr-FR")}`}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Select value={rule.category_id ?? "none"} onValueChange={(v) => update(v === "none" ? null : (v ?? null), rule.charge_type)} disabled={isPending}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Catégorie">{() => rule.category?.name ?? "Sans catégorie"}</SelectValue>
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
        <Select value={rule.charge_type ?? "none"} onValueChange={(v) => update(rule.category_id, v === "none" ? null : ((v as ChargeType) ?? null))} disabled={isPending}>
          <SelectTrigger className="w-36">
            <SelectValue placeholder="Type">{() => (rule.charge_type ? CHARGE_TYPE_LABELS[rule.charge_type] : "Sans type")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Sans type</SelectItem>
            {CHARGE_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {CHARGE_TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <button type="button" onClick={remove} disabled={isPending} className="text-muted-foreground hover:text-destructive" aria-label="Supprimer la règle">
          <Trash2 className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

// Règles créées automatiquement à chaque validation manuelle dans
// Transactions/À valider (§12) — visibles et modifiables ici, jamais une
// boîte noire.
export function ClassificationRulesPanel({ rules, categories }: { rules: FinanceClassificationRule[]; categories: FinanceCategory[] }) {
  return (
    <div className="rounded-lg border border-border p-4">
      <h2 className="font-medium text-foreground">Règles de classification</h2>
      <p className="text-xs text-muted-foreground">
        Créées automatiquement à chaque validation manuelle d&apos;une transaction — la prochaine transaction du même fournisseur est classée automatiquement.
      </p>

      <div className="mt-3 space-y-1.5">
        {rules.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune règle pour l&apos;instant — valide une transaction pour en créer une.</p>
        ) : (
          rules.map((r) => <RuleRow key={r.id} rule={r} categories={categories} />)
        )}
      </div>
    </div>
  );
}
