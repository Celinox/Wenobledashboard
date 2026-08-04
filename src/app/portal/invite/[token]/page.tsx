import { createClient } from "@/lib/supabase/server";
import { AcceptInviteForm } from "./accept-invite-form";

function isExpired(expiresAt: string) {
  return new Date(expiresAt).getTime() < Date.now();
}

export default async function PortalInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: membership } = await supabase
    .from("client_project_portal_members")
    .select("invited_email, status, invite_expires_at, project:client_projects(name)")
    .eq("invite_token", token)
    .maybeSingle();

  const project = membership ? (Array.isArray(membership.project) ? membership.project[0] : membership.project) : null;
  const expired =
    !membership || membership.status !== "invited" || (membership.invite_expires_at && isExpired(membership.invite_expires_at));

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="font-heading text-xl font-bold text-foreground">Wenoble</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {expired ? "Invitation invalide" : `Rejoindre l'espace projet${project ? " « " + (project as { name: string }).name + " »" : ""}`}
          </p>
        </div>
        {expired ? (
          <p className="text-center text-sm text-muted-foreground">
            Cette invitation n&apos;est plus valide. Demande un nouveau lien à ton interlocuteur Wenoble.
          </p>
        ) : (
          <AcceptInviteForm token={token} email={membership!.invited_email} />
        )}
      </div>
    </div>
  );
}
