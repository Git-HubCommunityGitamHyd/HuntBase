"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "./AuthContext";
import { defaultTheme, isTheme, type Theme } from "@/lib/theme";
import { themeScope } from "@/lib/player-theme";
import type { Branding } from "@/lib/branding";

type ThemeState = {
  theme: Theme;
  organization: Branding | null;
  isLoading: boolean;
  error: string | null;
};

const initial: ThemeState = { theme: defaultTheme, organization: null, isLoading: false, error: null };
const ThemeContext = createContext({ ...initial, refreshTheme: () => {} });

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { player, team } = useAuth();
  const pathname = usePathname();
  if (!["/hunt", "/scan", "/progress", "/verify"].includes(pathname) || !player || !team) {
    return children;
  }

  // Session identity invalidates the subtree. The API resolves the actual club.
  return (
    <PlayerTheme key={[player.id, team.id, team.organization_id].join(":")}>
      {children}
    </PlayerTheme>
  );
}

function PlayerTheme({ children }: { children: ReactNode }) {
  const [state, setState] = useState({ ...initial, isLoading: true });
  const [version, setVersion] = useState(0);
  const refreshTheme = useCallback(() => {
    setState(previous => ({ ...previous, isLoading: true, error: null }));
    setVersion(n => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;

    async function load() {
      try {
        const response = await fetch("/api/player/theme", {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const { theme, organization } = await response.json();
        if (!isTheme(theme) || typeof organization?.name !== "string") throw new Error();
        if (active) setState({ theme, organization, isLoading: false, error: null });
      } catch {
        if (active) setState({ ...initial, error: "Unable to load the club theme." });
      } finally {
        clearTimeout(timeout);
      }
    }

    void load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [version]);

  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === "visible") refreshTheme();
    }
    function onStorage(event: StorageEvent) {
      // Login/logout in another tab can replace the player session cookie.
      if (event.key === "player" || event.key === null) {
        setState({ ...initial, isLoading: true });
        setVersion(n => n + 1);
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [refreshTheme]);

  return (
    <ThemeContext.Provider value={{ ...state, refreshTheme }}>
      <div {...themeScope(state.theme)}
        className="min-h-screen bg-background text-foreground font-player">
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
