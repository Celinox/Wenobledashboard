"use client";

import { useState } from "react";
import { Video, FileText, ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { CommunicationMeeting } from "@/lib/crm/types";
import { formatDateTime } from "../activity-feed";
import { AssociateDealControl } from "./associate-deal-control";

function formatDuration(minutes: number | null) {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60 ? minutes % 60 : ""}`.trim();
}

export function TimelineItemMeeting({
  meeting,
  deals,
  onAssociated,
}: {
  meeting: CommunicationMeeting;
  deals: { id: string; name: string }[];
  onAssociated?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const duration = formatDuration(meeting.duration_minutes);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-start gap-2.5 rounded-md border border-border px-3 py-2.5 text-left text-sm hover:bg-surface-subtle/60"
      >
        <Video className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">{meeting.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {formatDateTime(meeting.meeting_date)}
            </span>
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {meeting.participants.map((p) => p.name).join(", ")}
          </p>
          {meeting.summary && (
            <p className="truncate text-xs text-muted-foreground">{meeting.summary}</p>
          )}
          <div className="mt-1 flex items-center gap-1.5">
            <Badge variant="secondary" className="text-[10px]">
              Fireflies
            </Badge>
            {duration && (
              <Badge variant="secondary" className="text-[10px]">
                {duration}
              </Badge>
            )}
            {meeting.action_items.length > 0 && (
              <Badge variant="secondary" className="text-[10px]">
                {meeting.action_items.length} action
                {meeting.action_items.length > 1 ? "s" : ""}
              </Badge>
            )}
          </div>
        </div>
      </button>

      {/* Ce composant s'ouvre toujours depuis une fiche Prospect/Affaire déjà
          affichée dans son propre Sheet — deux Sheet modaux empilés (chacun
          avec son propre verrouillage de scroll/focus) pouvaient laisser la
          page entière bloquée après fermeture (bug réel : sélectionner une
          affaire dans AssociateDealControl, ou fermer cette fiche, ne
          répondait plus). `modal={false}` désactive le verrouillage global
          pour ce niveau imbriqué — le Sheet parent reste modal normalement. */}
      <Sheet open={open} onOpenChange={setOpen} modal={false}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>{meeting.title}</SheetTitle>
            <p className="text-sm text-muted-foreground">
              {formatDateTime(meeting.meeting_date)}
              {duration && ` · ${duration}`}
              {meeting.organizer_name && ` · Organisé par ${meeting.organizer_name}`}
            </p>
          </SheetHeader>

          <div className="space-y-4 px-4 pb-6">
            <AssociateDealControl
              kind="meeting"
              id={meeting.id}
              deals={deals}
              currentDealId={meeting.deal_id}
              associationStatus={meeting.deal_association_status}
              onAssociated={onAssociated}
            />

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Participants
              </p>
              <p className="text-sm">{meeting.participants.map((p) => p.name).join(", ")}</p>
            </div>

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Résumé
              </p>
              {meeting.summary ? (
                <p className="text-sm">{meeting.summary}</p>
              ) : (
                <p className="text-sm italic text-muted-foreground">Résumé en cours de génération</p>
              )}
            </div>

            {meeting.key_points.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Points importants
                </p>
                <ul className="list-inside list-disc text-sm">
                  {meeting.key_points.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}

            {meeting.decisions.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Décisions
                </p>
                <ul className="list-inside list-disc text-sm">
                  {meeting.decisions.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            {meeting.action_items.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Actions
                </p>
                <ul className="space-y-1 text-sm">
                  {meeting.action_items.map((a, i) => (
                    <li key={i} className="flex items-center justify-between rounded-md border border-border px-2 py-1.5">
                      <span>{a.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {a.assignee}
                        {a.dueDate &&
                          ` · ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(a.dueDate))}`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Transcription
              </p>
              {meeting.transcript_url ? (
                <a
                  href={meeting.transcript_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm text-accent-purple hover:underline"
                >
                  <FileText className="size-3.5" />
                  Ouvrir dans Fireflies
                  <ExternalLink className="size-3" />
                </a>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Disponible après connexion de Fireflies.
                </p>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
