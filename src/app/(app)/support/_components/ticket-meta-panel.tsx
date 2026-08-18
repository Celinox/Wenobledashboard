"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { assignTicket, updateTicketPriority, updateTicketStatus } from "@/lib/tickets/actions";
import { TICKET_INTERNAL_STATUS_LABELS, TICKET_INTERNAL_STATUS_ORDER, TICKET_PRIORITY_INTERNAL_LABELS, type SupportTicket, type TicketInternalStatus, type TicketPriorityInternal } from "@/lib/tickets/types";

const PRIORITIES: TicketPriorityInternal[] = ["faible", "normale", "haute", "urgente"];

export function TicketMetaPanel({ ticket, members }: { ticket: SupportTicket; members: { id: string; full_name: string | null }[] }) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function handleAssign(userId: string) {
    const fd = new FormData();
    fd.set("ticketId", ticket.id);
    fd.set("assigneeUserId", userId);
    startTransition(async () => {
      const result = await assignTicket(fd);
      if ("error" in result) toast.error(result.error);
      else router.refresh();
    });
  }

  function handleStatus(status: TicketInternalStatus) {
    const fd = new FormData();
    fd.set("ticketId", ticket.id);
    fd.set("status", status);
    startTransition(async () => {
      const result = await updateTicketStatus(fd);
      if ("error" in result) toast.error(result.error);
      else router.refresh();
    });
  }

  function handlePriority(priority: TicketPriorityInternal) {
    const fd = new FormData();
    fd.set("ticketId", ticket.id);
    fd.set("priorityInternal", priority);
    startTransition(async () => {
      const result = await updateTicketPriority(fd);
      if ("error" in result) toast.error(result.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-4 rounded-lg border border-border p-4">
      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Statut</label>
        <select className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm" value={ticket.internal_status} disabled={isPending} onChange={(e) => handleStatus(e.target.value as TicketInternalStatus)}>
          {TICKET_INTERNAL_STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {TICKET_INTERNAL_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Priorité interne</label>
        <select className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm" value={ticket.priority_internal} disabled={isPending} onChange={(e) => handlePriority(e.target.value as TicketPriorityInternal)}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {TICKET_PRIORITY_INTERNAL_LABELS[p]}
            </option>
          ))}
        </select>
        {ticket.priority_client && <p className="mt-1 text-xs text-muted-foreground">Ressenti client : {ticket.priority_client}</p>}
      </div>

      <div>
        <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Responsable</label>
        <select className="mt-1 h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm" value={ticket.assignee_user_id ?? ""} disabled={isPending} onChange={(e) => handleAssign(e.target.value)}>
          <option value="">Non assigné</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.full_name ?? "—"}
            </option>
          ))}
        </select>
      </div>

      <dl className="space-y-1.5 border-t border-border pt-3 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Client</dt>
          <dd className="text-foreground">{ticket.company_name ?? "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Projet</dt>
          <dd className="text-foreground">
            {ticket.client_project_id ? (
              <Link href={`/projets-clients/projets/${ticket.client_project_id}`} className="hover:underline">
                {ticket.project_name ?? "Ouvrir le projet"}
              </Link>
            ) : (
              (ticket.project_name ?? "—")
            )}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Demandeur</dt>
          <dd className="text-foreground">{ticket.requester_name ?? "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Créé le</dt>
          <dd className="text-foreground">{new Date(ticket.created_at).toLocaleDateString("fr-FR")}</dd>
        </div>
      </dl>
    </div>
  );
}
