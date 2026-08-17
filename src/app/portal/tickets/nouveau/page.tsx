import { requirePortalSession } from "@/lib/portal/session";
import { getPortalTicketContext } from "@/lib/tickets/queries";
import { PortalHeader } from "../../_components/portal-header";
import { NewTicketForm } from "../_components/new-ticket-form";

export default async function NewTicketPage() {
  const { supabase, portalUser } = await requirePortalSession();
  const context = await getPortalTicketContext(supabase, portalUser.id);
  const userName = [portalUser.first_name, portalUser.last_name].filter(Boolean).join(" ") || portalUser.email;

  return (
    <div>
      <PortalHeader userName={userName} />
      <main className="mx-auto max-w-2xl space-y-4 p-6">
        <div>
          <h1 className="font-heading text-lg font-semibold text-foreground">Envoyer une demande</h1>
          <p className="text-sm text-muted-foreground">Expliquez votre demande — l&apos;équipe Wenoble reçoit tout immédiatement.</p>
        </div>
        <NewTicketForm projects={context.projects} />
      </main>
    </div>
  );
}
