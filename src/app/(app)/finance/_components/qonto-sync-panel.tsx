"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { syncQontoHistoryAction, syncQontoMonthAction, type SyncHistoryMonthResult, type SyncHistoryPreset } from "@/lib/qonto/actions";

function currentMonthValue() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

const HISTORY_PRESETS: { value: SyncHistoryPreset; label: string }[] = [
  { value: "this_month", label: "Ce mois" },
  { value: "3m", label: "3 derniers mois" },
  { value: "6m", label: "6 derniers mois" },
  { value: "12m", label: "12 derniers mois" },
  { value: "year", label: `Année ${new Date().getFullYear()}` },
];

// Synchronisation ciblée (un mois précis, intégralement paginé) et
// historique (plusieurs mois, découpés en appels séquentiels) — distinctes
// du bouton "Synchroniser maintenant" déjà existant dans QontoConnectionPanel.
export function QontoSyncPanel() {
  const [month, setMonth] = useState(currentMonthValue());
  const [isPending, startTransition] = useTransition();
  const [monthResult, setMonthResult] = useState<{ fetched: number; created: number; known: number } | null>(null);
  const [historyResults, setHistoryResults] = useState<SyncHistoryMonthResult[] | null>(null);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const router = useRouter();

  function syncMonth() {
    setMonthResult(null);
    const fd = new FormData();
    fd.set("month", month);
    startTransition(async () => {
      const result = await syncQontoMonthAction(fd);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setMonthResult({ fetched: result.fetched, created: result.created, known: result.known });
      toast.success(`${month} synchronisé intégralement.`);
      router.refresh();
    });
  }

  function syncHistory(preset: SyncHistoryPreset) {
    setHistoryResults(null);
    const fd = new FormData();
    fd.set("preset", preset);
    if (preset === "custom") {
      if (!customFrom || !customTo) {
        toast.error("Renseigne les deux mois de la période personnalisée.");
        return;
      }
      fd.set("customFrom", customFrom);
      fd.set("customTo", customTo);
    }
    startTransition(async () => {
      const result = await syncQontoHistoryAction(fd);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      setHistoryResults(result.results);
      toast.success(`${result.results.length} mois synchronisés.`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <div>
        <h2 className="font-medium text-foreground">Synchronisation Qonto</h2>
        <p className="text-xs text-muted-foreground">
          Récupère l&apos;intégralité des transactions de la période demandée — suit la pagination Qonto jusqu&apos;au bout, jamais juste la première page.
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Synchroniser un mois</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-40" />
          <Button size="sm" onClick={syncMonth} disabled={isPending}>
            {isPending ? "Synchronisation…" : `Synchroniser ${month}`}
          </Button>
        </div>
        {monthResult && (
          <p className="text-xs text-muted-foreground">
            {monthResult.fetched} transaction(s) analysée(s) · {monthResult.created} nouvelle(s) · {monthResult.known} déjà connue(s)
          </p>
        )}
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Synchroniser l&apos;historique</p>
        <div className="flex flex-wrap gap-2">
          {HISTORY_PRESETS.map((p) => (
            <Button key={p.value} size="sm" variant="outline" onClick={() => syncHistory(p.value)} disabled={isPending}>
              {p.label}
            </Button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="month" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="w-36" placeholder="Du" />
          <Input type="month" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="w-36" placeholder="Au" />
          <Button size="sm" variant="outline" onClick={() => syncHistory("custom")} disabled={isPending}>
            Synchroniser cette période
          </Button>
        </div>
        {historyResults && (
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            {historyResults.map((r) => (
              <li key={r.month}>
                {r.month} : {"error" in r ? <span className="text-destructive">{r.error}</span> : `${r.created} nouvelle(s) · ${r.known} déjà connue(s)`}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
