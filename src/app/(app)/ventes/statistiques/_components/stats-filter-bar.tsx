"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProfileRow } from "@/lib/crm/queries";

const PERIOD_OPTIONS = [
  { value: "all", label: "Toute la période" },
  { value: "today", label: "Aujourd'hui" },
  { value: "week", label: "Cette semaine" },
  { value: "month", label: "Ce mois" },
  { value: "quarter", label: "Ce trimestre" },
  { value: "year", label: "Cette année" },
  { value: "custom", label: "Période personnalisée" },
];

const STATUS_OPTIONS = [
  { value: "all", label: "Tous les statuts" },
  { value: "open", label: "En cours" },
  { value: "won", label: "Gagnées" },
  { value: "lost", label: "Perdues" },
];

const REVENUE_TYPE_OPTIONS = [
  { value: "all", label: "Tous les revenus" },
  { value: "one_shot", label: "Ponctuel" },
  { value: "recurring", label: "Récurrent" },
];

const FILTER_KEYS = ["period", "from", "to", "owner", "source", "status", "revenue"];

export function StatsFilterBar({
  profiles,
  sources,
}: {
  profiles: ProfileRow[];
  sources: string[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  function setParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (value === "all") params.delete(key);
    else params.set(key, value);
    if (key === "period" && value !== "custom") {
      params.delete("from");
      params.delete("to");
    }
    router.push(`/ventes/statistiques?${params.toString()}`);
  }

  const period = searchParams.get("period") ?? "all";
  const owner = searchParams.get("owner") ?? "all";
  const source = searchParams.get("source") ?? "all";
  const status = searchParams.get("status") ?? "all";
  const revenue = searchParams.get("revenue") ?? "all";

  const activeCount = FILTER_KEYS.filter((k) => searchParams.get(k)).length;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="rounded-md border border-dashed border-border px-2 py-1 text-xs text-muted-foreground"
          title="Une seule pipeline verrouillée existe pour le moment"
        >
          Pipeline : Pipeline Vente
        </span>

        <Select value={period} onValueChange={(v) => setParam("period", v ?? "all")}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Toute la période">
              {(value: string | null) =>
                PERIOD_OPTIONS.find((o) => o.value === value)?.label ?? "Toute la période"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {PERIOD_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {period === "custom" && (
          <>
            <Input
              type="date"
              className="w-40"
              value={searchParams.get("from") ?? ""}
              onChange={(e) => setParam("from", e.target.value || "all")}
            />
            <Input
              type="date"
              className="w-40"
              value={searchParams.get("to") ?? ""}
              onChange={(e) => setParam("to", e.target.value || "all")}
            />
          </>
        )}

        <Select value={owner} onValueChange={(v) => setParam("owner", v ?? "all")}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Tous les commerciaux">
              {(value: string | null) => {
                if (!value || value === "all") return "Tous les commerciaux";
                const profile = profiles.find((p) => p.id === value);
                return profile ? profile.full_name || profile.email : "Tous les commerciaux";
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les commerciaux</SelectItem>
            {profiles.map((profile) => (
              <SelectItem key={profile.id} value={profile.id}>
                {profile.full_name || profile.email}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={source} onValueChange={(v) => setParam("source", v ?? "all")}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Toutes les sources">
              {(value: string | null) => (!value || value === "all" ? "Toutes les sources" : value)}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les sources</SelectItem>
            {sources.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={status} onValueChange={(v) => setParam("status", v ?? "all")}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Tous les statuts">
              {(value: string | null) =>
                STATUS_OPTIONS.find((o) => o.value === value)?.label ?? "Tous les statuts"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={revenue} onValueChange={(v) => setParam("revenue", v ?? "all")}>
          <SelectTrigger className="w-40">
            <SelectValue placeholder="Tous les revenus">
              {(value: string | null) =>
                REVENUE_TYPE_OPTIONS.find((o) => o.value === value)?.label ?? "Tous les revenus"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {REVENUE_TYPE_OPTIONS.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {activeCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => router.push("/ventes/statistiques")}>
            <X className="size-3.5" />
            Réinitialiser ({activeCount})
          </Button>
        )}
      </div>
    </div>
  );
}
