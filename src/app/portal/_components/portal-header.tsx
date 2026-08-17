"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { portalLogout } from "@/lib/portal/portal-actions";

const NAV_ITEMS = [
  { href: "/portal", label: "Mes projets" },
  { href: "/portal/tickets", label: "Tickets" },
];

export function PortalHeader({ userName }: { userName: string }) {
  const pathname = usePathname();
  return (
    <header className="border-b border-border">
      <div className="flex items-center justify-between px-6 py-3">
        <Link href="/portal" className="font-heading text-base font-bold text-foreground">
          Wenoble
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">{userName}</span>
          <form action={portalLogout}>
            <Button type="submit" variant="ghost" size="sm">
              <LogOut className="size-4" />
              Se déconnecter
            </Button>
          </form>
        </div>
      </div>
      <nav className="flex gap-1 px-6">
        {NAV_ITEMS.map((item) => {
          const active = item.href === "/portal" ? pathname === "/portal" : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`border-b-2 px-2 py-2 text-sm ${active ? "border-accent-orange font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
