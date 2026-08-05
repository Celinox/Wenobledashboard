"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { getActiveModule, getActiveLeaf } from "./nav-config";

const PRIMARY_COLLAPSED_KEY = "wenoble-nav-primary-collapsed";
const SECONDARY_CLOSED_KEY = "wenoble-nav-secondary-closed";
const TERTIARY_CLOSED_KEY = "wenoble-nav-tertiary-closed";

// Trois barres, trois états réels indépendants — persistés localement (pas
// de colonne de préférence UI en base à ce jour, cf. audit navigation).
// Aucune barre fermée par l'utilisateur ne se referme toute seule pendant la
// navigation ; la barre 3 apparaît/disparaît uniquement en fonction de
// `activeLeaf` (dérivé du pathname), jamais d'un état "branche sélectionnée"
// séparé qui pourrait diverger de la route réelle.
export function useSidebarState() {
  const pathname = usePathname();
  const [primaryCollapsed, setPrimaryCollapsedState] = useState(false);
  const [secondaryClosed, setSecondaryClosedState] = useState(false);
  const [tertiaryClosed, setTertiaryClosedState] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setPrimaryCollapsedState(window.localStorage.getItem(PRIMARY_COLLAPSED_KEY) === "true");
    setSecondaryClosedState(window.localStorage.getItem(SECONDARY_CLOSED_KEY) === "true");
    setTertiaryClosedState(window.localStorage.getItem(TERTIARY_CLOSED_KEY) === "true");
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

  const setTertiaryClosed = useCallback((value: boolean) => {
    setTertiaryClosedState(value);
    window.localStorage.setItem(TERTIARY_CLOSED_KEY, String(value));
  }, []);

  const activeModule = getActiveModule(pathname);
  const activeLeaf = getActiveLeaf(pathname, activeModule);

  return {
    pathname,
    activeModule,
    activeLeaf,
    primaryCollapsed: hydrated && primaryCollapsed,
    setPrimaryCollapsed,
    secondaryClosed: hydrated && secondaryClosed,
    setSecondaryClosed,
    tertiaryClosed: hydrated && tertiaryClosed,
    setTertiaryClosed,
    hydrated,
  };
}
