"use client";

import Link, { useLinkStatus } from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isHrefActive, type NavLeaf } from "./nav-config";

function PendingIndicator() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />;
}

// Barre 3 (sous-sections d'une branche de la barre 2, ex. Vente sous CRM) —
// même mécanique que la barre 2 (persiste tant que la branche reste active,
// se ferme automatiquement dès que l'utilisateur quitte la branche puisque
// `activeLeaf` devient undefined). Les filtres partagés (responsable,
// période...) sont conservés d'une vue à l'autre en reportant la query
// string courante sur chaque lien (§14 du prompt Vente).
export function TertiaryNavBar({
  activeLeaf,
  pathname,
  closed,
  onToggleClosed,
}: {
  activeLeaf: NavLeaf | undefined;
  pathname: string;
  closed: boolean;
  onToggleClosed: () => void;
}) {
  const searchParams = useSearchParams();

  if (!activeLeaf?.children?.length) return null;

  const qs = searchParams.toString();

  if (closed) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={onToggleClosed}
              aria-label={`Afficher le sous-menu ${activeLeaf.label}`}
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
      className="hidden h-screen w-[170px] shrink-0 flex-col border-r border-sidebar-border bg-background transition-[width,opacity] duration-200 ease-in-out motion-reduce:transition-none md:flex"
      aria-label={`Sous-menu ${activeLeaf.label}`}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-4">
        <span className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {activeLeaf.label}
        </span>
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

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 pb-3">
        {activeLeaf.children.map((item) => {
          const Icon = item.icon;
          const active = isHrefActive(pathname, item.href);
          const href = qs ? `${item.href}?${qs}` : item.href;
          return (
            <Link
              key={item.href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors",
                active ? "bg-accent-orange text-white" : "text-foreground hover:bg-sidebar-accent"
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              <PendingIndicator />
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
