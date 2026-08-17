"use client";

import { memo } from "react";
import { Clock, Phone } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import type { DealWithRelations } from "@/lib/crm/queries";

export type NextTaskInfo = { title: string; due_date: string | null };

function isOverdue(task?: NextTaskInfo | null) {
  if (!task?.due_date) return false;
  return task.due_date < new Date().toISOString().slice(0, 10);
}

function formatDueDate(date: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(date));
}

const statusLabel: Record<string, string> = {
  open: "En cours",
  won: "Gagnée",
  lost: "Perdue",
};

const statusVariant: Record<string, "secondary" | "default" | "destructive"> = {
  open: "secondary",
  won: "default",
  lost: "destructive",
};

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function formatAmount(amount: number | null, currency: string | null | undefined) {
  if (amount == null) return null;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: currency ?? "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export const DealCard = memo(function DealCard({
  deal,
  onClick,
  nextTask,
  selectionMode,
  selected,
  onToggleSelect,
}: {
  deal: DealWithRelations;
  onClick: () => void;
  nextTask?: NextTaskInfo | null;
  // Sélection multiple (§29) : affiche une case à cocher au lieu de
  // l'avatar responsable quand au moins une carte du board est sélectionnée.
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}) {
  const ownerName = deal.owner?.full_name || deal.owner?.email || "?";
  const amount = formatAmount(deal.amount, deal.currency);
  const overdue = isOverdue(nextTask);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={`w-full cursor-pointer space-y-2 rounded-md border bg-background p-3 text-left shadow-sm transition-shadow hover:shadow-md ${
        selected ? "border-accent-orange ring-1 ring-accent-orange" : "border-border"
      } ${deal.is_archived ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{deal.name}</p>
        {selectionMode ? (
          <span
            className="mt-0.5 shrink-0"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Checkbox
              checked={selected}
              onCheckedChange={() => onToggleSelect?.()}
              aria-label={`Sélectionner ${deal.name}`}
            />
          </span>
        ) : (
          <Avatar className="size-6 shrink-0">
            <AvatarFallback className="bg-accent-orange text-[10px] text-white">
              {initials(ownerName)}
            </AvatarFallback>
          </Avatar>
        )}
      </div>

      {deal.prospect && (
        <p className="text-xs text-muted-foreground">
          {deal.prospect.first_name} {deal.prospect.last_name}
          {deal.prospect.company ? ` · ${deal.prospect.company}` : ""}
        </p>
      )}

      {deal.prospect?.phone && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <Phone className="size-3" />
          {deal.prospect.phone}
        </p>
      )}

      {nextTask && (
        <p className={`flex items-center gap-1 text-xs ${overdue ? "text-destructive" : "text-muted-foreground"}`}>
          <Clock className="size-3" />
          {nextTask.title}
          {nextTask.due_date && ` · ${formatDueDate(nextTask.due_date)}`}
          {overdue && " (en retard)"}
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        {amount && <span className="text-xs font-semibold">{amount}</span>}
        <div className="flex items-center gap-1">
          {deal.is_archived && (
            <Badge variant="outline" className="text-[10px]">
              Archivée
            </Badge>
          )}
          <Badge variant={statusVariant[deal.status]} className="text-[10px]">
            {statusLabel[deal.status]}
          </Badge>
        </div>
      </div>
    </div>
  );
});
