"use client";

import { useCallback, useEffect, useState } from "react";

export type RecentSearch = { query: string; at: number };

const STORAGE_KEY = "wenoble-recent-searches";
const MAX_ENTRIES = 8;

// Historique purement local au navigateur (personnel, non partagé avec le
// workspace) — cohérent avec le reste des préférences d'affichage de l'app.
export function useRecentSearches() {
  const [recent, setRecent] = useState<RecentSearch[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) setRecent(JSON.parse(raw));
    } catch {
      // Historique corrompu ou absent : on repart d'une liste vide.
    }
  }, []);

  const persist = useCallback((next: RecentSearch[]) => {
    setRecent(next);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }, []);

  const push = useCallback(
    (query: string) => {
      const trimmed = query.trim();
      if (trimmed.length < 2) return;
      setRecent((prev) => {
        const next = [{ query: trimmed, at: Date.now() }, ...prev.filter((r) => r.query !== trimmed)].slice(0, MAX_ENTRIES);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        return next;
      });
    },
    []
  );

  const remove = useCallback(
    (query: string) => {
      persist(recent.filter((r) => r.query !== query));
    },
    [recent, persist]
  );

  const clear = useCallback(() => persist([]), [persist]);

  return { recent, push, remove, clear };
}
