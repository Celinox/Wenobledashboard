"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { connectQontoApiKeyAction, disconnectQontoAction, syncQontoAction } from "@/lib/qonto/actions";

type QontoConnection = {
  id: string;
  status: string;
  external_account_name: string | null;
  last_sync_at: string | null;
  last_error_message: string | null;
} | null;

// Messages lisibles pour les codes d'erreur connus renvoyés par le callback
// OAuth (src/app/api/auth/qonto/callback/route.ts) — tout code inconnu (ex.
// un message brut renvoyé par Qonto) s'affiche tel quel.
const QONTO_ERROR_LABELS: Record<string, string> = {
  not_configured: "QONTO_CLIENT_ID / QONTO_CLIENT_SECRET manquants côté serveur.",
  invalid_state: "L'état OAuth ne correspond pas (cookie expiré, bloqué, ou navigation ouverte dans un autre onglet). Réessaie.",
  access_denied: "Connexion refusée depuis Qonto.",
};

export function QontoConnectionPanel({
  connection,
  isConfigured,
  qontoError,
  qontoConnected,
}: {
  connection: QontoConnection;
  isConfigured: boolean;
  qontoError?: string;
  qontoConnected?: boolean;
}) {
  const [isPending, startTransition] = useTransition();
  const [login, setLogin] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const router = useRouter();

  // Le callback OAuth redirige avec ?qonto_error=... ou ?qonto_connected=1 —
  // sans ce useEffect, l'utilisateur n'avait aucun retour visuel en cas
  // d'échec (silencieusement renvoyé sur "Non connecté").
  useEffect(() => {
    if (qontoError) {
      toast.error(QONTO_ERROR_LABELS[qontoError] ?? `Connexion Qonto échouée : ${qontoError}`);
    } else if (qontoConnected) {
      toast.success("Qonto connecté avec succès.");
    }
    if (qontoError || qontoConnected) {
      router.replace("/finance/parametres");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  function handleConnectApiKey() {
    if (!login.trim() || !secretKey.trim()) {
      toast.error("Identifiant et clé secrète sont requis.");
      return;
    }
    const fd = new FormData();
    fd.set("login", login.trim());
    fd.set("secretKey", secretKey.trim());
    startTransition(async () => {
      const result = await connectQontoApiKeyAction(fd);
      if ("error" in result && result.error) {
        toast.error(result.error);
        return;
      }
      if ("warning" in result && result.warning) toast.warning(result.warning);
      else toast.success("Qonto connecté avec succès.");
      setLogin("");
      setSecretKey("");
      router.refresh();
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
        <div className="mt-3 space-y-4">
          <div className="space-y-2 rounded-lg border border-border p-3">
            <p className="text-sm font-medium text-foreground">Connecter avec une clé API</p>
            <p className="text-xs text-muted-foreground">
              Identifiant et clé secrète depuis le dashboard Qonto (Paramètres &gt; API). Fonctionne immédiatement,
              sans que Qonto ait à approuver une application.
            </p>
            <div className="flex flex-wrap gap-2">
              <Input value={login} onChange={(e) => setLogin(e.target.value)} placeholder="Identifiant (ex. wenoble-1234)" className="max-w-xs" />
              <Input value={secretKey} onChange={(e) => setSecretKey(e.target.value)} type="password" placeholder="Clé secrète" className="max-w-xs" />
              <Button size="sm" onClick={handleConnectApiKey} disabled={isPending}>
                {isPending ? "Connexion…" : "Connecter"}
              </Button>
            </div>
          </div>

          <div>
            <p className="text-xs text-muted-foreground">
              Alternative — connexion OAuth (nécessite une app Partner approuvée par Qonto ; sans cette approbation,
              ce bouton redirige vers une page d&apos;erreur côté Qonto) :
            </p>
            <a
              href="/api/auth/qonto/authorize"
              className={`mt-1 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium ${isConfigured ? "border-border text-foreground hover:bg-surface-subtle" : "pointer-events-none border-border text-muted-foreground"}`}
            >
              Connecter via OAuth
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
