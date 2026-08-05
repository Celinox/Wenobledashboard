"use client";

import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher, type WorkspaceOption } from "./workspace-switcher";
import { navModules, type NavModule } from "./nav-config";

// Barre 1 (modules) — jamais de sous-menu déroulé ici (section 1 du prompt
// double-barre) : un clic sur un module navigue directement vers sa route
// par défaut, la barre secondaire s'affiche à côté grâce à l'état actif
// dérivé du pathname (jamais un état "module sélectionné" séparé, qui
// pourrait diverger de la route réelle — section 4/22 : la route reste la
// seule source de vérité).
export function PrimaryNavBar({
  activeModuleId,
  collapsed,
  onToggleCollapsed,
  userName,
  userEmail,
  avatarUrl,
  currentWorkspace,
  workspaces,
}: {
  activeModuleId?: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  userName: string;
  userEmail: string | null;
  avatarUrl?: string | null;
  currentWorkspace: WorkspaceOption;
  workspaces: WorkspaceOption[];
}) {
  return (
    <aside
      className={cn(
        "hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-in-out motion-reduce:transition-none md:flex",
        collapsed ? "w-[72px]" : "w-[220px]"
      )}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-4">
        {!collapsed && <span className="font-heading text-lg font-bold text-foreground">Wenoble</span>}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={collapsed ? "Déployer la barre latérale" : "Réduire la barre latérale"}
                onClick={onToggleCollapsed}
                className={collapsed ? "mx-auto" : undefined}
              />
            }
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </TooltipTrigger>
          <TooltipContent side="right">{collapsed ? "Déployer" : "Réduire"}</TooltipContent>
        </Tooltip>
      </div>

      {!collapsed && (
        <div className="px-3 pb-4">
          <WorkspaceSwitcher current={currentWorkspace} workspaces={workspaces} />
        </div>
      )}

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Modules">
        {navModules.map((mod) => (
          <ModuleLink key={mod.id} mod={mod} active={mod.id === activeModuleId} collapsed={collapsed} />
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        {collapsed ? (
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
  );
}

function ModuleLink({ mod, active, collapsed }: { mod: NavModule; active: boolean; collapsed: boolean }) {
  const Icon = mod.icon;
  const link = (
    <Link
      href={mod.defaultHref}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? mod.label : undefined}
      className={cn(
        "flex items-center gap-2 rounded-md text-sm font-medium transition-colors",
        collapsed ? "size-10 justify-center" : "px-3 py-2",
        active ? "bg-accent-orange text-white" : "text-foreground hover:bg-sidebar-accent"
      )}
    >
      <Icon className={collapsed ? "size-5" : "size-4 shrink-0"} />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{mod.label}</span>}
    </Link>
  );

  if (!collapsed) return link;

  return (
    <Tooltip>
      <TooltipTrigger render={link} />
      <TooltipContent side="right">{mod.label}</TooltipContent>
    </Tooltip>
  );
}
