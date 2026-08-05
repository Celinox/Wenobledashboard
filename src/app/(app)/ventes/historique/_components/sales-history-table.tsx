"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SalesOwnerFilter } from "@/components/crm/sales-owner-filter";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { LOSS_REASON_LABELS } from "@/lib/crm/types";
import type { ProfileRow } from "@/lib/crm/queries";
import type { SalesHistoryDeal } from "@/lib/sales/queries";
import { ReopenSalesDealDialog } from "@/components/crm/reopen-sales-deal-dialog";

type Filter = "all" | "won" | "lost" | "reopened";

function dealCategory(deal: SalesHistoryDeal): Exclude<Filter, "all"> {
  if (deal.sales_status === "open" && deal.sales_closed_at) return "reopened";
  if (deal.sales_status === "won") return "won";
  return "lost";
}

function formatDate(date: string | null) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" }).format(
    new Date(date)
  );
}

function formatDuration(from: string, to: string | null) {
  if (!to) return "—";
  const days = Math.max(
    0,
    Math.round((new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60 * 24))
  );
  if (days === 0) return "< 1 jour";
  if (days < 30) return `${days} j`;
  return `${Math.round(days / 30)} mois`;
}

const FILTER_LABELS: Record<Filter, string> = {
  all: "Toutes",
  won: "Gagnées",
  lost: "Perdues",
  reopened: "Rouvertes",
};

export function SalesHistoryTable({
  deals,
  profiles,
}: {
  deals: SalesHistoryDeal[];
  profiles: ProfileRow[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const ownerId = searchParams.get("owner");
  const [filter, setFilter] = useState<Filter>("all");
  const [reopenDealId, setReopenDealId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return deals.filter((d) => {
      if (filter !== "all" && dealCategory(d) !== filter) return false;
      if (ownerId && d.owner?.id !== ownerId) return false;
      return true;
    });
  }, [deals, filter, ownerId]);

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-hidden">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5">
          {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
            <Button
              key={key}
              size="sm"
              variant={filter === key ? "default" : "outline"}
              onClick={() => setFilter(key)}
            >
              {FILTER_LABELS[key]}
            </Button>
          ))}
        </div>
        <SalesOwnerFilter profiles={profiles} />
      </div>

      <div className="flex-1 overflow-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Affaire</TableHead>
              <TableHead>Entreprise</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Responsable Vente</TableHead>
              <TableHead>Résultat</TableHead>
              <TableHead>Montant final</TableHead>
              <TableHead>Ancienne étape</TableHead>
              <TableHead>Raison</TableHead>
              <TableHead>Clôturée le</TableHead>
              <TableHead>Durée du cycle Vente</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((deal) => {
              const category = dealCategory(deal);
              return (
                <TableRow key={deal.id}>
                  <TableCell className="font-medium">{deal.name}</TableCell>
                  <TableCell>{deal.prospect?.company ?? "—"}</TableCell>
                  <TableCell>
                    {deal.prospect ? `${deal.prospect.first_name} ${deal.prospect.last_name}` : "—"}
                  </TableCell>
                  <TableCell>{deal.owner?.full_name || deal.owner?.email || "—"}</TableCell>
                  <TableCell>
                    {category === "won" && <Badge>Gagnée</Badge>}
                    {category === "lost" && <Badge variant="destructive">Perdue</Badge>}
                    {category === "reopened" && <Badge variant="secondary">Rouverte</Badge>}
                  </TableCell>
                  <TableCell>
                    {deal.amount != null
                      ? new Intl.NumberFormat("fr-FR", {
                          style: "currency",
                          currency: deal.currency ?? "EUR",
                          maximumFractionDigits: 0,
                        }).format(deal.amount)
                      : "—"}
                  </TableCell>
                  <TableCell>{deal.sales_last_stage?.name ?? "—"}</TableCell>
                  <TableCell>
                    {deal.loss_reason ? LOSS_REASON_LABELS[deal.loss_reason] : "—"}
                    {deal.sales_closure_comment && (
                      <p className="text-xs text-muted-foreground">{deal.sales_closure_comment}</p>
                    )}
                  </TableCell>
                  <TableCell>{formatDate(deal.sales_closed_at)}</TableCell>
                  <TableCell>{formatDuration(deal.created_at, deal.sales_closed_at)}</TableCell>
                  <TableCell>
                    {(category === "won" || category === "lost") && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setReopenDealId(deal.id)}
                        title="Rouvrir dans Vente"
                      >
                        <RotateCcw className="size-3.5" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {reopenDealId && (
        <ReopenSalesDealDialog
          dealId={reopenDealId}
          open={Boolean(reopenDealId)}
          onOpenChange={(open) => !open && setReopenDealId(null)}
          onDone={() => {
            setReopenDealId(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
