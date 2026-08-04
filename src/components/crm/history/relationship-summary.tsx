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
}: {
  emails: CommunicationEmail[];
  meetings: CommunicationMeeting[];
  nextAction: { title: string; dueDate: string | null } | null;
}) {
  const lastReceived = emails.find((e) => e.direction === "inbound");
  const lastSent = emails.find((e) => e.direction === "outbound");
  const lastMeeting = meetings[0];

  const allDates = [
    ...emails.map((e) => ({ label: "e-mail", date: e.sent_at })),
    ...meetings.map((m) => ({ label: "réunion Fireflies", date: m.meeting_date })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const lastInteraction = allDates[0];

  if (emails.length === 0 && meetings.length === 0 && !nextAction) return null;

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
  if (nextAction) {
    items.push({
      label: "Prochaine action",
      value: nextAction.dueDate
        ? `${nextAction.title} (${new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(nextAction.dueDate))})`
        : nextAction.title,
    });
  }

  return (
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
  );
}
