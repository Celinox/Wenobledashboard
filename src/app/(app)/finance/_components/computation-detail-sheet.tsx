"use client";

import { useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetTrigger } from "@/components/ui/sheet";

export type ComputationInput = { label: string; value: string };

// "Voir le calcul" générique — ne relance jamais de requête séparée : lit
// simplement la formule textuelle et les valeurs d'entrée déjà utilisées par
// la fonction serveur qui a produit le KPI affiché (passées en props par
// l'appelant), pour que le panneau ne puisse jamais diverger du chiffre
// réellement montré.
export function ComputationDetailSheet({ label, formula, inputs, children }: { label: string; formula: string; inputs: ComputationInput[]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-accent-orange hover:underline">{children}</SheetTrigger>
      <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-sm">
        <SheetHeader className="p-0">
          <SheetTitle>{label} — voir le calcul</SheetTitle>
          <SheetDescription>{formula}</SheetDescription>
        </SheetHeader>
        <ul className="mt-4 space-y-1.5 text-sm">
          {inputs.map((i) => (
            <li key={i.label} className="flex items-center justify-between gap-3 border-b border-border pb-1.5 last:border-0">
              <span className="text-muted-foreground">{i.label}</span>
              <span className="font-medium text-foreground">{i.value}</span>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
