"use client";

import { Fragment, createContext, useContext, useEffect, useState, useRef, useCallback, ReactNode } from "react";
import { useRouter, usePathname } from "next/navigation";
import type { Team, TeamMember } from "@/lib/types";

import { safeReturn } from "@/lib/auth/redirects";

type Identity = { player: TeamMember; team: Team; domain: string };
interface AuthContextType {
  player: TeamMember | null;
  team: Team | null;
  domain: string;
  isLoading: boolean;
  isAuthenticated: boolean;
  logout: () => Promise<void>;
  refreshTeam: () => Promise<Identity | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const protectedPage = ["/hunt", "/progress", "/scan", "/verify"].includes(pathname);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const refreshTeam = useCallback(async () => {
    const current = ++generation.current;
    try {
      const response = await fetch("/api/auth/player", { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const data: Identity | null = response.status === 401 ? null : await response.json();
      if (response.status !== 401 && (!response.ok || !data?.player || !data.team)) throw new Error();
      if (generation.current === current) {
        setIdentity(data);
        setError(false);
      }
      return data;
    } catch {
      if (generation.current === current) setError(true);
      return null;
    } finally {
      if (generation.current === current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!protectedPage && pathname !== "/login") return;
    const counter = generation;
    setLoading(true);
    void refreshTeam();
    const visible = () => { if (!document.hidden) void refreshTeam(); };
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(visible, 15000);
    return () => {
      counter.current++;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [pathname, protectedPage, refreshTeam]);

  const player = identity?.player ?? null;
  const needsVerification = protectedPage && pathname !== "/verify" && !player?.is_verified;
  useEffect(() => {
    if (!protectedPage || loading || error) return;
    const destination = pathname === "/verify"
      ? safeReturn(new URLSearchParams(location.search).get("redirect"))
      : safeReturn(pathname + location.search);
    if (!player || needsVerification) {
      router.replace((player ? "/verify" : "/login") + "?redirect=" + encodeURIComponent(destination));
    }
  }, [protectedPage, loading, error, pathname, player, needsVerification, router]);

  const logout = async () => {
    const result = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (!result?.ok) {
      setError(true);
      return;
    }
    generation.current++;
    setIdentity(null);
    router.replace("/login");
  };

  return (
    <AuthContext.Provider value={{
      player, team: identity?.team ?? null, domain: identity?.domain ?? "",
      isLoading: loading, isAuthenticated: !!player, logout, refreshTeam,
    }}>
      {protectedPage && error ? <button onClick={() => void refreshTeam()}>Session unavailable. Retry</button>
        : protectedPage && (loading || !player || needsVerification) ? <p role="status">Checking session…</p>
        : <Fragment key={player?.id + ":" + identity?.team.id}>{children}</Fragment>}
    </AuthContext.Provider>
  );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
