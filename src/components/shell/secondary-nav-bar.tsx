"use client";

import Link, { useLinkStatus } from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isLeafActive, type NavModule } from "./nav-config";

function PendingIndicator() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />;
}

// Barre 2 (sous-menus du module actif) — reste montée pendant toute la
// navigation à l'intérieur du module (section 5) : jamais démontée par un
// changement d'onglet interne, un drag-and-drop ou l'ouverture d'une modal,
// puisqu'elle ne dépend que du pathname (via `activeModule`, calculé une
// seule fois dans le parent) et de `closed`, jamais d'un état de page.
// Ne s'affiche que si le module actif a des sous-pages (section 13/27 :
// jamais de barre secondaire vide juste pour respecter la structure).
export function SecondaryNavBar({
  activeModule,
  pathname,
  closed,
  onToggleClosed,
  badges,
}: {
  activeModule: NavModule | undefined;
  pathname: string;
  closed: boolean;
  onToggleClosed: () => void;
  badges?: Record<string, number>;
}) {
  if (!activeModule?.children?.length) return null;

  if (closed) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={onToggleClosed}
              aria-label={`Afficher le sous-menu ${activeModule.label}`}
              aria-expanded={false}
              className="hidden h-screen w-3 shrink-0 items-center justify-center border-r border-sidebar-border bg-background text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-foreground md:flex"
            />
          }
        >
          <ChevronRight className="size-3" />
        </TooltipTrigger>
        <TooltipContent side="right">Afficher le sous-menu</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <aside
      className="hidden h-screen w-[200px] shrink-0 flex-col border-r border-sidebar-border bg-background transition-[width,opacity] duration-200 ease-in-out motion-reduce:transition-none md:flex"
      aria-label={`Sous-menu ${activeModule.label}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-4">
        <span className="truncate text-sm font-semibold text-foreground">{activeModule.label}</span>
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onToggleClosed}
                aria-label="Réduire le sous-menu"
                aria-expanded={true}
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
              />
            }
          >
            <ChevronLeft className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent side="right">Réduire</TooltipContent>
        </Tooltip>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
        {activeModule.children.map((item) => {
          const Icon = item.icon;
          const active = isLeafActive(pathname, item);
          const badgeCount = item.badgeKey ? badges?.[item.badgeKey] : undefined;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                active ? "bg-accent-orange text-white" : "text-foreground hover:bg-sidebar-accent"
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {!!badgeCount && (
                <span
                  className={cn(
                    "flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold",
                    active ? "bg-white/25 text-white" : "bg-accent-orange text-white"
                  )}
                >
                  {badgeCount}
                </span>
              )}
              <PendingIndicator />
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
