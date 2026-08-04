"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { STATUS_LABELS, type IntegrationProvider, type WorkspaceIntegration } from "@/lib/integrations/types";
import { testAllConnections } from "@/lib/integrations/actions";
import { AddConnectionDialog } from "./add-connection-dialog";
import { ConnectionsTable } from "./connections-table";

const ACTIVE_LIKE = new Set(["connected", "syncing"]);
const NEEDS_ATTENTION = new Set(["error", "auth_expired", "insufficient_permissions", "connected_warning"]);

function timeAgo(iso: string | null) {
  if (!iso) return "jamais";
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export function ConnectionsDashboard({
  providers,
  integrations,
  workspaceName,
}: {
  providers: IntegrationProvider[];
  integrations: WorkspaceIntegration[];
  workspaceName: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [addOpen, setAddOpen] = useState(false);

  const summary = useMemo(() => {
    const active = integrations.filter((i) => ACTIVE_LIKE.has(i.status)).length;
    const attention = integrations.filter((i) => NEEDS_ATTENTION.has(i.status)).length;
    const disabled = integrations.filter((i) => i.status === "disabled" || i.status === "disconnected").length;
    const lastChecked = integrations
      .map((i) => i.last_checked_at)
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1);
    return { active, attention, disabled, lastChecked: lastChecked ?? null };
  }, [integrations]);

  function handleTestAll() {
    startTransition(async () => {
      const result = await testAllConnections();
      if ("error" in result) {
        toast.error(String(result.error));
        return;
      }
      toast.success(`${result.tested} connexion(s) vérifiée(s)`);
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-4">
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span>
            <strong className="text-foreground">{summary.active}</strong>{" "}
            <span className="text-muted-foreground">connexion(s) active(s)</span>
          </span>
          {summary.attention > 0 && (
            <span className="text-destructive">
              <strong>{summary.attention}</strong> à vérifier
            </span>
          )}
          <span className="text-muted-foreground">{summary.disabled} désactivée(s)/déconnectée(s)</span>
          <span className="text-muted-foreground">
            Dernière vérification : {timeAgo(summary.lastChecked)}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={isPending} onClick={handleTestAll}>
            <RefreshCw className={`size-4 ${isPending ? "animate-spin" : ""}`} />
            Vérifier toutes les connexions
          </Button>
          <Button size="sm" onClick={() => setAddOpen(true)}>
            Ajouter une connexion
          </Button>
        </div>
      </div>

      {integrations.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-surface-subtle/40 p-8 text-center">
          <p className="font-medium">Aucune connexion n&apos;est encore configurée.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Connecte un premier logiciel pour l&apos;écosystème « {workspaceName} ».
          </p>
          <Button className="mt-4" size="sm" onClick={() => setAddOpen(true)}>
            Ajouter une connexion
          </Button>
        </div>
      ) : (
        <ConnectionsTable integrations={integrations} />
      )}

      <AddConnectionDialog providers={providers} open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

export { timeAgo, STATUS_LABELS };
