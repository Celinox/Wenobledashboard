"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { completeTask } from "@/lib/crm/server-actions/tasks";
import type { CommunicationEmail, CommunicationMeeting } from "@/lib/crm/types";

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days <= 0) return "aujourd'hui";
  if (days === 1) return "il y a 1 jour";
  return `il y a ${days} jours`;
}

export function RelationshipSummary({
  emails,
  meetings,
  nextAction,
  onNextActionCompleted,
}: {
  emails: CommunicationEmail[];
  meetings: CommunicationMeeting[];
  nextAction: { id: string; title: string; dueDate: string | null } | null;
  onNextActionCompleted?: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function handleComplete() {
    if (!nextAction) return;
    const fd = new FormData();
    fd.set("id", nextAction.id);
    startTransition(async () => {
      await completeTask(fd);
      router.refresh();
      onNextActionCompleted?.();
    });
  }
  const lastReceived = emails.find((e) => e.direction === "inbound");
  const lastSent = emails.find((e) => e.direction === "outbound");
  const lastMeeting = meetings[0];

  const allDates = [
    ...emails.map((e) => ({ label: "e-mail", date: e.sent_at })),
    ...meetings.map((m) => ({ label: "réunion Fireflies", date: m.meeting_date })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const lastInteraction = allDates[0];

  const items: { label: string; value: string }[] = [];

  if (lastInteraction) {
    items.push({
      label: "Dernière interaction",
      value: `${lastInteraction.label} · ${timeAgo(lastInteraction.date)}`,
    });
  }
  if (lastReceived) {
    items.push({ label: "Dernier e-mail reçu", value: timeAgo(lastReceived.sent_at) });
  }
  if (lastSent) {
    items.push({ label: "Dernier e-mail envoyé", value: timeAgo(lastSent.sent_at) });
  }
  if (lastMeeting) {
    items.push({ label: "Dernière réunion", value: timeAgo(lastMeeting.meeting_date) });
  }

  return (
    <div className="space-y-2">
      {/* Zone "prochaine action" (§17) : toujours visible, y compris quand
          il n'y en a pas — une affaire active sans relance planifiée doit
          être clairement signalée, pas silencieusement absente. */}
      <div
        className={`flex items-center justify-between gap-2 rounded-md p-3 ${
          nextAction ? "bg-accent-orange/10" : "bg-surface-subtle"
        }`}
      >
        <div>
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Prochaine action
          </p>
          {nextAction ? (
            <p className="text-sm font-medium">
              {nextAction.title}
              {nextAction.dueDate &&
                ` · ${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(nextAction.dueDate))}`}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Aucune relance planifiée</p>
          )}
        </div>
        {nextAction && (
          <Button size="sm" variant="outline" onClick={handleComplete} disabled={isPending}>
            Terminer
          </Button>
        )}
      </div>

      {items.length > 0 && (
        <div className="grid grid-cols-2 gap-2 rounded-md bg-surface-subtle p-3 sm:grid-cols-3">
          {items.slice(0, 5).map((item) => (
            <div key={item.label}>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                {item.label}
              </p>
              <p className="text-sm font-medium">{item.value}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
