import { notFound } from "next/navigation";
import { requirePortalSession } from "@/lib/portal/session";
import { getTicketById, getTicketMessages } from "@/lib/tickets/queries";
import { ticketClientStatus, TICKET_CLIENT_STATUS_LABELS, TICKET_CLIENT_STATUS_ORDER, TICKET_TYPE_LABELS } from "@/lib/tickets/types";
import { PortalHeader } from "../../_components/portal-header";
import { ReplyForm } from "../_components/reply-form";
import { AttachmentDownloadButton } from "@/components/tickets/attachment-download-button";

function formatNumber(n: number) {
  return `WEN-${String(n).padStart(6, "0")}`;
}

export default async function PortalTicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, portalUser } = await requirePortalSession();
  const ticket = await getTicketById(supabase, id, { kind: "portal", portalUserId: portalUser.id });
  if (!ticket) notFound();

  const messages = await getTicketMessages(supabase, id, { kind: "portal", portalUserId: portalUser.id });
  const userName = [portalUser.first_name, portalUser.last_name].filter(Boolean).join(" ") || portalUser.email;
  const clientStatus = ticketClientStatus(ticket.internal_status);
  const currentStepIndex = TICKET_CLIENT_STATUS_ORDER.indexOf(clientStatus);

  return (
    <div>
      <PortalHeader userName={userName} />
      <main className="mx-auto max-w-2xl space-y-6 p-6">
        <div>
          <p className="text-xs text-muted-foreground">{formatNumber(ticket.number)}</p>
          <h1 className="font-heading text-lg font-semibold text-foreground">{ticket.subject}</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">{TICKET_TYPE_LABELS[ticket.type]}</p>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            {TICKET_CLIENT_STATUS_ORDER.map((s, i) => (
              <span key={s} className={i <= currentStepIndex ? "font-medium text-accent-orange" : ""}>
                {TICKET_CLIENT_STATUS_LABELS[s]}
              </span>
            ))}
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-surface-subtle">
            <div
              className="h-1.5 rounded-full bg-accent-orange transition-all"
              style={{ width: `${((currentStepIndex + 1) / TICKET_CLIENT_STATUS_ORDER.length) * 100}%` }}
            />
          </div>
        </div>

        <div className="space-y-3">
          {messages.map((m) => (
            <div key={m.id} className={`rounded-lg border p-3 ${m.author_type === "portal_user" ? "border-accent-orange/30 bg-accent-orange/5" : "border-border"}`}>
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{m.author_type === "portal_user" ? "Vous" : m.author_name}</span>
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
        </div>

        <ReplyForm ticketId={ticket.id} />
      </main>
    </div>
  );
}
