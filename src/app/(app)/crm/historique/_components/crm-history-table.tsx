"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { LOSS_REASON_LABELS } from "@/lib/crm/types";
import type { CrmHistoryDeal } from "@/lib/crm/deal-lifecycle";
import { ReopenCrmDealDialog } from "@/components/crm/reopen-crm-deal-dialog";

type Filter = "all" | "lost" | "won" | "reopened";

function dealCategory(deal: CrmHistoryDeal): Exclude<Filter, "all"> {
  if (deal.crm_status === "open" && deal.crm_loss_reason) return "reopened";
  if (deal.crm_status === "lost") return "lost";
  return "won";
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
  const months = Math.round(days / 30);
  return `${months} mois`;
}

const FILTER_LABELS: Record<Filter, string> = {
  all: "Toutes",
  lost: "Perdues",
  won: "Gagnées",
  reopened: "Rouvertes",
};

export function CrmHistoryTable({ deals }: { deals: CrmHistoryDeal[] }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [reopenDealId, setReopenDealId] = useState<string | null>(null);

  const filtered = useMemo(
    () => (filter === "all" ? deals : deals.filter((d) => dealCategory(d) === filter)),
    [deals, filter]
  );

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-hidden">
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

      <div className="flex-1 overflow-auto rounded-md border border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Affaire</TableHead>
              <TableHead>Entreprise</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Responsable</TableHead>
              <TableHead>Montant</TableHead>
              <TableHead>Résultat</TableHead>
              <TableHead>Raison</TableHead>
              <TableHead>Ancienne étape</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Clôturée le</TableHead>
              <TableHead>Durée dans le CRM</TableHead>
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
                    {deal.amount != null
                      ? new Intl.NumberFormat("fr-FR", {
                          style: "currency",
                          currency: deal.currency ?? "EUR",
                          maximumFractionDigits: 0,
                        }).format(deal.amount)
                      : "—"}
                  </TableCell>
                  <TableCell>
                    {category === "lost" && <Badge variant="destructive">Perdue</Badge>}
                    {category === "won" && <Badge>Transférée vers Vente</Badge>}
                    {category === "reopened" && <Badge variant="secondary">Rouverte</Badge>}
                  </TableCell>
                  <TableCell>
                    {deal.crm_loss_reason ? LOSS_REASON_LABELS[deal.crm_loss_reason] : "—"}
                    {deal.crm_loss_comment && (
                      <p className="text-xs text-muted-foreground">{deal.crm_loss_comment}</p>
                    )}
                  </TableCell>
                  <TableCell>{deal.crm_last_stage?.name ?? "—"}</TableCell>
                  <TableCell>{deal.source ?? "—"}</TableCell>
                  <TableCell>{formatDate(deal.crm_closed_at)}</TableCell>
                  <TableCell>{formatDuration(deal.created_at, deal.crm_closed_at)}</TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {category === "won" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => router.push("/ventes")}
                          title="Ouvrir dans Vente"
                        >
                          <ExternalLink className="size-3.5" />
                        </Button>
                      )}
                      {category === "lost" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setReopenDealId(deal.id)}
                          title="Rouvrir dans le CRM"
                        >
                          <RotateCcw className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {reopenDealId && (
        <ReopenCrmDealDialog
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
