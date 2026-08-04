"use client";

import Link from "next/link";
import { LogOut, Palette, Shield, User as UserIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "./actions";
import { ThemeToggle } from "./theme-toggle";

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function UserMenu({
  name,
  email,
  avatarUrl,
  collapsed = false,
}: {
  name: string;
  email: string | null;
  avatarUrl?: string | null;
  collapsed?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={collapsed ? `Menu utilisateur — ${name}` : undefined}
        className={
          collapsed
            ? "flex size-10 items-center justify-center rounded-md hover:bg-sidebar-accent"
            : "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-sidebar-accent"
        }
      >
        <Avatar className="size-8">
          {avatarUrl && <AvatarImage src={avatarUrl} alt={name} />}
          <AvatarFallback className="bg-accent-orange text-white text-xs">
            {initials(name)}
          </AvatarFallback>
        </Avatar>
        {!collapsed && (
          <span className="flex-1 truncate">
            <span className="block truncate font-medium">{name}</span>
            {email && (
              <span className="block truncate text-xs text-muted-foreground">
                {email}
              </span>
            )}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuItem render={<Link href="/profil" />}>
          <UserIcon className="size-4" />
          Mon profil
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/profil?tab=securite" />}>
          <Shield className="size-4" />
          Sécurité
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Palette className="size-4" />
            Thème
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <ThemeToggle variant="menu-items" />
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => signOut()}>
          <LogOut className="size-4" />
          Se déconnecter
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
