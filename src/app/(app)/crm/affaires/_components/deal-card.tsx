"use client";

import { Clock } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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

function formatAmount(amount: number | null) {
  if (amount == null) return null;
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function DealCard({
  deal,
  onClick,
  nextTask,
}: {
  deal: DealWithRelations;
  onClick: () => void;
  nextTask?: NextTaskInfo | null;
}) {
  const ownerName = deal.owner?.full_name || deal.owner?.email || "?";
  const amount = formatAmount(deal.amount);
  const overdue = isOverdue(nextTask);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full space-y-2 rounded-md border border-border bg-background p-3 text-left shadow-sm transition-shadow hover:shadow-md ${
        deal.is_archived ? "opacity-60" : ""
      }`}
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
    </button>
  );
}
