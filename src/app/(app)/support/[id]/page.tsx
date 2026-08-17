import { notFound } from "next/navigation";
import { requireTicketWorkspaceAccess } from "@/lib/tickets/permissions";
import { getTicketById, getTicketMessages, getTicketStatusHistory, getWorkspaceMembersForAssignment } from "@/lib/tickets/queries";
import { TICKET_TYPE_LABELS } from "@/lib/tickets/types";
import { TicketMetaPanel } from "../_components/ticket-meta-panel";
import { InternalReplyForm } from "../_components/internal-reply-form";
import { AttachmentDownloadButton } from "@/components/tickets/attachment-download-button";

function formatNumber(n: number) {
  return `WEN-${String(n).padStart(6, "0")}`;
}

export default async function SupportTicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, workspace, user } = await requireTicketWorkspaceAccess();

  const ticket = await getTicketById(supabase, id, { kind: "internal", userId: user.id, workspaceId: workspace.id });
  if (!ticket || ticket.workspace_id !== workspace.id) notFound();

  const [messages, history, members] = await Promise.all([
    getTicketMessages(supabase, id, { kind: "internal", userId: user.id, workspaceId: workspace.id }),
    getTicketStatusHistory(supabase, id),
    getWorkspaceMembersForAssignment(supabase, workspace.id),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <div>
        <p className="text-xs text-muted-foreground">
          {formatNumber(ticket.number)} · {TICKET_TYPE_LABELS[ticket.type]}
        </p>
        <h1 className="font-heading text-lg font-semibold text-foreground">{ticket.subject}</h1>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg border p-3 ${
                m.message_type === "internal_note" ? "border-warning/50 bg-warning/5" : m.author_type === "portal_user" ? "border-accent-orange/30 bg-accent-orange/5" : "border-border"
              }`}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5 font-medium text-foreground">
                  {m.author_name}
                  {m.message_type === "internal_note" && <span className="rounded-full bg-warning/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-warning">Interne</span>}
                </span>
                <span>{new Date(m.created_at).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
              </div>
              <p className="mt-1.5 whitespace-pre-wrap text-sm text-foreground">{m.body}</p>
              {m.attachments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {m.attachments.map((a) => (
                    <AttachmentDownloadButton key={a.id} attachmentId={a.id} fileName={a.file_name} />
                  ))}
                </div>
              )}
            </div>
          ))}

          <InternalReplyForm ticketId={ticket.id} />

          {history.length > 0 && (
            <details className="rounded-lg border border-border p-3 text-sm">
              <summary className="cursor-pointer font-medium text-foreground">Historique complet ({history.length})</summary>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {history.map((h) => (
                  <li key={h.id}>
                    {new Date(h.created_at).toLocaleString("fr-FR")} — {h.changed_by_name ?? "—"} : {h.field} {h.old_value ?? "—"} → {h.new_value ?? "—"}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <TicketMetaPanel ticket={ticket} members={members} />
      </div>
    </div>
  );
}
