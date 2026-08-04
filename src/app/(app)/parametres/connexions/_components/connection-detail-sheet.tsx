"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { createClient } from "@/lib/supabase/client";
import { getCapabilities, getLogsForIntegration } from "@/lib/integrations/queries";
import { testExistingConnection, toggleCapability } from "@/lib/integrations/actions";
import {
  AUTH_TYPE_LABELS,
  STATUS_DESCRIPTIONS,
  STATUS_LABELS,
  type IntegrationCapability,
  type IntegrationLog,
  type WorkspaceIntegration,
} from "@/lib/integrations/types";

function timeAgo(iso: string | null) {
  if (!iso) return "—";
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export function ConnectionDetailSheet({
  integration,
  open,
  onOpenChange,
}: {
  integration: WorkspaceIntegration | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [capabilities, setCapabilities] = useState<IntegrationCapability[]>([]);
  const [logs, setLogs] = useState<IntegrationLog[]>([]);

  const refetch = useCallback(() => {
    if (!integration) return;
    const supabase = createClient();
    Promise.all([getCapabilities(supabase, integration.id), getLogsForIntegration(supabase, integration.id)]).then(
      ([caps, l]) => {
        setCapabilities(caps);
        setLogs(l);
      }
    );
  }, [integration]);

  useEffect(() => {
    if (!open || !integration) return;
    refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, integration?.id]);

  if (!integration) return null;

  function handleTest() {
    startTransition(async () => {
      const result = await testExistingConnection(integration!.id);
      if ("error" in result) {
        toast.error(String(result.error));
        return;
      }
      toast[result.testResult?.success ? "success" : "error"](result.testResult?.message ?? "Test effectué");
      refetch();
      router.refresh();
    });
  }

  function handleToggle(capability: IntegrationCapability) {
    startTransition(async () => {
      const fd = new FormData();
      fd.set("id", capability.id);
      fd.set("enabled", String(!capability.is_enabled));
      const result = await toggleCapability(fd);
      if (result?.error) {
        toast.error(result.error);
        return;
      }
      refetch();
      router.refresh();
    });
  }

  const hasError = ["error", "auth_expired", "insufficient_permissions"].includes(integration.status);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="text-xl">{integration.provider?.name ?? integration.name}</SheetTitle>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">{STATUS_LABELS[integration.status]}</Badge>
            <span>{AUTH_TYPE_LABELS[integration.auth_type]}</span>
            <span>· {integration.is_personal ? "Connexion personnelle" : "Connexion du workspace"}</span>
          </div>
        </SheetHeader>

        <div className="px-4 pb-6">
          {hasError && (
            <div className="mb-4 rounded-md border border-destructive/30 bg-red-50 p-3 text-sm">
              <p className="font-medium text-destructive">{STATUS_DESCRIPTIONS[integration.status]}</p>
              {integration.last_error_message && (
                <p className="mt-1 text-muted-foreground">Détail : {integration.last_error_message}</p>
              )}
              {integration.last_error_at && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Depuis {timeAgo(integration.last_error_at)}
                </p>
              )}
            </div>
          )}

          <Tabs defaultValue="apercu">
            <TabsList>
              <TabsTrigger value="apercu">Aperçu</TabsTrigger>
              <TabsTrigger value="capacites">Capacités</TabsTrigger>
              <TabsTrigger value="journaux">Journaux</TabsTrigger>
            </TabsList>

            <TabsContent value="apercu" className="space-y-3 pt-4 text-sm">
              <ul className="space-y-1.5">
                <li>Nom : {integration.name}</li>
                <li>Créée par : {integration.created_by?.full_name || integration.created_by?.email || "—"}</li>
                <li>Dernière connexion réussie : {timeAgo(integration.last_connected_at)}</li>
                <li>Dernière vérification : {timeAgo(integration.last_checked_at)}</li>
                <li>Dernière synchronisation : {timeAgo(integration.last_sync_at)}</li>
              </ul>
              <button
                onClick={handleTest}
                disabled={isPending}
                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-surface-subtle disabled:opacity-50"
              >
                Tester la connexion
              </button>
            </TabsContent>

            <TabsContent value="capacites" className="pt-4">
              {capabilities.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  La connexion est active, mais aucune capacité compatible n&apos;a été détectée.
                </p>
              ) : (
                <ul className="space-y-2">
                  {capabilities.map((c) => (
                    <li key={c.id} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                      <div>
                        <p className="font-medium">{c.name}</p>
                        {c.description && <p className="text-xs text-muted-foreground">{c.description}</p>}
                      </div>
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={c.is_enabled}
                          disabled={isPending}
                          onChange={() => handleToggle(c)}
                          className="size-4 accent-accent-orange"
                        />
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>

            <TabsContent value="journaux" className="pt-4">
              {logs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun événement enregistré.</p>
              ) : (
                <ul className="space-y-1.5">
                  {logs.map((l) => (
                    <li key={l.id} className="rounded-md border border-border px-3 py-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{l.event_type}</span>
                        <span className="text-xs text-muted-foreground">{timeAgo(l.created_at)}</span>
                      </div>
                      <p className="text-muted-foreground">{l.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
