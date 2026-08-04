import { requireActiveWorkspace } from "@/lib/workspace/session";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { GlobalSearch } from "@/components/search/global-search";
import { TimerBar } from "@/components/productivity/timer-bar";
import { getActiveTimeEntry } from "@/lib/productivity/queries";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { supabase, user, workspace, memberships } = await requireActiveWorkspace();

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, avatar_url")
    .eq("id", user.id)
    .single();

  const userName = profile?.full_name || user.email || "Utilisateur";
  const userEmail = profile?.email ?? user.email ?? null;
  const avatarUrl = profile?.avatar_url ?? null;
  const activeTimeEntry = await getActiveTimeEntry(supabase, workspace.id, user.id);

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
            <TimerBar entry={activeTimeEntry} />
            <ThemeToggle />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </main>
    </div>
  );
}
