"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { disconnectQontoAction, syncQontoAction } from "@/lib/qonto/actions";

type QontoConnection = {
  id: string;
  status: string;
  external_account_name: string | null;
  last_sync_at: string | null;
  last_error_message: string | null;
} | null;

export function QontoConnectionPanel({ connection, isConfigured }: { connection: QontoConnection; isConfigured: boolean }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleSync() {
    startTransition(async () => {
      const result = await syncQontoAction();
      if ("error" in result) toast.error(result.error);
      else {
        toast.success("Synchronisation Qonto terminée.");
        router.refresh();
      }
    });
  }

  function handleDisconnect() {
    startTransition(async () => {
      const result = await disconnectQontoAction();
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Qonto déconnecté.");
        router.refresh();
      }
    });
  }

  return (
    <div className="rounded-lg border border-border p-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-medium text-foreground">Qonto</h2>
          <p className="text-xs text-muted-foreground">Connexion API directe (OAuth Business API) — pas de MCP.</p>
        </div>
        {connection ? (
          <span className="rounded-full border border-success/40 bg-success/10 px-2 py-0.5 text-xs text-success">Connecté</span>
        ) : (
          <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">Non connecté</span>
        )}
      </div>

      {!isConfigured && (
        <p className="mt-3 rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Identifiants Qonto absents côté serveur (QONTO_CLIENT_ID / QONTO_CLIENT_SECRET dans .env.local). La connexion ne peut pas être testée tant qu&apos;ils ne sont pas fournis.
        </p>
      )}

      {connection ? (
        <div className="mt-3 space-y-2 text-sm">
          <p className="text-muted-foreground">
            Dernière synchronisation : {connection.last_sync_at ? new Date(connection.last_sync_at).toLocaleString("fr-FR") : "jamais"}
          </p>
          {connection.last_error_message && <p className="text-destructive">Erreur : {connection.last_error_message}</p>}
          <div className="flex gap-2">
            <Button size="sm" onClick={handleSync} disabled={isPending}>
              Synchroniser maintenant
            </Button>
            <Button size="sm" variant="ghost" className="text-destructive" onClick={handleDisconnect} disabled={isPending}>
              Déconnecter
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <a
            href="/api/auth/qonto/authorize"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-white ${isConfigured ? "bg-accent-orange hover:bg-accent-orange/90" : "pointer-events-none bg-muted text-muted-foreground"}`}
          >
            Connecter Qonto
          </a>
        </div>
      )}
    </div>
  );
}
