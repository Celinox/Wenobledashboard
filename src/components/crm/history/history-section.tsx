"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, RotateCcw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { EmptyState } from "@/components/crm/empty-state";
import { History as HistoryIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getEmailsForProspect, getMeetingsForProspect } from "@/lib/crm/queries";
import type { Activity, CommunicationEmail, CommunicationMeeting } from "@/lib/crm/types";
import { RelationshipSummary } from "./relationship-summary";
import { TimelineItemEmail } from "./timeline-item-email";
import { TimelineItemMeeting } from "./timeline-item-meeting";
import { describeActivity, formatDateTime, initials } from "../activity-feed";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";

type Filter = "all" | "email" | "fireflies" | "activity";

const PAGE_SIZE = 10;

export function HistorySection({
  prospectId,
  deals,
  currentDealId,
  activities,
  nextAction,
  reloadSignal,
}: {
  prospectId: string;
  deals: { id: string; name: string }[];
  currentDealId?: string;
  activities: Activity[];
  nextAction?: { title: string; dueDate: string | null } | null;
  // Incrémenté par le parent après une synchronisation Fireflies en
  // arrière-plan qui a réellement changé quelque chose — recharge la
  // timeline sans que l'utilisateur ait besoin de rouvrir la fiche.
  reloadSignal?: number;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [emails, setEmails] = useState<CommunicationEmail[]>([]);
  const [meetings, setMeetings] = useState<CommunicationMeeting[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"prospect" | "deal">(currentDealId ? "deal" : "prospect");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const hasLoadedOnce = useRef(false);

  function load() {
    // Un rechargement déclenché par `reloadSignal` (synchro Fireflies en
    // arrière-plan) ne doit pas remplacer les données déjà visibles par un
    // état de chargement — seul le tout premier chargement l'affiche.
    if (!hasLoadedOnce.current) setLoading(true);
    setError(false);
    const supabase = createClient();
    Promise.all([
      getEmailsForProspect(supabase, prospectId),
      getMeetingsForProspect(supabase, prospectId),
    ])
      .then(([e, m]) => {
        setEmails(e);
        setMeetings(m);
        setLoading(false);
        hasLoadedOnce.current = true;
      })
      .catch(() => {
        setLoading(false);
        setError(true);
      });
  }

  useEffect(() => {
    hasLoadedOnce.current = false;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prospectId]);

  useEffect(() => {
    if (reloadSignal) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadSignal]);

  const scopedEmails = useMemo(
    () => (scope === "deal" && currentDealId ? emails.filter((e) => e.deal_id === currentDealId) : emails),
    [emails, scope, currentDealId]
  );
  const scopedMeetings = useMemo(
    () =>
      scope === "deal" && currentDealId
        ? meetings.filter((m) => m.deal_id === currentDealId)
        : meetings,
    [meetings, scope, currentDealId]
  );

  const emailThreads = useMemo(() => {
    const byThread = new Map<string, CommunicationEmail[]>();
    for (const email of scopedEmails) {
      const key = email.thread_id || email.id;
      if (!byThread.has(key)) byThread.set(key, []);
      byThread.get(key)!.push(email);
    }
    return Array.from(byThread.values()).map((thread) =>
      [...thread].sort((a, b) => new Date(a.sent_at).getTime() - new Date(b.sent_at).getTime())
    );
  }, [scopedEmails]);

  const searchLower = search.trim().toLowerCase();

  function matchesSearch(haystacks: (string | null | undefined)[]) {
    if (!searchLower) return true;
    return haystacks.some((h) => h?.toLowerCase().includes(searchLower));
  }

  type Entry =
    | { kind: "email"; date: string; thread: CommunicationEmail[] }
    | { kind: "meeting"; date: string; meeting: CommunicationMeeting }
    | { kind: "activity"; date: string; activity: Activity };

  const entries: Entry[] = useMemo(() => {
    const out: Entry[] = [];

    if (filter === "all" || filter === "email") {
      for (const thread of emailThreads) {
        const latest = thread[thread.length - 1];
        if (
          matchesSearch([
            latest.subject,
            latest.preview,
            latest.from_name,
            latest.from_address,
            ...thread.flatMap((t) => t.to_addresses),
          ])
        ) {
          out.push({ kind: "email", date: latest.sent_at, thread });
        }
      }
    }

    if (filter === "all" || filter === "fireflies") {
      for (const meeting of scopedMeetings) {
        if (matchesSearch([meeting.title, meeting.summary, ...meeting.participants.map((p) => p.name)])) {
          out.push({ kind: "meeting", date: meeting.meeting_date, meeting });
        }
      }
    }

    if (filter === "all" || filter === "activity") {
      for (const activity of activities) {
        if (matchesSearch([describeActivity(activity)])) {
          out.push({ kind: "activity", date: activity.created_at, activity });
        }
      }
    }

    return out.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [emailThreads, scopedMeetings, activities, filter, searchLower]);

  const visibleEntries = entries.slice(0, visibleCount);

  return (
    <div className="space-y-4">
      <RelationshipSummary emails={scopedEmails} meetings={scopedMeetings} nextAction={nextAction ?? null} />

      {currentDealId && (
        <div className="flex items-center gap-1 rounded-md bg-surface-subtle p-1 text-sm">
          <button
            type="button"
            onClick={() => setScope("deal")}
            className={`flex-1 rounded px-2 py-1 ${scope === "deal" ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
          >
            Cette affaire
          </button>
          <button
            type="button"
            onClick={() => setScope("prospect")}
            className={`flex-1 rounded px-2 py-1 ${scope === "prospect" ? "bg-background font-medium shadow-sm" : "text-muted-foreground"}`}
          >
            Tout le prospect
          </button>
        </div>
      )}

      <div className="space-y-2">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList>
            <TabsTrigger value="all">Tout</TabsTrigger>
            <TabsTrigger value="email">E-mails</TabsTrigger>
            <TabsTrigger value="fireflies">Fireflies</TabsTrigger>
            <TabsTrigger value="activity">Activité CRM</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Rechercher dans l'historique..."
            className="pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Chargement de l'historique...</p>
      ) : error ? (
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-8 text-center">
          <p className="text-sm text-muted-foreground">
            Impossible de charger l&apos;historique pour le moment.
          </p>
          <Button variant="outline" size="sm" onClick={load}>
            <RotateCcw className="size-3.5" />
            Réessayer
          </Button>
        </div>
      ) : entries.length === 0 ? (
        search.trim() ? (
          <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-8 text-center">
            <p className="text-sm text-muted-foreground">
              Aucun élément ne correspond à cette recherche.
            </p>
            <Button variant="ghost" size="sm" onClick={() => setSearch("")}>
              Réinitialiser la recherche
            </Button>
          </div>
        ) : (
          <EmptyState
            icon={HistoryIcon}
            title="Aucun échange enregistré pour ce prospect."
            description="Les e-mails et réunions apparaîtront ici après la connexion de vos outils."
          />
        )
      ) : (
        <div className="space-y-2">
          {visibleEntries.map((entry) => {
            if (entry.kind === "email") {
              return (
                <TimelineItemEmail
                  key={`email-${entry.thread[0].id}`}
                  thread={entry.thread}
                  deals={deals}
                  onAssociated={load}
                />
              );
            }
            if (entry.kind === "meeting") {
              return (
                <TimelineItemMeeting
                  key={`meeting-${entry.meeting.id}`}
                  meeting={entry.meeting}
                  deals={deals}
                  onAssociated={load}
                />
              );
            }
            const actorName =
              entry.activity.actor?.full_name || entry.activity.actor?.email || "Quelqu'un";
            return (
              <div
                key={`activity-${entry.activity.id}`}
                className="flex items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-sm"
              >
                <Avatar className="mt-0.5 size-6 shrink-0">
                  <AvatarFallback className="bg-surface-subtle text-[10px] text-foreground">
                    {initials(actorName)}
                  </AvatarFallback>
                </Avatar>
                <p className="leading-relaxed">
                  <span className="font-medium">{actorName}</span>{" "}
                  <span className="text-muted-foreground">{describeActivity(entry.activity)}</span>{" "}
                  <span className="text-xs text-muted-foreground">
                    · {formatDateTime(entry.activity.created_at)}
                  </span>
                </p>
              </div>
            );
          })}

          {entries.length > visibleCount && (
            <div className="flex justify-center pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              >
                Charger les échanges plus anciens
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
