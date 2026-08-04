import { redirect } from "next/navigation";
import Link from "next/link";
import { requirePortalSession } from "@/lib/portal/session";
import { getPortalProjectsForUser } from "@/lib/portal/portal-queries";
import { PortalHeader } from "./_components/portal-header";

export default async function PortalHomePage() {
  const { supabase, portalUser } = await requirePortalSession();
  const projects = await getPortalProjectsForUser(supabase, portalUser.id);

  if (projects.length === 1) redirect(`/portal/projects/${projects[0].id}`);

  const userName = [portalUser.first_name, portalUser.last_name].filter(Boolean).join(" ") || portalUser.email;

  return (
    <div>
      <PortalHeader userName={userName} />
      <main className="mx-auto max-w-2xl space-y-3 p-6">
        <h1 className="font-heading text-lg font-semibold text-foreground">Vos projets</h1>
        {projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun projet ne t&apos;est encore accessible.</p>
        ) : (
          projects.map((p) => (
            <Link
              key={p.id}
              href={`/portal/projects/${p.id}`}
              className="block rounded-lg border border-border p-4 transition-colors hover:bg-muted"
            >
              <p className="font-medium text-foreground">{p.portal_title || p.name}</p>
              {p.client_company && <p className="text-sm text-muted-foreground">{p.client_company}</p>}
            </Link>
          ))
        )}
      </main>
    </div>
  );
}
