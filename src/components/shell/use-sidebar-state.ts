"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getActiveModule } from "./nav-config";

const PRIMARY_COLLAPSED_KEY = "wenoble-nav-primary-collapsed";
const SECONDARY_CLOSED_KEY = "wenoble-nav-secondary-closed";

// Trois états réels (section 6 du prompt double-barre) : barre principale
// étendue/compacte, barre secondaire ouverte/fermée — indépendants l'un de
// l'autre, persistés localement (pas de colonne de préférence UI en base à
// ce jour, cf. audit navigation). La barre secondaire fermée par
// l'utilisateur le reste tant qu'il ne clique pas pour la rouvrir ; elle ne
// se referme jamais toute seule pendant la navigation au sein d'un module.
export function useSidebarState() {
  const pathname = usePathname();
  const [primaryCollapsed, setPrimaryCollapsedState] = useState(false);
  const [secondaryClosed, setSecondaryClosedState] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPrimaryCollapsedState(window.localStorage.getItem(PRIMARY_COLLAPSED_KEY) === "true");
    setSecondaryClosedState(window.localStorage.getItem(SECONDARY_CLOSED_KEY) === "true");
    setHydrated(true);
  }, []);

  const setPrimaryCollapsed = useCallback((value: boolean) => {
    setPrimaryCollapsedState(value);
    window.localStorage.setItem(PRIMARY_COLLAPSED_KEY, String(value));
  }, []);

  const setSecondaryClosed = useCallback((value: boolean) => {
    setSecondaryClosedState(value);
    window.localStorage.setItem(SECONDARY_CLOSED_KEY, String(value));
  }, []);

  const activeModule = getActiveModule(pathname);

  return {
    pathname,
    activeModule,
    primaryCollapsed: hydrated && primaryCollapsed,
    setPrimaryCollapsed,
    secondaryClosed: hydrated && secondaryClosed,
    setSecondaryClosed,
    hydrated,
  };
}
