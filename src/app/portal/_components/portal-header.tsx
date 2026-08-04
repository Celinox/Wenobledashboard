"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { portalLogout } from "@/lib/portal/portal-actions";

export function PortalHeader({ userName }: { userName: string }) {
  return (
    <header className="flex items-center justify-between border-b border-border px-6 py-3">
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
    </header>
  );
}
