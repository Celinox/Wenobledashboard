import { Suspense } from "react";
import { requireActiveWorkspace } from "@/lib/workspace/session";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { GlobalSearch } from "@/components/search/global-search";
import { TimerBarLoader } from "@/components/productivity/timer-bar-loader";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, user, workspace, memberships } = await requireActiveWorkspace();

  // Le timer actif est une donnée secondaire (cf. diagnostic chargement) :
  // sa requête part en parallèle sans jamais retarder l'affichage du shell
  // (barre latérale, en-tête) — voir <Suspense> plus bas.
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, avatar_url")
    .eq("id", user.id)
    .single();

  const userName = profile?.full_name || user.email || "Utilisateur";
  const userEmail = profile?.email ?? user.email ?? null;
  const avatarUrl = profile?.avatar_url ?? null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background md:flex-row">
      <AppSidebar
        userName={userName}
        userEmail={userEmail}
        avatarUrl={avatarUrl}
        currentWorkspace={workspace}
        workspaces={memberships}
      />
      <main className="relative flex flex-1 flex-col overflow-hidden">
        <div className="hidden shrink-0 items-center justify-between gap-4 border-b border-border px-4 py-2.5 md:flex">
          <GlobalSearch />
          <div className="flex items-center gap-3">
            <Suspense fallback={null}>
              <TimerBarLoader supabase={supabase} workspaceId={workspace.id} userId={user.id} />
            </Suspense>
            <ThemeToggle />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
