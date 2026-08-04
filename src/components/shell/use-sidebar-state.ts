"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { navGroups, groupContainsActiveItem } from "./nav-config";

const COLLAPSED_KEY = "wenoble-sidebar-collapsed";
const OPEN_GROUPS_KEY = "wenoble-sidebar-open-groups";

function readOpenGroups(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(OPEN_GROUPS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

// Persiste l'état déployé/réduit et les groupes ouverts localement (pas de
// préférence utilisateur en base à ce jour, section 8) — le groupe
// correspondant à la page active s'ouvre automatiquement sans jamais fermer
// les autres groupes déjà ouverts par l'utilisateur.
export function useSidebarState() {
  const pathname = usePathname();
  const [collapsed, setCollapsedState] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const storedCollapsed = window.localStorage.getItem(COLLAPSED_KEY);
    const initialOpenGroups = readOpenGroups();
    for (const group of navGroups) {
      if (groupContainsActiveItem(pathname, group) && !(group.id in initialOpenGroups)) {
        initialOpenGroups[group.id] = true;
      }
    }
    setCollapsedState(storedCollapsed === "true");
    setOpenGroups(initialOpenGroups);
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ouvre automatiquement le groupe de la page active à chaque navigation,
  // sans jamais refermer les groupes déjà ouverts (section 3).
  useEffect(() => {
    if (!hydrated) return;
    setOpenGroups((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const group of navGroups) {
        if (groupContainsActiveItem(pathname, group) && !next[group.id]) {
          next[group.id] = true;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [pathname, hydrated]);

  const setCollapsed = useCallback((value: boolean) => {
    setCollapsedState(value);
    window.localStorage.setItem(COLLAPSED_KEY, String(value));
  }, []);

  const toggleGroup = useCallback((groupId: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      window.localStorage.setItem(OPEN_GROUPS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  return { collapsed, setCollapsed, openGroups, toggleGroup, hydrated, pathname };
}
