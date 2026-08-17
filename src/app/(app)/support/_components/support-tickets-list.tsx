import Link from "next/link";
import { TICKET_INTERNAL_STATUS_LABELS, TICKET_PRIORITY_INTERNAL_DOT_CLASS, TICKET_PRIORITY_INTERNAL_LABELS, type SupportTicket } from "@/lib/tickets/types";

function formatNumber(n: number) {
  return `WEN-${String(n).padStart(6, "0")}`;
}

function timeOpen(createdAt: string) {
  const days = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000);
  if (days === 0) return "Aujourd'hui";
  if (days === 1) return "1 jour";
  return `${days} jours`;
}

export function SupportTicketsList({ tickets }: { tickets: SupportTicket[] }) {
  if (tickets.length === 0) return <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aucun ticket.</p>;

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">ID</th>
            <th className="px-3 py-2 font-medium">Ticket</th>
            <th className="px-3 py-2 font-medium">Client</th>
            <th className="px-3 py-2 font-medium">Projet</th>
            <th className="px-3 py-2 font-medium">Responsable</th>
            <th className="px-3 py-2 font-medium">Priorité</th>
            <th className="px-3 py-2 font-medium">Statut</th>
            <th className="px-3 py-2 font-medium">Créé le</th>
            <th className="px-3 py-2 font-medium">Dernière activité</th>
            <th className="px-3 py-2 font-medium">Ouvert depuis</th>
          </tr>
        </thead>
        <tbody>
          {tickets.map((t) => (
            <tr key={t.id} className="border-b border-border last:border-0 hover:bg-surface-subtle">
              <td className="px-3 py-2 text-muted-foreground">
                <Link href={`/support/${t.id}`} className="hover:text-accent-orange">
                  {formatNumber(t.number)}
                </Link>
              </td>
              <td className="px-3 py-2 text-foreground">
                <Link href={`/support/${t.id}`} className="hover:text-accent-orange">
                  {t.subject}
                </Link>
              </td>
              <td className="px-3 py-2 text-muted-foreground">{t.company_name ?? "—"}</td>
              <td className="px-3 py-2 text-muted-foreground">{t.project_name ?? "—"}</td>
              <td className="px-3 py-2 text-muted-foreground">{t.assignee_name ?? "Non assigné"}</td>
              <td className="px-3 py-2 text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`size-1.5 shrink-0 rounded-full ${TICKET_PRIORITY_INTERNAL_DOT_CLASS[t.priority_internal]}`} />
                  {TICKET_PRIORITY_INTERNAL_LABELS[t.priority_internal]}
                </span>
              </td>
              <td className="px-3 py-2 text-muted-foreground">{TICKET_INTERNAL_STATUS_LABELS[t.internal_status]}</td>
              <td className="px-3 py-2 text-muted-foreground">{new Date(t.created_at).toLocaleDateString("fr-FR")}</td>
              <td className="px-3 py-2 text-muted-foreground">{new Date(t.updated_at).toLocaleDateString("fr-FR")}</td>
              <td className="px-3 py-2 text-muted-foreground">{timeOpen(t.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
