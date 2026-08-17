import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePortalSession } from "@/lib/portal/session";
import { listPortalTickets } from "@/lib/tickets/queries";
import { ticketClientStatus, TICKET_CLIENT_STATUS_LABELS } from "@/lib/tickets/types";
import { PortalHeader } from "../_components/portal-header";
import { Button } from "@/components/ui/button";

function formatNumber(n: number) {
  return `WEN-${String(n).padStart(6, "0")}`;
}

export default async function PortalTicketsPage() {
  const { supabase, portalUser } = await requirePortalSession();
  const tickets = await listPortalTickets(supabase, portalUser.id);
  const userName = [portalUser.first_name, portalUser.last_name].filter(Boolean).join(" ") || portalUser.email;

  const open = tickets.filter((t) => ["recu", "en_cours"].includes(ticketClientStatus(t.internal_status)));
  const waiting = tickets.filter((t) => ticketClientStatus(t.internal_status) === "en_attente_de_votre_retour");
  const resolved = tickets.filter((t) => ticketClientStatus(t.internal_status) === "resolu");

  return (
    <div>
      <PortalHeader userName={userName} />
      <main className="mx-auto max-w-2xl space-y-6 p-6">
        <div className="flex items-center justify-between">
          <h1 className="font-heading text-lg font-semibold text-foreground">Mes tickets</h1>
          <Link href="/portal/tickets/nouveau">
            <Button size="sm">
              <Plus className="size-4" /> Envoyer une demande
            </Button>
          </Link>
        </div>

        {tickets.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center">
            <p className="font-medium text-foreground">Aucun ticket</p>
            <p className="mt-1 text-sm text-muted-foreground">Vous n&apos;avez aucune demande en cours.</p>
            <p className="mt-1 text-sm text-muted-foreground">Besoin de quelque chose ? Envoyez une demande à l&apos;équipe Wenoble.</p>
            <Link href="/portal/tickets/nouveau" className="mt-4 inline-block">
              <Button size="sm">
                <Plus className="size-4" /> Envoyer une demande
              </Button>
            </Link>
          </div>
        ) : (
          <>
            <TicketSection title="Ouverts" tickets={open} />
            <TicketSection title="En attente" tickets={waiting} />
            <TicketSection title="Résolus" tickets={resolved} />
          </>
        )}
      </main>
    </div>
  );
}

function TicketSection({ title, tickets }: { title: string; tickets: Awaited<ReturnType<typeof listPortalTickets>> }) {
  if (tickets.length === 0) return null;
  return (
    <div>
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title} · {tickets.length}
      </h2>
      <div className="space-y-2">
        {tickets.map((t) => (
          <Link key={t.id} href={`/portal/tickets/${t.id}`} className="block rounded-lg border border-border p-4 transition-colors hover:bg-muted">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium text-foreground">{t.subject}</p>
              <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">{TICKET_CLIENT_STATUS_LABELS[ticketClientStatus(t.internal_status)]}</span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{formatNumber(t.number)}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
