"use client";

import { useEffect, useState } from "react";
import { useTheme } from "@/components/theme-provider";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { setThemePreference } from "@/lib/profile/actions";

const OPTIONS = [
  { value: "light", label: "Clair", icon: Sun },
  { value: "dark", label: "Sombre", icon: Moon },
  { value: "system", label: "Système", icon: Monitor },
] as const;

export function ThemeToggle({ variant = "icon" }: { variant?: "icon" | "menu-items" }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  // Évite un mismatch d'hydratation : tant que le thème résolu côté client
  // n'est pas connu, on ne rend pas d'icône dépendant du thème actif.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setMounted(true), []);

  function handleSelect(value: "light" | "dark" | "system") {
    setTheme(value);
    setThemePreference(value);
  }

  if (variant === "menu-items") {
    return (
      <>
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => handleSelect(value)}>
            <Icon className="size-4" />
            {label}
            {mounted && theme === value && (
              <span className="ml-auto text-xs text-muted-foreground">Actif</span>
            )}
          </DropdownMenuItem>
        ))}
      </>
    );
  }

  const ActiveIcon = mounted ? OPTIONS.find((o) => o.value === theme)?.icon ?? Monitor : Monitor;

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon-sm" aria-label="Changer de thème">
                  <ActiveIcon className="size-4" />
                </Button>
              }
            />
          }
        />
        <TooltipContent>Changer de thème</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => handleSelect(value)}>
            <Icon className="size-4" />
            {label}
            {mounted && theme === value && (
              <span className="ml-auto text-xs text-muted-foreground">Actif</span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
