"use client";

import { useDroppable } from "@dnd-kit/core";
import type { SalesDeal, SalesStage } from "@/lib/sales/queries";
import { SalesDealCard } from "./sales-deal-card";
import type { NextTaskInfo } from "@/app/(app)/crm/affaires/_components/deal-card";

const STAGE_ACCENT: Record<string, string> = {
  Gagné: "text-emerald-700",
  Perdu: "text-accent-orange",
};

function formatAmount(amount: number) {
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function SalesStageColumn({
  stage,
  deals,
  onDealClick,
  nextTaskByDeal,
}: {
  stage: SalesStage;
  deals: SalesDeal[];
  onDealClick: (deal: SalesDeal) => void;
  nextTaskByDeal?: Record<string, NextTaskInfo>;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const total = deals.reduce((sum, d) => sum + (d.amount ?? 0), 0);

  return (
    <div
      className={`flex w-72 shrink-0 flex-col rounded-lg bg-surface-subtle transition-colors ${
        isOver ? "ring-2 ring-accent-purple" : ""
      }`}
    >
      <div className="space-y-0.5 px-3 py-2.5">
        <div className="flex items-center justify-between">
          <span className={`text-sm font-semibold ${STAGE_ACCENT[stage.name] ?? ""}`}>
            {stage.name}
          </span>
          <span className="text-xs text-muted-foreground">{deals.length}</span>
        </div>
        {stage.default_probability != null && (
          <p className="text-[11px] text-muted-foreground">
            Probabilité par défaut : {stage.default_probability}%
          </p>
        )}
        {total > 0 && (
          <p className="text-[11px] font-medium text-muted-foreground">{formatAmount(total)}</p>
        )}
      </div>

      <div ref={setNodeRef} className="flex-1 space-y-2 overflow-y-auto px-2 pb-3">
        {deals.length === 0 ? (
          <p className="px-1 py-4 text-center text-xs text-muted-foreground">Aucune affaire</p>
        ) : (
          deals.map((deal) => (
            <SalesDealCard
              key={deal.id}
              deal={deal}
              onClick={() => onDealClick(deal)}
              nextTask={nextTaskByDeal?.[deal.id]}
            />
          ))
        )}
      </div>
    </div>
  );
}
