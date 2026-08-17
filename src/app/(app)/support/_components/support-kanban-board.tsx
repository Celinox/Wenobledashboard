"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, useDroppable, useDraggable, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { toast } from "sonner";
import { updateTicketStatus } from "@/lib/tickets/actions";
import {
  TICKET_INTERNAL_STATUS_LABELS,
  TICKET_INTERNAL_STATUS_ORDER,
  TICKET_PRIORITY_INTERNAL_DOT_CLASS,
  TICKET_PRIORITY_INTERNAL_LABELS,
  type SupportTicket,
  type TicketInternalStatus,
} from "@/lib/tickets/types";

const KANBAN_STATUSES: TicketInternalStatus[] = TICKET_INTERNAL_STATUS_ORDER.filter((s) => s !== "ferme");

function formatNumber(n: number) {
  return `WEN-${String(n).padStart(6, "0")}`;
}

function TicketCard({ ticket }: { ticket: SupportTicket }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: ticket.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined;

  return (
    <div ref={setNodeRef} style={style} {...listeners} {...attributes} className={`rounded-lg border border-border bg-background p-2.5 ${isDragging ? "opacity-40" : ""}`}>
      <Link href={`/support/${ticket.id}`} className="block" onClick={(e) => isDragging && e.preventDefault()}>
        <div className="flex items-center gap-1.5">
          <span className={`size-1.5 shrink-0 rounded-full ${TICKET_PRIORITY_INTERNAL_DOT_CLASS[ticket.priority_internal]}`} title={TICKET_PRIORITY_INTERNAL_LABELS[ticket.priority_internal]} />
          <p className="truncate text-xs text-muted-foreground">{formatNumber(ticket.number)}</p>
        </div>
        <p className="mt-0.5 text-sm font-medium text-foreground">{ticket.subject}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">{ticket.company_name ?? "—"}</p>
        {ticket.assignee_name && <p className="mt-1 text-xs text-accent-orange">{ticket.assignee_name}</p>}
      </Link>
    </div>
  );
}

function KanbanColumn({ status, tickets }: { status: TicketInternalStatus; tickets: SupportTicket[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div ref={setNodeRef} className={`flex w-64 shrink-0 flex-col rounded-lg bg-surface-subtle ${isOver ? "ring-2 ring-accent-orange" : ""}`}>
      <div className="flex items-center justify-between px-3 py-2.5">
        <span className="text-sm font-semibold text-foreground">{TICKET_INTERNAL_STATUS_LABELS[status]}</span>
        <span className="text-xs text-muted-foreground">{tickets.length}</span>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
        {tickets.length === 0 ? <p className="px-1 py-4 text-center text-xs text-muted-foreground">Aucun ticket</p> : tickets.map((t) => <TicketCard key={t.id} ticket={t} />)}
      </div>
    </div>
  );
}

export function SupportKanbanBoard({ tickets }: { tickets: SupportTicket[] }) {
  const [byStatus, setByStatus] = useState(() => groupByStatus(tickets));
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const router = useRouter();
  // KeyboardSensor : sans lui, ce Kanban n'était déplaçable qu'à la souris
  // (faille d'accessibilité corrigée, cf. audit) — Tab pour focus une carte,
  // Espace pour la saisir, flèches pour la déplacer, Espace pour la déposer.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor));

  useEffect(() => setByStatus(groupByStatus(tickets)), [tickets]);

  function groupByStatus(list: SupportTicket[]) {
    const groups: Record<string, SupportTicket[]> = {};
    for (const s of KANBAN_STATUSES) groups[s] = [];
    for (const t of list) if (groups[t.internal_status]) groups[t.internal_status].push(t);
    return groups;
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveTicket(tickets.find((t) => t.id === event.active.id) ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    setActiveTicket(null);
    if (!over) return;
    const ticketId = String(active.id);
    const nextStatus = String(over.id) as TicketInternalStatus;
    const ticket = tickets.find((t) => t.id === ticketId);
    if (!ticket || ticket.internal_status === nextStatus || !KANBAN_STATUSES.includes(nextStatus)) return;

    setByStatus((prev) => {
      const next = { ...prev };
      next[ticket.internal_status] = next[ticket.internal_status].filter((t) => t.id !== ticketId);
      next[nextStatus] = [{ ...ticket, internal_status: nextStatus }, ...next[nextStatus]];
      return next;
    });

    const fd = new FormData();
    fd.set("ticketId", ticketId);
    fd.set("status", nextStatus);
    updateTicketStatus(fd).then((result) => {
      if ("error" in result) {
        toast.error(result.error);
        setByStatus(groupByStatus(tickets));
        return;
      }
      router.refresh();
    });
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex flex-1 gap-3 overflow-x-auto pb-2">
        {KANBAN_STATUSES.map((status) => (
          <KanbanColumn key={status} status={status} tickets={byStatus[status] ?? []} />
        ))}
      </div>
      <DragOverlay>{activeTicket && <TicketCard ticket={activeTicket} />}</DragOverlay>
    </DndContext>
  );
}
