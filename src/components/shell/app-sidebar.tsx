"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher, type WorkspaceOption } from "./workspace-switcher";
import { MobileSidebar } from "./mobile-sidebar";
import { SidebarNavContent } from "./sidebar-nav-content";
import { NavGroupCollapsed } from "./nav-group";
import { useSidebarState } from "./use-sidebar-state";
import { navGroups, topLevelItems, isItemActive } from "./nav-config";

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
  const { collapsed, setCollapsed, openGroups, toggleGroup, hydrated, pathname } = useSidebarState();

  // Avant l'hydratation (première frame côté client), on affiche la barre
  // déployée par défaut pour éviter un flash — l'état réel (potentiellement
  // réduit) prend le relais dès que localStorage a été lu.
  const isCollapsed = hydrated && collapsed;

  return (
    <>
      <MobileSidebar
        userName={userName}
        userEmail={userEmail}
        avatarUrl={avatarUrl}
        currentWorkspace={currentWorkspace}
        workspaces={workspaces}
        pathname={pathname}
        openGroups={openGroups}
        onToggleGroup={toggleGroup}
      />

      <aside
        className={`hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-150 md:flex ${
          isCollapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {/* En-tête fixe */}
        <div className="flex items-center justify-between gap-2 px-3 py-4">
          {!isCollapsed && (
            <span className="font-heading text-lg font-bold text-foreground">Wenoble</span>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={isCollapsed ? "Déployer la barre latérale" : "Réduire la barre latérale"}
                  onClick={() => setCollapsed(!isCollapsed)}
                  className={isCollapsed ? "mx-auto" : undefined}
                />
              }
            >
              {isCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </TooltipTrigger>
            <TooltipContent side="right">
              {isCollapsed ? "Déployer" : "Réduire"}
            </TooltipContent>
          </Tooltip>
        </div>

        {!isCollapsed && (
          <div className="px-3 pb-4">
            <WorkspaceSwitcher current={currentWorkspace} workspaces={workspaces} />
          </div>
        )}

        {/* Zone de menus scrollable */}
        {isCollapsed ? (
          <nav className="flex-1 space-y-2 overflow-y-auto px-3 py-2">
            {topLevelItems.map((item) => {
              const Icon = item.icon;
              const active = isItemActive(pathname, item.href);
              return (
                <Tooltip key={item.href}>
                  <TooltipTrigger
                    render={
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        aria-label={item.label}
                        className={`flex size-10 items-center justify-center rounded-md transition-colors ${
                          active ? "bg-accent-orange text-white" : "text-foreground hover:bg-sidebar-accent"
                        }`}
                      />
                    }
                  >
                    <Icon className="size-5" />
                  </TooltipTrigger>
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              );
            })}
            <div className="my-2 border-t border-sidebar-border" />
            {navGroups.map((group) => (
              <NavGroupCollapsed key={group.id} group={group} pathname={pathname} />
            ))}
          </nav>
        ) : (
          <SidebarNavContent pathname={pathname} openGroups={openGroups} onToggleGroup={toggleGroup} />
        )}

        {/* Pied fixe */}
        <div className="border-t border-sidebar-border p-3">
          {isCollapsed ? (
            <Tooltip>
              <TooltipTrigger render={<div className="flex justify-center" />}>
                <UserMenu name={userName} email={userEmail} avatarUrl={avatarUrl} collapsed />
              </TooltipTrigger>
              <TooltipContent side="right">{userName}</TooltipContent>
            </Tooltip>
          ) : (
            <UserMenu name={userName} email={userEmail} avatarUrl={avatarUrl} />
          )}
        </div>
      </aside>
    </>
  );
}
