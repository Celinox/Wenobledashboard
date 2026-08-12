import Link from "next/link";
import { requireEmailManager } from "@/lib/email/permissions";
import { getEmailDomains, getEmailProviderConnection, getEmailSendersForDomain } from "@/lib/email/queries";
import { EmailSettingsView } from "./_components/email-settings-view";

export default async function ParametresEmailPage() {
  const { supabase, workspace } = await requireEmailManager();

  const [connection, domains] = await Promise.all([
    getEmailProviderConnection(supabase, workspace.id),
    getEmailDomains(supabase, workspace.id),
  ]);

  const sendersByDomain = Object.fromEntries(
    await Promise.all(domains.map(async (d) => [d.id, await getEmailSendersForDomain(supabase, d.id)] as const))
  );

  return (
    <div className="space-y-4 p-8">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-lg font-semibold">E-mail</h1>
          <p className="text-sm text-muted-foreground">
            Configure ton domaine pour envoyer et recevoir des e-mails depuis Wenoble. Le DNS authentifie le
            domaine — il ne donne pas accès au contenu d&apos;une boîte, qui reste une adresse d&apos;envoi distincte.
          </p>
        </div>
        <Link href="/parametres/email/modeles" className="shrink-0 text-sm text-accent-orange hover:underline">
          Modèles d&apos;e-mails
        </Link>
      </div>

      <EmailSettingsView connection={connection} domains={domains} sendersByDomain={sendersByDomain} />
    </div>
  );
}
