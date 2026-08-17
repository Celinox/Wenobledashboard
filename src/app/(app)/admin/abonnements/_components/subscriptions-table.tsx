"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { MoreHorizontal, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { ProfileRow } from "@/lib/crm/queries";
import type { PaymentInstallment, PaymentPlan, Subscription, SubscriptionStatus } from "@/lib/admin/types";
import { SUBSCRIPTION_STATUS_LABELS, FREQUENCY_LABELS } from "@/lib/admin/types";
import { monthlyEquivalentAmount, computeArr } from "@/lib/admin/mrr";
import { computeSubscriptionDisplayStatus, subscriptionHasLateInstallment } from "@/lib/admin/status";
import { todayIso } from "@/lib/admin/dates";
import {
  setSubscriptionStatus,
  duplicateSubscription,
  archiveSubscription,
} from "@/lib/admin/subscriptions-actions";
import { useRouter } from "next/navigation";
import { SubscriptionDetailSheet } from "./subscription-detail-sheet";

type ProspectOption = { id: string; first_name: string; last_name: string; company: string | null };

const STATUS_BADGE: Record<SubscriptionStatus, "secondary" | "default" | "destructive" | "outline"> = {
  draft: "outline",
  upcoming: "secondary",
  active: "default",
  paused: "outline",
  late: "destructive",
  notice: "outline",
  completed: "secondary",
  terminated: "outline",
  cancelled: "outline",
};

function formatAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount);
}

export function SubscriptionsTable({
  subscriptions,
  plans,
  profiles,
  prospects,
  currentProfileId,
}: {
  subscriptions: Subscription[];
  plans: { plan: PaymentPlan; installments: PaymentInstallment[] }[];
  profiles: ProfileRow[];
  prospects: ProspectOption[];
  currentProfileId: string | null;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");
  const [sortKey, setSortKey] = useState<"mrr" | "start_date" | "next_due_date">("mrr");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<Subscription | null>(null);

  const today = todayIso();

  const rows = useMemo(() => {
    return subscriptions.map((sub) => {
      const mrr = monthlyEquivalentAmount(sub.amount, sub.frequency, sub.custom_interval_months);
      const displayStatus = computeSubscriptionDisplayStatus(
        sub,
        subscriptionHasLateInstallment(plans, sub.id),
        today
      );
      return { sub, mrr, arr: computeArr(mrr), displayStatus };
    });
  }, [subscriptions, plans, today]);

  const filtered = useMemo(
    () =>
      rows
        .filter((r) => {
          if (statusFilter !== "all" && r.displayStatus !== statusFilter) return false;
          if (ownerFilter !== "all" && r.sub.owner_id !== ownerFilter) return false;
          if (search.trim()) {
            const haystack = `${r.sub.name} ${r.sub.prospect?.first_name ?? ""} ${r.sub.prospect?.last_name ?? ""} ${r.sub.prospect?.company ?? ""}`.toLowerCase();
            if (!haystack.includes(search.trim().toLowerCase())) return false;
          }
          return true;
        })
        .sort((a, b) => {
          let av: string | number = a.mrr;
          let bv: string | number = b.mrr;
          if (sortKey === "start_date") {
            av = a.sub.start_date;
            bv = b.sub.start_date;
          } else if (sortKey === "next_due_date") {
            av = a.sub.next_due_date ?? "";
            bv = b.sub.next_due_date ?? "";
          }
          const cmp = av < bv ? -1 : av > bv ? 1 : 0;
          return sortDir === "asc" ? cmp : -cmp;
        }),
    [rows, statusFilter, ownerFilter, search, sortKey, sortDir]
  );

  function run(promise: Promise<{ error?: string; success?: boolean }>, message?: string) {
    promise.then((result) => {
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      if (message) toast.success(message);
      router.refresh();
    });
  }

  function sortHeader(key: typeof sortKey, label: string) {
    return (
      <button
        type="button"
        className="inline-flex items-center gap-0.5 hover:text-foreground"
        onClick={() => {
          if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
          else {
            setSortKey(key);
            setSortDir("desc");
          }
        }}
      >
        {label}
        {sortKey === key && <span className="text-[10px]">{sortDir === "asc" ? "▲" : "▼"}</span>}
      </button>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Rechercher..." className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Tous les statuts">
              {(v: string | null) => (!v || v === "all" ? "Tous les statuts" : SUBSCRIPTION_STATUS_LABELS[v as SubscriptionStatus])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            {Object.entries(SUBSCRIPTION_STATUS_LABELS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={ownerFilter} onValueChange={(v) => setOwnerFilter(v ?? "all")}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Tous les responsables">
              {(v: string | null) => {
                if (!v || v === "all") return "Tous les responsables";
                const p = profiles.find((pr) => pr.id === v);
                return p ? p.full_name || p.email : "Tous les responsables";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les responsables</SelectItem>
            {profiles.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.full_name || p.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-subtle text-xs text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Client</th>
              <th className="px-3 py-2 text-left font-medium">Abonnement</th>
              <th className="px-3 py-2 text-left font-medium">Statut</th>
              <th className="px-3 py-2 text-right font-medium">Montant</th>
              <th className="px-3 py-2 text-left font-medium">Fréquence</th>
              <th className="px-3 py-2 text-right font-medium">{sortHeader("mrr", "MRR")}</th>
              <th className="px-3 py-2 text-right font-medium">ARR</th>
              <th className="px-3 py-2 text-left font-medium">{sortHeader("start_date", "Début")}</th>
              <th className="px-3 py-2 text-left font-medium">{sortHeader("next_due_date", "Prochaine échéance")}</th>
              <th className="px-3 py-2 text-left font-medium">Responsable</th>
              <th className="w-10 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {filtered.map(({ sub, mrr, arr, displayStatus }) => {
              const owner = profiles.find((p) => p.id === sub.owner_id);
              return (
                <tr
                  key={sub.id}
                  className="cursor-pointer border-b border-border last:border-0 hover:bg-surface-subtle"
                  onClick={() => setSelected(sub)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelected(sub);
                    }
                  }}
                >
                  <td className="px-3 py-2">
                    {sub.prospect ? `${sub.prospect.first_name} ${sub.prospect.last_name}` : "—"}
                    {sub.prospect?.company && (
                      <p className="text-xs text-muted-foreground">{sub.prospect.company}</p>
                    )}
                  </td>
                  <td className="px-3 py-2 font-medium">{sub.name}</td>
                  <td className="px-3 py-2">
                    <Badge variant={STATUS_BADGE[displayStatus]} className="text-[10px]">
                      {SUBSCRIPTION_STATUS_LABELS[displayStatus]}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">{formatAmount(sub.amount, sub.currency)}</td>
                  <td className="px-3 py-2">{FREQUENCY_LABELS[sub.frequency]}</td>
                  <td className="px-3 py-2 text-right font-medium">{formatAmount(mrr, sub.currency)}</td>
                  <td className="px-3 py-2 text-right text-muted-foreground">{formatAmount(arr, sub.currency)}</td>
                  <td className="px-3 py-2 text-muted-foreground">{sub.start_date}</td>
                  <td className="px-3 py-2 text-muted-foreground">{sub.next_due_date ?? "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{owner?.full_name || owner?.email || "—"}</td>
                  <td className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="size-4" />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onClick={() => setSelected(sub)}>Ouvrir</DropdownMenuItem>
                        {sub.status === "active" && (
                          <DropdownMenuItem
                            onClick={() => {
                              const fd = new FormData();
                              fd.set("id", sub.id);
                              fd.set("status", "paused");
                              run(setSubscriptionStatus(fd), "Abonnement suspendu");
                            }}
                          >
                            Suspendre
                          </DropdownMenuItem>
                        )}
                        {sub.status === "paused" && (
                          <DropdownMenuItem
                            onClick={() => {
                              const fd = new FormData();
                              fd.set("id", sub.id);
                              fd.set("status", "active");
                              run(setSubscriptionStatus(fd), "Abonnement repris");
                            }}
                          >
                            Reprendre
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => {
                            run(
                              duplicateSubscription((() => {
                                const fd = new FormData();
                                fd.set("id", sub.id);
                                return fd;
                              })()),
                              "Abonnement dupliqué"
                            );
                          }}
                        >
                          Dupliquer
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {sub.status !== "terminated" && sub.status !== "cancelled" && sub.status !== "completed" && (
                          <DropdownMenuItem
                            variant="destructive"
                            onClick={() => {
                              const fd = new FormData();
                              fd.set("id", sub.id);
                              fd.set("status", "terminated");
                              run(setSubscriptionStatus(fd), "Abonnement résilié");
                            }}
                          >
                            Résilier
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => {
                            const fd = new FormData();
                            fd.set("id", sub.id);
                            fd.set("archived", "true");
                            run(archiveSubscription(fd), "Abonnement archivé");
                          }}
                        >
                          Archiver
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <SubscriptionDetailSheet
        subscription={selected}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        profiles={profiles}
      />
    </div>
  );
}
