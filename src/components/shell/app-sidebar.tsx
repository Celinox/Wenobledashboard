"use client";

import { Suspense, useEffect, useState } from "react";
import { MobileSidebar } from "./mobile-sidebar";
import { PrimaryNavBar } from "./primary-nav-bar";
import { SecondaryNavBar } from "./secondary-nav-bar";
import { TertiaryNavBar } from "./tertiary-nav-bar";
import { useSidebarState } from "./use-sidebar-state";
import type { WorkspaceOption } from "./workspace-switcher";
import { createClient } from "@/lib/supabase/client";
import { getSalesOverdueCount } from "@/lib/sales/queries";
import { getActiveWorkspaceId } from "@/lib/workspace/actions";

// Orchestrateur du shell desktop (barre 1 + barre 2 + barre 3) et du tiroir
// mobile — une seule source d'état (`useSidebarState`), dérivée du pathname
// réel, jamais d'état "module/branche sélectionnée" séparé qui pourrait
// diverger de la route affichée.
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
  const [badges, setBadges] = useState<Record<string, number>>({});

  // Badge non bloquant (§2 du prompt Vente) : chargé après le premier rendu
  // du shell, jamais dans le chemin critique d'affichage (cf. TimerBarLoader,
  // même principe côté serveur pour une autre donnée secondaire).
  useEffect(() => {
    const supabase = createClient();
    getActiveWorkspaceId()
      .then((workspaceId) => getSalesOverdueCount(supabase, workspaceId))
      .then((count) => setBadges((prev) => ({ ...prev, "sales-overdue": count })))
      .catch(() => {});
  }, []);

  const {
    pathname,
    activeModule,
    activeLeaf,
    primaryCollapsed,
    setPrimaryCollapsed,
    secondaryClosed,
    setSecondaryClosed,
    tertiaryClosed,
    setTertiaryClosed,
  } = useSidebarState();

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
        badges={badges}
      />

      <Suspense fallback={null}>
        <TertiaryNavBar
          activeLeaf={activeLeaf}
          pathname={pathname}
          closed={tertiaryClosed}
          onToggleClosed={() => setTertiaryClosed(!tertiaryClosed)}
        />
      </Suspense>
    </>
  );
}
