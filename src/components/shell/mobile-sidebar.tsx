"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher, type WorkspaceOption } from "./workspace-switcher";
import { ThemeToggle } from "./theme-toggle";
import { navModules, isHrefActive, isModuleActive, type NavModule } from "./nav-config";

// Mobile/tablette (section 18) : pas de deux barres côte à côte — un tiroir
// à deux écrans (modules, puis sous-menus du module choisi) avec un bouton
// retour. Le module dont la route active fait partie s'affiche déjà ouvert
// sur son écran de sous-menus à l'ouverture du tiroir (jamais forcé sur
// l'écran des modules alors que l'utilisateur est déjà dans un module).
export function MobileSidebar({
  userName,
  userEmail,
  avatarUrl,
  currentWorkspace,
  workspaces,
  pathname,
}: {
  userName: string;
  userEmail: string | null;
  avatarUrl?: string | null;
  currentWorkspace: WorkspaceOption;
  workspaces: WorkspaceOption[];
  pathname: string;
}) {
  const [open, setOpen] = useState(false);
  const [openModuleId, setOpenModuleId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const active = navModules.find((mod) => isModuleActive(pathname, mod) && mod.children?.length);
    setOpenModuleId(active?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const openModule = navModules.find((mod) => mod.id === openModuleId);

  function close() {
    setOpen(false);
  }

  return (
    <div className="flex items-center justify-between border-b border-sidebar-border bg-sidebar px-3 py-2 md:hidden">
      <span className="font-heading text-base font-bold text-foreground">Wenoble</span>
      <div className="flex items-center gap-1">
        <ThemeToggle />
        <Sheet open={open} onOpenChange={setOpen}>
          <Button variant="ghost" size="icon" aria-label="Ouvrir le menu de navigation" onClick={() => setOpen(true)}>
            <Menu className="size-5" />
          </Button>
          <SheetContent side="left" className="flex w-3/4 max-w-xs flex-col p-0 sm:max-w-xs">
            <SheetHeader className="border-b border-sidebar-border">
              <SheetTitle>{openModule ? openModule.label : "Navigation"}</SheetTitle>
            </SheetHeader>

            {!openModule && (
              <div className="px-3 pt-2">
                <WorkspaceSwitcher current={currentWorkspace} workspaces={workspaces} />
              </div>
            )}

            {openModule ? (
              <ModuleScreen module={openModule} pathname={pathname} onBack={() => setOpenModuleId(null)} onNavigate={close} />
            ) : (
              <ModuleList pathname={pathname} onSelect={setOpenModuleId} onNavigate={close} />
            )}

            <div className="border-t border-sidebar-border p-3">
              <UserMenu name={userName} email={userEmail} avatarUrl={avatarUrl} />
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}

function ModuleList({
  pathname,
  onSelect,
  onNavigate,
}: {
  pathname: string;
  onSelect: (moduleId: string) => void;
  onNavigate: () => void;
}) {
  return (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Modules">
      {navModules.map((mod) => {
        const Icon = mod.icon;
        const active = isModuleActive(pathname, mod);
        if (!mod.children?.length) {
          return (
            <Link
              key={mod.id}
              href={mod.defaultHref}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-accent-orange text-white" : "text-foreground hover:bg-sidebar-accent"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{mod.label}</span>
            </Link>
          );
        }
        return (
          <button
            key={mod.id}
            type="button"
            onClick={() => onSelect(mod.id)}
            aria-current={active ? "page" : undefined}
            className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
              active ? "text-accent-orange" : "text-foreground hover:bg-sidebar-accent"
            }`}
          >
            <Icon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{mod.label}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
          </button>
        );
      })}
    </nav>
  );
}

function ModuleScreen({
  module: mod,
  pathname,
  onBack,
  onNavigate,
}: {
  module: NavModule;
  pathname: string;
  onBack: () => void;
  onNavigate: () => void;
}) {
  return (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label={`Sous-menu ${mod.label}`}>
      <button
        type="button"
        onClick={onBack}
        className="mb-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
      >
        <ChevronLeft className="size-3.5" />
        Modules
      </button>
      {(mod.children ?? []).map((item) => {
        const Icon = item.icon;
        const active = isHrefActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
              active ? "bg-accent-orange text-white" : "text-foreground hover:bg-sidebar-accent"
            }`}
          >
            <Icon className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
