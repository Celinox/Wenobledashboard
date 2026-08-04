"use client";

import { useState } from "react";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { UserMenu } from "./user-menu";
import { WorkspaceSwitcher, type WorkspaceOption } from "./workspace-switcher";
import { SidebarNavContent } from "./sidebar-nav-content";
import { ThemeToggle } from "./theme-toggle";

// Tiroir temporaire pour mobile/tablette : la barre fixe disparaît sous le
// point de rupture md, remplacée par une barre haute + un tiroir qui se
// ferme après sélection d'une page (section 9).
export function MobileSidebar({
  userName,
  userEmail,
  avatarUrl,
  currentWorkspace,
  workspaces,
  pathname,
  openGroups,
  onToggleGroup,
}: {
  userName: string;
  userEmail: string | null;
  avatarUrl?: string | null;
  currentWorkspace: WorkspaceOption;
  workspaces: WorkspaceOption[];
  pathname: string;
  openGroups: Record<string, boolean>;
  onToggleGroup: (groupId: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-center justify-between border-b border-sidebar-border bg-sidebar px-3 py-2 md:hidden">
      <span className="font-heading text-base font-bold text-foreground">Wenoble</span>
      <div className="flex items-center gap-1">
        <ThemeToggle />
        <Sheet open={open} onOpenChange={setOpen}>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Ouvrir le menu de navigation"
            onClick={() => setOpen(true)}
          >
            <Menu className="size-5" />
          </Button>
        <SheetContent side="left" className="flex w-3/4 max-w-xs flex-col p-0 sm:max-w-xs">
          <SheetHeader className="border-b border-sidebar-border">
            <SheetTitle>Navigation</SheetTitle>
          </SheetHeader>
          <div className="px-3 pt-2">
            <WorkspaceSwitcher current={currentWorkspace} workspaces={workspaces} />
          </div>
          <SidebarNavContent
            pathname={pathname}
            openGroups={openGroups}
            onToggleGroup={onToggleGroup}
            onNavigate={() => setOpen(false)}
          />
          <div className="border-t border-sidebar-border p-3">
            <UserMenu name={userName} email={userEmail} avatarUrl={avatarUrl} />
          </div>
        </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
