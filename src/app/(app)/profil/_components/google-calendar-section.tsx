"use client";

import { useEffect, useState, useTransition } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  connectGoogleCalendar,
  disableExternalCalendar,
  disconnectGoogleCalendar,
  getMyExternalCalendars,
  getMyGoogleConnection,
  listAvailableGoogleCalendars,
  syncExternalCalendarNow,
} from "@/lib/google-calendar/actions";

type Connection = { id: string; status: string; last_synced_at: string | null; last_error: string | null } | null;
type ExternalCalendar = { id: string; name: string; sync_mode: string; is_enabled: boolean; last_synced_at: string | null };
type GoogleCal = { id: string; summary: string; primary?: boolean; accessRole: string };

const STATUS_LABELS: Record<string, string> = { connected: "Connecté", error: "Erreur", expired: "Autorisation expirée", disconnected: "Déconnecté" };
const SYNC_MODE_LABELS: Record<string, string> = { availability_only: "Disponibilités uniquement", read_only: "Lecture seule", bidirectional: "Bidirectionnelle (non activée dans cette version)" };

export function GoogleCalendarSection({ isConfigured }: { isConfigured: boolean }) {
  const [connection, setConnection] = useState<Connection>(null);
  const [externalCalendars, setExternalCalendars] = useState<ExternalCalendar[]>([]);
  const [googleCalendars, setGoogleCalendars] = useState<GoogleCal[] | null>(null);
  const [selectedMode, setSelectedMode] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();
  const searchParams = useSearchParams();
  const router = useRouter();

  function reload() {
    getMyGoogleConnection().then(setConnection);
    getMyExternalCalendars().then((data) => setExternalCalendars(data as ExternalCalendar[]));
  }

  useEffect(() => {
    reload();
  }, []);

  useEffect(() => {
    const connected = searchParams.get("google_connected");
    const error = searchParams.get("google_error");
    if (connected) toast.success("Google Calendar connecté.");
    if (error === "not_configured") toast.error("Google Calendar n'est pas encore configuré côté serveur (identifiants OAuth manquants).");
    else if (error) toast.error(`Connexion Google échouée : ${error}`);
  }, [searchParams]);

  function loadGoogleCalendars() {
    startTransition(async () => {
      const result = await listAvailableGoogleCalendars();
      if ("error" in result) toast.error(result.error);
      else setGoogleCalendars(result.calendars);
    });
  }

  function addCalendar(cal: GoogleCal) {
    const fd = new FormData();
    fd.set("externalCalendarId", cal.id);
    fd.set("name", cal.summary);
    fd.set("syncMode", selectedMode[cal.id] ?? "availability_only");
    fd.set("accessRole", cal.accessRole);
    startTransition(async () => {
      const result = await connectGoogleCalendar(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Calendrier ajouté.");
        reload();
        router.refresh();
      }
    });
  }

  function syncNow(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    startTransition(async () => {
      const result = await syncExternalCalendarNow(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success(result.imported ? `${result.imported} événement(s) synchronisé(s).` : "Synchronisation à jour.");
        reload();
        router.refresh();
      }
    });
  }

  function removeCalendar(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    startTransition(async () => {
      const result = await disableExternalCalendar(fd);
      if (result?.error) toast.error(result.error);
      else {
        reload();
        router.refresh();
      }
    });
  }

  function disconnect(keepImported: boolean) {
    const fd = new FormData();
    fd.set("keepImported", String(keepImported));
    startTransition(async () => {
      const result = await disconnectGoogleCalendar(fd);
      if (result?.error) toast.error(result.error);
      else {
        toast.success("Google Calendar déconnecté.");
        setConnection(null);
        setExternalCalendars([]);
        setGoogleCalendars(null);
        router.refresh();
      }
    });
  }

  if (!isConfigured) {
    return (
      <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
        La synchronisation Google Calendar n&apos;est pas encore configurée sur ce déploiement (variables GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET manquantes côté serveur).
      </div>
    );
  }

  if (!connection) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Connecte ton compte Google pour partager tes disponibilités ou importer tes événements dans Wenoble.</p>
        <a
          href="/api/auth/google-calendar/authorize?mode=availability_only"
          className="inline-flex h-8 items-center rounded-lg bg-accent-orange px-3 text-sm font-medium text-white"
        >
          Connecter Google Calendar
        </a>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
        <div>
          <p className="font-medium text-foreground">
            {STATUS_LABELS[connection.status] ?? connection.status}
            {connection.last_synced_at && ` · dernière synchro ${new Date(connection.last_synced_at).toLocaleString("fr-FR")}`}
          </p>
          {connection.last_error && <p className="text-xs text-destructive">{connection.last_error}</p>}
        </div>
        <button type="button" onClick={() => disconnect(true)} disabled={isPending} className="text-xs text-destructive underline">
          Déconnecter
        </button>
      </div>

      {externalCalendars.filter((c) => c.is_enabled).length > 0 && (
        <div className="space-y-1.5">
          {externalCalendars
            .filter((c) => c.is_enabled)
            .map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg border border-border p-2 text-sm">
                <div>
                  <p className="text-foreground">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {SYNC_MODE_LABELS[c.sync_mode] ?? c.sync_mode}
                    {c.last_synced_at && ` · synchronisé ${new Date(c.last_synced_at).toLocaleString("fr-FR")}`}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => syncNow(c.id)} disabled={isPending} className="text-xs text-accent-orange underline">
                    Synchroniser
                  </button>
                  <button type="button" onClick={() => removeCalendar(c.id)} disabled={isPending} className="text-xs text-destructive underline">
                    Retirer
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {googleCalendars === null ? (
        <Button variant="outline" size="sm" onClick={loadGoogleCalendars} disabled={isPending}>
          + Ajouter un calendrier Google
        </Button>
      ) : (
        <div className="space-y-1.5 rounded-lg border border-border p-2">
          {googleCalendars.map((cal) => (
            <div key={cal.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0 truncate text-foreground">
                {cal.summary}
                {cal.primary && " (principal)"}
              </span>
              <select
                value={selectedMode[cal.id] ?? "availability_only"}
                onChange={(e) => setSelectedMode((prev) => ({ ...prev, [cal.id]: e.target.value }))}
                className="h-7 rounded border border-input bg-transparent px-1 text-xs"
              >
                <option value="availability_only">Disponibilités</option>
                <option value="read_only">Lecture seule</option>
              </select>
              <button type="button" onClick={() => addCalendar(cal)} disabled={isPending} className="shrink-0 text-xs text-accent-orange underline">
                Ajouter
              </button>
            </div>
          ))}
          {googleCalendars.length === 0 && <p className="text-xs text-muted-foreground">Aucun calendrier Google trouvé.</p>}
        </div>
      )}
    </div>
  );
}
