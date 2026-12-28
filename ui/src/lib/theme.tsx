import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { LOOK_EVENT, scheduleLookPush } from "@/lib/lookSync";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

const STORAGE_KEY = "archon_ui_theme";

interface ThemeContextValue {
  /** Gewählter Modus — "system" folgt der OS-Einstellung (Design-Tab, Paket 6b). */
  theme: ThemeMode;
  /** Tatsächlich angewendetes Theme (bei "system" aus der Media-Query aufgelöst). */
  resolvedTheme: ResolvedTheme;
  setTheme: (mode: ThemeMode) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark" || stored === "system") {
      return stored;
    }
  } catch {
    // Ignore storage errors
  }
  // Default bleibt hell — die OS-Einstellung wird nur übernommen, wenn der
  // Nutzer im Design-Tab explizit "System" wählt (Paket 6b).
  return "light";
}

function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [osDark, setOsDark] = useState<boolean>(systemPrefersDark);

  useEffect(() => {
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setOsDark(e.matches);
    setOsDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [theme]);

  useEffect(() => {
    const onSynced = () => setThemeState(readInitialTheme());
    window.addEventListener(LOOK_EVENT, onSynced);
    return () => window.removeEventListener(LOOK_EVENT, onSynced);
  }, []);

  const resolvedTheme: ResolvedTheme = theme === "system" ? (osDark ? "dark" : "light") : theme;

  const persist = useCallback((mode: ThemeMode) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
      scheduleLookPush();
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setThemeState(mode);
      persist(mode);
    },
    [persist],
  );

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
    setThemeState(next);
    persist(next);
  }, [resolvedTheme, persist]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.classList.toggle("dark", resolvedTheme === "dark");
  }, [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, resolvedTheme, setTheme, toggleTheme }),
    [theme, resolvedTheme, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside <ThemeProvider>");
  }
  return ctx;
}
