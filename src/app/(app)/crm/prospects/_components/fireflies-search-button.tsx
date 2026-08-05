"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { searchFirefliesMeetingsForProspect, attachFirefliesMeetings } from "@/lib/crm/fireflies-search";
import type { FirefliesCandidate } from "@/lib/crm/fireflies-search";

// Bouton "Rechercher les réunions Fireflies" — recherche manuelle par e-mail,
// complémentaire à la synchronisation automatique (webhooks), pas un
// remplacement. Le libellé évite délibérément le mot "Push" (§ ambigu).
export function FirefliesSearchButton({
  prospectId,
  hasEmail,
  onResolved,
}: {
  prospectId: string;
  hasEmail: boolean;
  // Notifie le parent qu'une recherche manuelle vient d'aboutir (succès ou
  // échec) — permet d'effacer un statut d'erreur périmé affiché ailleurs
  // (§5 : la recherche manuelle et l'automatique doivent refléter la même
  // réalité, jamais l'un "indisponible" pendant que l'autre fonctionne).
  onResolved?: (ok: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<
    | { kind: "no_email" | "not_connected" | "empty" }
    | { kind: "error"; message: string }
    | { kind: "found"; candidates: FirefliesCandidate[] }
    | null
  >(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [attaching, setAttaching] = useState(false);

  function runSearch() {
    startTransition(async () => {
      const search = await searchFirefliesMeetingsForProspect(prospectId);
      if (search.status === "found") {
        setResult({ kind: "found", candidates: search.candidates });
        setSelected(new Set(search.candidates.filter((c) => c.status === "new").map((c) => c.meeting.externalId)));
        onResolved?.(true);
      } else if (search.status === "error") {
        setResult({ kind: "error", message: search.message });
        onResolved?.(false);
      } else {
        setResult({ kind: search.status });
        // "empty"/"no_email" prouvent aussi que Fireflies a répondu — seule
        // "not_connected" reste un vrai échec de connexion.
        onResolved?.(search.status !== "not_connected");
      }
    });
  }

  function toggle(externalId: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(externalId)) next.delete(externalId);
      else next.add(externalId);
      return next;
    });
  }

  function attach(externalIds: string[]) {
    if (result?.kind !== "found" || externalIds.length === 0) return;
    const meetings = result.candidates.filter((c) => externalIds.includes(c.meeting.externalId)).map((c) => c.meeting);
    setAttaching(true);
    attachFirefliesMeetings(prospectId, meetings).then((res) => {
      setAttaching(false);
      if (res?.error) {
        toast.error(res.error);
        return;
      }
      const count = res?.count ?? 0;
      toast.success(`${count} réunion${count > 1 ? "s" : ""} rattachée${count > 1 ? "s" : ""}.`);
      setResult(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-foreground">Fireflies</p>
          {!hasEmail && <p className="text-xs text-muted-foreground">Ajoutez un e-mail au prospect pour rechercher ses réunions Fireflies.</p>}
        </div>
        <Button size="sm" variant="outline" disabled={!hasEmail || isPending} onClick={runSearch}>
          <Search className="size-3.5" />
          {isPending ? "Recherche Fireflies…" : result ? "Synchroniser les réunions" : "Rechercher les réunions Fireflies"}
        </Button>
      </div>

      {result?.kind === "not_connected" && (
        <p className="text-xs text-destructive">La connexion Fireflies doit être réactivée (Paramètres &gt; Connexions).</p>
      )}
      {result?.kind === "empty" && <p className="text-xs text-muted-foreground">Aucune réunion trouvée pour cet e-mail.</p>}
      {result?.kind === "error" && <p className="text-xs text-destructive">{result.message}</p>}

      {result?.kind === "found" && (
        <div className="space-y-2 rounded-md bg-muted/40 p-2">
          <p className="text-xs font-medium text-foreground">
            {result.candidates.length} réunion{result.candidates.length > 1 ? "s" : ""} trouvée{result.candidates.length > 1 ? "s" : ""}
          </p>
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {result.candidates.map((c) => (
              <li key={c.meeting.externalId} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  disabled={c.status !== "new"}
                  checked={c.status !== "new" || selected.has(c.meeting.externalId)}
                  onChange={() => toggle(c.meeting.externalId)}
                  className="size-3.5 shrink-0"
                />
                <span className="min-w-0 flex-1 truncate">
                  {new Date(c.meeting.startedAt).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} — {c.meeting.title}
                </span>
                {c.status === "already_linked" && <Badge variant="secondary">Déjà rattachée</Badge>}
                {c.status === "linked_to_other_prospect" && <Badge variant="destructive">Liée à un autre prospect</Badge>}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="sm"
              disabled={attaching || result.candidates.every((c) => c.status !== "new")}
              onClick={() => attach(result.candidates.filter((c) => c.status === "new").map((c) => c.meeting.externalId))}
            >
              {attaching ? "Enregistrement…" : "Tout rattacher"}
            </Button>
            <Button size="sm" variant="outline" disabled={attaching || selected.size === 0} onClick={() => attach(Array.from(selected))}>
              Rattacher la sélection
            </Button>
            <Button size="sm" variant="ghost" disabled={attaching} onClick={() => setResult(null)}>
              Annuler
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
