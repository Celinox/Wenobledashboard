// Appels REST minimaux à l'API Google Calendar — pas de SDK ajouté, un simple
// fetch authentifié par token d'accès suffit pour la portée de cette version
// (liste des calendriers, disponibilités, lecture seule des événements).

const API_BASE = "https://www.googleapis.com/calendar/v3";

const GOOGLE_TIMEOUT_MS = 15_000;

async function googleFetch<T>(path: string, accessToken: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GOOGLE_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...(init?.headers ?? {}), Authorization: `Bearer ${accessToken}` },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Appel Google Calendar expiré (> ${GOOGLE_TIMEOUT_MS / 1000}s) sur ${path}.`);
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Appel Google Calendar échoué (${res.status}) : ${body.slice(0, 200)}`);
  }
  return res.json() as Promise<T>;
}

export type GoogleCalendarListEntry = { id: string; summary: string; primary?: boolean; accessRole: string; backgroundColor?: string };

export async function listGoogleCalendars(accessToken: string): Promise<GoogleCalendarListEntry[]> {
  const data = await googleFetch<{ items: GoogleCalendarListEntry[] }>("/users/me/calendarList", accessToken);
  return data.items ?? [];
}

export type GoogleFreeBusyResult = Record<string, { busy: { start: string; end: string }[] }>;

export async function queryGoogleFreeBusy(accessToken: string, calendarIds: string[], fromIso: string, toIso: string): Promise<GoogleFreeBusyResult> {
  const data = await googleFetch<{ calendars: GoogleFreeBusyResult }>("/freeBusy", accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: fromIso, timeMax: toIso, items: calendarIds.map((id) => ({ id })) }),
  });
  return data.calendars ?? {};
}

export type GoogleEvent = {
  id: string;
  status: string;
  summary?: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  htmlLink?: string;
  iCalUID?: string;
  etag?: string;
  updated?: string;
};

export async function listGoogleEvents(accessToken: string, calendarId: string, fromIso: string, toIso: string, syncToken?: string): Promise<{ events: GoogleEvent[]; nextSyncToken?: string }> {
  const params = new URLSearchParams(
    syncToken ? { syncToken } : { timeMin: fromIso, timeMax: toIso, singleEvents: "true", orderBy: "startTime" }
  );
  const data = await googleFetch<{ items: GoogleEvent[]; nextSyncToken?: string }>(`/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`, accessToken);
  return { events: data.items ?? [], nextSyncToken: data.nextSyncToken };
}
