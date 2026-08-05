"use client";

import { MobileSidebar } from "./mobile-sidebar";
import { PrimaryNavBar } from "./primary-nav-bar";
import { SecondaryNavBar } from "./secondary-nav-bar";
import { useSidebarState } from "./use-sidebar-state";
import type { WorkspaceOption } from "./workspace-switcher";

// Orchestrateur du shell desktop (barre 1 + barre 2) et du tiroir mobile —
// une seule source d'état (`useSidebarState`), dérivée du pathname réel,
// jamais d'état "module sélectionné" séparé qui pourrait diverger de la
// route affichée.
export function AppSidebar({
  userName,
  userEmail,
  avatarUrl,
  currentWorkspace,
  workspaces,
}: {
  userName: string;
  userEmail: string | null;
  avatarUrl?: string | null;
  currentWorkspace: WorkspaceOption;
  workspaces: WorkspaceOption[];
}) {
  const { pathname, activeModule, primaryCollapsed, setPrimaryCollapsed, secondaryClosed, setSecondaryClosed } =
    useSidebarState();

  return (
    <>
      <MobileSidebar
        userName={userName}
        userEmail={userEmail}
        avatarUrl={avatarUrl}
        currentWorkspace={currentWorkspace}
        workspaces={workspaces}
        pathname={pathname}
      />

      <PrimaryNavBar
        activeModuleId={activeModule?.id}
        collapsed={primaryCollapsed}
        onToggleCollapsed={() => setPrimaryCollapsed(!primaryCollapsed)}
        userName={userName}
        userEmail={userEmail}
        avatarUrl={avatarUrl}
        currentWorkspace={currentWorkspace}
        workspaces={workspaces}
      />

      <SecondaryNavBar
        activeModule={activeModule}
        pathname={pathname}
        closed={secondaryClosed}
        onToggleClosed={() => setSecondaryClosed(!secondaryClosed)}
      />
    </>
  );
}
