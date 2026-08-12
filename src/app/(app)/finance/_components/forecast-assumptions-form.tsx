"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { updateForecastAssumptions } from "@/lib/finance/forecast-actions";
import type { ForecastAssumptions } from "@/lib/finance/forecast";

// Hypothèses toujours visibles et éditables — jamais cachées derrière un
// réglage avancé, puisque tout le prévisionnel en dépend directement.
export function ForecastAssumptionsForm({ assumptions, canManage }: { assumptions: ForecastAssumptions; canManage: boolean }) {
  const [recurring, setRecurring] = useState(String(assumptions.expectedMonthlyRecurringRevenue));
  const [oneShot, setOneShot] = useState(String(assumptions.expectedOneShotRevenueNextMonth));
  const [growth, setGrowth] = useState(String(assumptions.growthRatePct));
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function save() {
    const fd = new FormData();
    fd.set("expectedMonthlyRecurringRevenue", recurring);
    fd.set("expectedOneShotRevenueNextMonth", oneShot);
    fd.set("growthRatePct", growth);
    startTransition(async () => {
      const result = await updateForecastAssumptions(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Hypothèses mises à jour.");
      router.refresh();
    });
  }

  return (
    <div className="rounded-lg border border-border p-4">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Hypothèses (saisies, jamais inventées)</h2>
      <p className="mb-3 text-xs text-muted-foreground">Les charges fixes/variables prévues viennent des charges récurrentes détectées et de la moyenne réelle récente — non saisies ici.</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">CA récurrent mensuel attendu</label>
          <Input type="number" step="0.01" value={recurring} onChange={(e) => setRecurring(e.target.value)} disabled={!canManage || isPending} className="w-40" />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">CA ponctuel attendu (mois prochain)</label>
          <Input type="number" step="0.01" value={oneShot} onChange={(e) => setOneShot(e.target.value)} disabled={!canManage || isPending} className="w-40" />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Taux de croissance annuel (%)</label>
          <Input type="number" step="0.1" value={growth} onChange={(e) => setGrowth(e.target.value)} disabled={!canManage || isPending} className="w-32" />
        </div>
        {canManage && (
          <Button size="sm" onClick={save} disabled={isPending}>
            {isPending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        )}
      </div>
    </div>
  );
}
