"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EBITDA_TREATMENT_LABELS, type EbitdaTreatment, type FinanceCategory } from "@/lib/finance/types";
import { createFinanceCategory, setCategoryEbitdaTreatment } from "@/lib/finance/actions";

function CategoryRow({ category }: { category: FinanceCategory }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleTreatmentChange(treatment: EbitdaTreatment) {
    const fd = new FormData();
    fd.set("id", category.id);
    fd.set("treatment", treatment);
    startTransition(async () => {
      const result = await setCategoryEbitdaTreatment(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
      <div>
        <p className="text-foreground">{category.name}</p>
        <p className="text-xs text-muted-foreground">{category.category_type === "revenue" ? "Revenu" : "Charge"}</p>
      </div>
      <Select value={category.ebitda_treatment} onValueChange={(v) => v && handleTreatmentChange(v as EbitdaTreatment)} disabled={isPending}>
        <SelectTrigger className="w-56">
          <SelectValue placeholder="Traitement EBITDA">
            {(value: string | null) => EBITDA_TREATMENT_LABELS[(value as EbitdaTreatment) ?? "to_review"]}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {Object.entries(EBITDA_TREATMENT_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function CategoriesPanel({ categories }: { categories: FinanceCategory[] }) {
  const [name, setName] = useState("");
  const [categoryType, setCategoryType] = useState<"revenue" | "expense">("expense");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const fd = new FormData();
    fd.set("name", trimmed);
    fd.set("categoryType", categoryType);
    setName("");
    startTransition(async () => {
      const result = await createFinanceCategory(fd);
      if (result?.error) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border p-4">
      <h2 className="font-medium text-foreground">Catégories financières</h2>
      <p className="text-xs text-muted-foreground">Le traitement EBITDA n&apos;est jamais décidé automatiquement — chaque catégorie démarre &quot;à vérifier&quot;.</p>

      <div className="mt-3 flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de la catégorie" onKeyDown={(e) => e.key === "Enter" && handleCreate()} />
        <select value={categoryType} onChange={(e) => setCategoryType(e.target.value as "revenue" | "expense")} className="h-9 rounded-lg border border-input bg-transparent px-2 text-sm">
          <option value="expense">Charge</option>
          <option value="revenue">Revenu</option>
        </select>
        <Button onClick={handleCreate} disabled={isPending || !name.trim()}>
          Ajouter
        </Button>
      </div>

      <div className="mt-3 space-y-1.5">
        {categories.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune catégorie — ajoute la première ci-dessus.</p>
        ) : (
          categories.map((c) => <CategoryRow key={c.id} category={c} />)
        )}
      </div>
    </div>
  );
}
