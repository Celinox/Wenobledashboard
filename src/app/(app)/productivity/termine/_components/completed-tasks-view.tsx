"use client";

import { useMemo, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ProductivityCategory, ProductivityTask } from "@/lib/productivity/types";

function formatDuration(totalSeconds: number): string {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.round((totalSeconds % 3600) / 60);
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

function formatSignedDuration(deltaSeconds: number): string {
  const sign = deltaSeconds > 0 ? "+" : deltaSeconds < 0 ? "-" : "";
  return `${sign}${formatDuration(Math.abs(deltaSeconds))}`;
}

function mondayOf(dateIso: string): string {
  const d = new Date(dateIso);
  const day = d.getDay() || 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day + 1);
  return d.toISOString().slice(0, 10);
}

const ESTIMATE_FILTER_LABELS: Record<string, string> = {
  all: "Toutes les tâches",
  no_estimate: "Sans estimation",
  over: "Supérieur à l'estimation",
  under: "Inférieur à l'estimation",
};

const SORT_LABELS: Record<string, string> = {
  date: "Date de réalisation",
  person: "Personne",
  real_time: "Temps réel",
  gap: "Écart",
  title: "Titre",
};

function weekLabel(mondayIso: string): string {
  const monday = new Date(mondayIso);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const sameMonth = monday.getMonth() === sunday.getMonth();
  const fmt = (d: Date, withMonth: boolean) => d.toLocaleDateString("fr-FR", withMonth ? { day: "numeric", month: "long" } : { day: "numeric" });
  return `Semaine du ${fmt(monday, !sameMonth)} au ${fmt(sunday, true)}`;
}

type Row = ProductivityTask & {
  ownerName: string;
  estimatedSeconds: number | null;
  finalSeconds: number | null;
  gapSeconds: number | null;
};

export function CompletedTasksView({
  tasks,
  categories,
  currentUserId,
}: {
  tasks: ProductivityTask[];
  categories: ProductivityCategory[];
  currentUserId: string;
}) {
  const [personFilter, setPersonFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [estimateFilter, setEstimateFilter] = useState("all"); // all | no_estimate | over | under | adjusted
  const [sortBy, setSortBy] = useState("date");

  const categoryNameById = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  const rows: Row[] = useMemo(
    () =>
      tasks.map((t) => {
        const estimatedSeconds = t.estimated_minutes != null ? t.estimated_minutes * 60 : null;
        const finalSeconds = t.final_actual_seconds;
        return {
          ...t,
          ownerName: t.owner?.full_name || t.owner?.email || "Membre",
          estimatedSeconds,
          finalSeconds,
          gapSeconds: estimatedSeconds != null && finalSeconds != null ? finalSeconds - estimatedSeconds : null,
        };
      }),
    [tasks]
  );

  const people = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) map.set(r.owner_user_id, r.ownerName);
    return Array.from(map.entries());
  }, [rows]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (personFilter !== "all" && r.owner_user_id !== personFilter) return false;
      if (categoryFilter !== "all" && r.category_id !== categoryFilter) return false;
      if (estimateFilter === "no_estimate" && r.estimatedSeconds != null) return false;
      if (estimateFilter === "over" && !(r.gapSeconds != null && r.gapSeconds > 0)) return false;
      if (estimateFilter === "under" && !(r.gapSeconds != null && r.gapSeconds < 0)) return false;
      return true;
    });
  }, [rows, personFilter, categoryFilter, estimateFilter]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      if (sortBy === "person") return a.ownerName.localeCompare(b.ownerName);
      if (sortBy === "real_time") return (b.finalSeconds ?? 0) - (a.finalSeconds ?? 0);
      if (sortBy === "gap") return (b.gapSeconds ?? 0) - (a.gapSeconds ?? 0);
      if (sortBy === "title") return a.title.localeCompare(b.title);
      return (b.completed_at ?? "").localeCompare(a.completed_at ?? "");
    });
    return copy;
  }, [filtered, sortBy]);

  const weeks = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const r of sorted) {
      if (!r.completed_at) continue;
      const key = mondayOf(r.completed_at);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [sorted]);

  const accuracyByCategory = useMemo(() => {
    const map = new Map<string, { estimatedTotal: number; realTotal: number; count: number }>();
    for (const r of rows) {
      if (r.estimatedSeconds == null || r.finalSeconds == null) continue;
      const key = r.category_id ?? "__none";
      if (!map.has(key)) map.set(key, { estimatedTotal: 0, realTotal: 0, count: 0 });
      const entry = map.get(key)!;
      entry.estimatedTotal += r.estimatedSeconds;
      entry.realTotal += r.finalSeconds;
      entry.count += 1;
    }
    return Array.from(map.entries()).map(([categoryId, v]) => ({
      categoryId,
      label: categoryId === "__none" ? "Sans catégorie" : (categoryNameById.get(categoryId) ?? "Catégorie"),
      avgEstimated: v.estimatedTotal / v.count,
      avgReal: v.realTotal / v.count,
      avgGap: (v.realTotal - v.estimatedTotal) / v.count,
      count: v.count,
    }));
  }, [rows, categoryNameById]);

  const noEstimateCount = rows.filter((r) => r.estimatedSeconds == null).length;

  function groupByPerson(items: Row[]) {
    const map = new Map<string, Row[]>();
    for (const r of items) {
      if (!map.has(r.ownerName)) map.set(r.ownerName, []);
      map.get(r.ownerName)!.push(r);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="font-heading text-lg font-semibold text-foreground">Tâches terminées</h1>
        <p className="text-sm text-muted-foreground">Organisées par semaine, pour mieux estimer les prochaines tâches — pas un outil de classement.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Select value={personFilter} onValueChange={(v) => v && setPersonFilter(v)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Personne">{(v: string | null) => (v === "all" || !v ? "Toutes les personnes" : people.find(([id]) => id === v)?.[1] ?? "Personne")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les personnes</SelectItem>
            {people.map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {id === currentUserId ? `${name} (toi)` : name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={categoryFilter} onValueChange={(v) => v && setCategoryFilter(v)}>
          <SelectTrigger className="w-44">
            <SelectValue placeholder="Catégorie">{(v: string | null) => (v === "all" || !v ? "Toutes les catégories" : (categoryNameById.get(v) ?? "Catégorie"))}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les catégories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={estimateFilter} onValueChange={(v) => v && setEstimateFilter(v)}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder="Estimation">{(v: string | null) => ESTIMATE_FILTER_LABELS[v ?? estimateFilter]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les tâches</SelectItem>
            <SelectItem value="no_estimate">Sans estimation</SelectItem>
            <SelectItem value="over">Supérieur à l&apos;estimation</SelectItem>
            <SelectItem value="under">Inférieur à l&apos;estimation</SelectItem>
          </SelectContent>
        </Select>

        <Select value={sortBy} onValueChange={(v) => v && setSortBy(v)}>
          <SelectTrigger className="w-48">
            <SelectValue placeholder="Trier par">{(v: string | null) => SORT_LABELS[v ?? sortBy]}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="date">Date de réalisation</SelectItem>
            <SelectItem value="person">Personne</SelectItem>
            <SelectItem value="real_time">Temps réel</SelectItem>
            <SelectItem value="gap">Écart</SelectItem>
            <SelectItem value="title">Titre</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {accuracyByCategory.length > 0 && (
        <div className="rounded-lg border border-border p-3">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estimation vs réalité par catégorie</h2>
          <div className="space-y-1.5 text-sm">
            {accuracyByCategory.map((a) => (
              <div key={a.categoryId} className="flex items-center justify-between">
                <span className="text-foreground">{a.label}</span>
                <span className="text-muted-foreground">
                  Estimé moyen {formatDuration(a.avgEstimated)} · Réel moyen {formatDuration(a.avgReal)} ·{" "}
                  <span className={a.avgGap > 0 ? "text-warning" : "text-success"}>{formatSignedDuration(a.avgGap)}</span>
                </span>
              </div>
            ))}
          </div>
          {noEstimateCount > 0 && <p className="mt-2 text-xs text-muted-foreground">{noEstimateCount} tâche(s) terminée(s) sans estimation renseignée.</p>}
        </div>
      )}

      <div className="space-y-6">
        {weeks.map(([weekKey, items]) => {
          const withTime = items.filter((r) => r.estimatedSeconds != null && r.finalSeconds != null);
          const estimatedTotal = withTime.reduce((s, r) => s + (r.estimatedSeconds ?? 0), 0);
          const realTotal = items.reduce((s, r) => s + (r.finalSeconds ?? 0), 0);
          const gap = realTotal - estimatedTotal;
          const byPerson = groupByPerson(items);

          return (
            <div key={weekKey} className="space-y-2">
              <div className="rounded-lg bg-muted/50 p-3">
                <h2 className="font-heading text-sm font-semibold text-foreground">{weekLabel(weekKey)}</h2>
                <p className="text-xs text-muted-foreground">
                  {items.length} tâche{items.length > 1 ? "s" : ""} terminée{items.length > 1 ? "s" : ""}
                  {withTime.length > 0 && (
                    <>
                      {" "}
                      · Estimé {formatDuration(estimatedTotal)} · Réel {formatDuration(realTotal)} ·{" "}
                      <span className={gap > 0 ? "text-warning" : "text-success"}>{formatSignedDuration(gap)}</span>
                    </>
                  )}
                </p>
              </div>

              {byPerson.map(([personName, personItems]) => (
                <div key={personName} className="pl-2">
                  <h3 className="mb-1 text-xs font-semibold text-muted-foreground">{personName}</h3>
                  <div className="space-y-1">
                    {personItems.map((r) => (
                      <div key={r.id} className="flex items-center justify-between rounded-lg border border-border px-2.5 py-1.5 text-sm">
                        <span className="min-w-0 truncate text-foreground">{r.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {r.finalSeconds != null && formatDuration(r.finalSeconds)}
                          {r.gapSeconds != null && (
                            <span className={`ml-1 ${r.gapSeconds > 0 ? "text-warning" : "text-success"}`}>({formatSignedDuration(r.gapSeconds)})</span>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
        {weeks.length === 0 && <p className="text-sm text-muted-foreground">Aucune tâche terminée pour ces filtres.</p>}
      </div>
    </div>
  );
}
