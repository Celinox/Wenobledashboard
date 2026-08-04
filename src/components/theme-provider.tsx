"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

type Theme = "light" | "dark" | "system";

type ThemeContextValue = {
  theme: Theme;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "theme";

function systemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(resolved: "light" | "dark") {
  document.documentElement.classList.toggle("dark", resolved === "dark");
  document.documentElement.style.colorScheme = resolved;
}

// Provider maison (sans next-themes) : le mécanisme anti-flash de next-themes
// injecte un <script> via un composant client, ce que React 19 signale comme
// une erreur bloquante en développement ("Encountered a script tag while
// rendering"). Le script anti-flash est donc posé séparément par
// next/script (voir NoFlashScript ci-dessous), qui passe par le mécanisme
// d'injection officiel de Next.js plutôt que par un <script> rendu en JSX.
export function ThemeProvider({
  children,
  defaultTheme = "system",
}: {
  children: React.ReactNode;
  defaultTheme?: Theme;
}) {
  const [theme, setThemeState] = useState<Theme>(defaultTheme);
  const [resolved, setResolved] = useState<"light" | "dark">("light");

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(STORAGE_KEY);
    } catch {
      // localStorage indisponible (navigation privée stricte, etc.) — on
      // continue avec la valeur de départ fournie par le serveur.
    }
    const initial = (stored as Theme) || defaultTheme;
    setThemeState(initial);
    setResolved(initial === "system" ? systemTheme() : initial);
    // defaultTheme est une valeur de départ figée au montage, jamais réappliquée ensuite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    function handleChange() {
      if (theme === "system") setResolved(systemTheme());
    }
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [theme]);

  useEffect(() => {
    const next = theme === "system" ? systemTheme() : theme;
    setResolved(next);
    applyTheme(next);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Idem : l'échec de persistance locale ne doit pas bloquer le changement de thème.
    }
  }, []);

  const value = useMemo(() => ({ theme, resolvedTheme: resolved, setTheme }), [theme, resolved, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) return { theme: "system" as Theme, resolvedTheme: "light" as const, setTheme: () => {} };
  return ctx;
}
