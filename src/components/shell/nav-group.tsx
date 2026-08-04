"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isItemActive, groupContainsActiveItem, type NavGroup } from "./nav-config";

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(
        "flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-accent-orange text-white"
          : "text-foreground hover:bg-sidebar-accent"
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className="truncate">{label}</span>
    </Link>
  );
}

// Barre déployée : section repliable, plusieurs peuvent rester ouvertes
// simultanément, le parent indique visuellement qu'un enfant est actif
// (section 3/4).
export function NavGroupExpanded({
  group,
  pathname,
  open,
  onToggle,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const hasActiveChild = groupContainsActiveItem(pathname, group);

  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors",
          hasActiveChild ? "text-accent-orange" : "text-muted-foreground hover:text-foreground"
        )}
      >
        <ChevronRight
          className={cn("size-3.5 shrink-0 transition-transform duration-150", open && "rotate-90")}
        />
        <span className="truncate">{group.label}</span>
      </button>
      {open && (
        <div className="ml-2 space-y-1 border-l border-sidebar-border py-1 pl-2">
          {group.items.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={isItemActive(pathname, item.href)}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// Barre réduite : un clic sur l'icône du groupe ouvre un panneau flottant à
// côté du rail, jamais besoin de redéployer toute la barre (section 1).
export function NavGroupCollapsed({ group, pathname }: { group: NavGroup; pathname: string }) {
  const hasActiveChild = groupContainsActiveItem(pathname, group);
  const FirstIcon = group.items[0]?.icon;

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label={group.label}
                  className={cn(
                    "flex size-10 items-center justify-center rounded-md transition-colors",
                    hasActiveChild
                      ? "bg-accent-orange/10 text-accent-orange"
                      : "text-foreground hover:bg-sidebar-accent"
                  )}
                />
              }
            >
              {FirstIcon && <FirstIcon className="size-5" />}
            </DropdownMenuTrigger>
          }
        />
        <TooltipContent side="right">{group.label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="right" align="start" className="w-52">
        {group.items.map((item) => {
          const Icon = item.icon;
          const active = isItemActive(pathname, item.href);
          return (
            <DropdownMenuItem key={item.href} render={<Link href={item.href} aria-current={active ? "page" : undefined} />}>
              <Icon className="size-4" />
              <span className={active ? "font-medium text-accent-orange" : undefined}>{item.label}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { NavLink };
