"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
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
import { setRevenueObjective, type RevenueObjective } from "@/lib/sales/objectives";

const PERIOD_LABELS: Record<string, string> = {
  monthly: "Mensuelle",
  quarterly: "Trimestrielle",
  annual: "Annuelle",
  custom: "Personnalisée",
};

const REVENUE_TYPE_LABELS: Record<string, string> = {
  one_shot: "Chiffre d'affaires ponctuel",
  recurring_annual: "Revenu récurrent annuel",
  recurring_monthly: "Revenu récurrent mensuel",
  total: "Chiffre d'affaires total",
};

export function ObjectiveConfigDialog({ objective }: { objective: RevenueObjective | null }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      const result = await setRevenueObjective(formData);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Objectif enregistré");
      router.refresh();
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Target className="size-4" />
            {objective ? "Modifier l'objectif" : "Définir un objectif"}
          </Button>
        }
      />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Objectif de chiffre d&apos;affaires</DialogTitle>
          <DialogDescription>
            Un objectif global pour Wenoble. Le définir remplace l&apos;objectif actif précédent.
          </DialogDescription>
        </DialogHeader>

        <form action={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="objective-label">Nom</Label>
            <Input
              id="objective-label"
              name="label"
              placeholder="Ex. Objectif annuel 2026"
              defaultValue={objective?.label}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="objective-amount">Montant (€)</Label>
              <Input
                id="objective-amount"
                name="amount"
                type="number"
                min={0}
                step="1"
                defaultValue={objective?.amount}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="objective-period-type">Période</Label>
              <Select name="periodType" defaultValue={objective?.period_type ?? "annual"}>
                <SelectTrigger id="objective-period-type" className="w-full">
                  <SelectValue>
                    {(value: string | null) => PERIOD_LABELS[value ?? "annual"]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(PERIOD_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="objective-period-start">Début</Label>
              <Input
                id="objective-period-start"
                name="periodStart"
                type="date"
                defaultValue={objective?.period_start}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="objective-period-end">Fin</Label>
              <Input
                id="objective-period-end"
                name="periodEnd"
                type="date"
                defaultValue={objective?.period_end}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="objective-revenue-type">Type de revenu suivi</Label>
            <Select name="revenueType" defaultValue={objective?.revenue_type ?? "total"}>
              <SelectTrigger id="objective-revenue-type" className="w-full">
                <SelectValue>
                  {(value: string | null) => REVENUE_TYPE_LABELS[value ?? "total"]}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(REVENUE_TYPE_LABELS).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isPending} className="w-full">
              Enregistrer l&apos;objectif
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
