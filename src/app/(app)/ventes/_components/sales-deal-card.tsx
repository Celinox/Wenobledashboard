"use client";

import { useDraggable } from "@dnd-kit/core";
import { Clock, Phone } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import type { SalesDeal } from "@/lib/sales/queries";
import type { NextTaskInfo } from "@/app/(app)/crm/affaires/_components/deal-card";

function isOverdue(task?: NextTaskInfo | null) {
  if (!task?.due_date) return false;
  return task.due_date < new Date().toISOString().slice(0, 10);
}

function formatDueDate(date: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(date));
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function formatAmount(amount: number | null, currency: string) {
  if (amount == null) return null;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function SalesDealCard({
  deal,
  onClick,
  nextTask,
}: {
  deal: SalesDeal;
  onClick: () => void;
  nextTask?: NextTaskInfo | null;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: deal.id,
  });
  const ownerName = deal.owner?.full_name || deal.owner?.email || "?";
  const amount = formatAmount(deal.amount, deal.currency);
  const overdue = isOverdue(nextTask);

  return (
    <button
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      type="button"
      onClick={onClick}
      style={
        transform
          ? { transform: `translate(${transform.x}px, ${transform.y}px)`, zIndex: 10 }
          : undefined
      }
      className={`w-full space-y-2 rounded-md border border-border bg-background p-3 text-left shadow-sm transition-shadow hover:shadow-md ${
        isDragging ? "opacity-50" : ""
      } ${deal.is_archived ? "opacity-60" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{deal.name}</p>
        <Avatar className="size-6 shrink-0">
          <AvatarFallback className="bg-accent-orange text-[10px] text-white">
            {initials(ownerName)}
          </AvatarFallback>
        </Avatar>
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

      {deal.source && <p className="text-[10px] text-muted-foreground">Source : {deal.source}</p>}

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
          {deal.probability != null && (
            <span className="text-[10px] text-muted-foreground">
              {deal.probability}% de probabilité
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
