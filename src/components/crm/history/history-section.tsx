"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, RotateCcw, Maximize2, Trash2, Mail } from "lucide-react";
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
import type {
  Activity,
  Comment,
  CommunicationEmail,
  CommunicationMeeting,
  Note,
} from "@/lib/crm/types";
import { RelationshipSummary } from "./relationship-summary";
import { TimelineItemEmail } from "./timeline-item-email";
import { TimelineItemMeeting } from "./timeline-item-meeting";
import { describeActivity, formatDateTime, initials } from "../activity-feed";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { getNotePreviewText } from "@/lib/crm/rich-text";
import { NoteDialog } from "../note-dialog";
import { deleteComment } from "@/lib/crm/server-actions/comments";
import { EmailComposeDialog } from "./email-compose-dialog";
import type { TemplateVariableContext } from "@/lib/email/templates";

type Filter = "all" | "email" | "fireflies" | "activity" | "note" | "comment";

const PAGE_SIZE = 10;

export function HistorySection({
  prospectId,
  prospectEmail,
  templateContext,
  deals,
  currentDealId,
  activities,
  notes = [],
  comments = [],
  nextAction,
  reloadSignal,
  onEntityChanged,
}: {
  // Optionnel : une affaire sans prospect lié a quand même des notes,
  // commentaires et activités — seuls les e-mails/réunions Fireflies (liés
  // au prospect) sont alors indisponibles.
  prospectId?: string;
  // Adresse principale du prospect, pré-remplie dans le composeur (§14) —
  // reste modifiable par l'utilisateur.
  prospectEmail?: string | null;
  // Données déjà connues du parent pour résoudre les variables de modèle
  // ({{affaire}}, {{montant}}, {{responsable}}...) sans requête supplémentaire.
  templateContext?: TemplateVariableContext;
  deals: { id: string; name: string }[];
  currentDealId?: string;
  activities: Activity[];
  notes?: Note[];
  comments?: Comment[];
  nextAction?: { id: string; title: string; dueDate: string | null } | null;
  // Incrémenté par le parent après une synchronisation Fireflies en
  // arrière-plan qui a réellement changé quelque chose — recharge la
  // timeline sans que l'utilisateur ait besoin de rouvrir la fiche.
  reloadSignal?: number;
  // Appelé après une mutation faite depuis la timeline (suppression d'un
  // commentaire, édition d'une note dans la grande pop-up) pour que le
  // parent resynchronise ses propres notes/commentaires/activités.
  onEntityChanged?: () => void;
}) {
  const [showCompose, setShowCompose] = useState(false);
  const router = useRouter();
  const [loading, setLoading] = useState(!!prospectId);
  const [error, setError] = useState(false);
  const [emails, setEmails] = useState<CommunicationEmail[]>([]);
  const [meetings, setMeetings] = useState<CommunicationMeeting[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"prospect" | "deal">(currentDealId ? "deal" : "prospect");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [openNote, setOpenNote] = useState<Note | null>(null);
  const hasLoadedOnce = useRef(false);

  function load() {
    if (!prospectId) return;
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
    | { kind: "activity"; date: string; activity: Activity }
    | { kind: "note"; date: string; note: Note }
    | { kind: "comment"; date: string; comment: Comment };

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

    if (filter === "all" || filter === "note") {
      for (const note of notes) {
        if (matchesSearch([getNotePreviewText(note.content)])) {
          out.push({ kind: "note", date: note.created_at, note });
        }
      }
    }

    if (filter === "all" || filter === "comment") {
      for (const comment of comments) {
        if (matchesSearch([comment.content])) {
          out.push({ kind: "comment", date: comment.created_at, comment });
        }
      }
    }

    return out.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [emailThreads, scopedMeetings, activities, notes, comments, filter, searchLower]);

  const visibleEntries = entries.slice(0, visibleCount);

  function handleDeleteComment(id: string) {
    const fd = new FormData();
    fd.set("id", id);
    deleteComment(fd).then(() => {
      router.refresh();
      onEntityChanged?.();
    });
  }

  return (
    <div className="space-y-4">
      <RelationshipSummary
        emails={scopedEmails}
        meetings={scopedMeetings}
        nextAction={nextAction ?? null}
        onNextActionCompleted={onEntityChanged}
      />

      {currentDealId && prospectId && (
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
            Historique complet
          </button>
        </div>
      )}

      {prospectId && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setShowCompose(true)}>
            <Mail className="size-3.5" /> Nouveau mail
          </Button>
        </div>
      )}

      <div className="space-y-2">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <TabsList>
            <TabsTrigger value="all">Tout</TabsTrigger>
            {prospectId && <TabsTrigger value="email">E-mails</TabsTrigger>}
            {prospectId && <TabsTrigger value="fireflies">Fireflies</TabsTrigger>}
            <TabsTrigger value="activity">Activité</TabsTrigger>
            <TabsTrigger value="note">Notes</TabsTrigger>
            <TabsTrigger value="comment">Commentaires</TabsTrigger>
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
            title="Aucun élément pour l'instant."
            description="Notes, activités, e-mails et réunions apparaîtront ici."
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
            if (entry.kind === "note") {
              const authorName =
                entry.note.author?.full_name || entry.note.author?.email || "Quelqu'un";
              return (
                <button
                  key={`note-${entry.note.id}`}
                  type="button"
                  onClick={() => setOpenNote(entry.note)}
                  className={`flex w-full items-start gap-2.5 rounded-md border px-3 py-2.5 text-left text-sm ${
                    entry.note.pinned ? "border-accent-orange/40 bg-accent-orange/5" : "border-border"
                  }`}
                >
                  <Avatar className="mt-0.5 size-6 shrink-0">
                    <AvatarFallback className="bg-surface-subtle text-[10px] text-foreground">
                      {initials(authorName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{authorName}</span> a ajouté une
                      note · {formatDateTime(entry.note.created_at)}
                    </p>
                    <p className="line-clamp-2 leading-relaxed">
                      {getNotePreviewText(entry.note.content)}
                    </p>
                  </div>
                  <Maximize2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                </button>
              );
            }
            if (entry.kind === "comment") {
              const authorName =
                entry.comment.author?.full_name || entry.comment.author?.email || "Quelqu'un";
              return (
                <div
                  key={`comment-${entry.comment.id}`}
                  className="flex items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-sm"
                >
                  <Avatar className="mt-0.5 size-6 shrink-0">
                    <AvatarFallback className="bg-accent-purple text-[10px] text-white">
                      {initials(authorName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{authorName}</span> a commenté ·{" "}
                      {formatDateTime(entry.comment.created_at)}
                    </p>
                    <p className="leading-relaxed whitespace-pre-wrap">{entry.comment.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteComment(entry.comment.id)}
                    className="mt-0.5 shrink-0 text-muted-foreground hover:text-destructive"
                    title="Supprimer"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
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

      <NoteDialog
        note={openNote}
        open={openNote !== null}
        onOpenChange={(open) => !open && setOpenNote(null)}
        onChanged={onEntityChanged}
      />

      {prospectId && (
        <EmailComposeDialog
          open={showCompose}
          onOpenChange={setShowCompose}
          prospectId={prospectId}
          dealId={scope === "deal" ? currentDealId : null}
          defaultTo={prospectEmail ? [prospectEmail] : []}
          templateContext={templateContext}
          onSent={load}
        />
      )}
    </div>
  );
}
