"use client";
import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import type { Clue, Scan, Team } from "@/lib/types";

type Snapshot = {
  state: "waiting" | "active" | "paused" | "stopped" | "completed" | "unassigned";
  event: { name: string }; remainingMs: number; hintMs?: number | null;
  currentStep: number; score: number; disqualified: boolean;
  clue?: Clue & { has_hint: boolean }; totalClues: number;
  team: Team; scans: (Scan & { clue?: Clue })[];
};

export function useGame(progress = false) {
  const { team, refreshTeam } = useAuth();
  const [data, setData] = useState<Snapshot>();
  const [error, setError] = useState(false);
  const [version, setVersion] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const retry = useCallback(() => setVersion(n => n + 1), []);
  const id = team?.id;
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let received = performance.now();
    const tick = setInterval(() => setElapsed(performance.now() - received), 500);
    async function poll() {
      try {
        const response = await fetch(progress ? "/api/progress?team_id=" + id : "/api/hunt/current-clue", {
          cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
          ...(progress ? {} : { method: "POST", body: JSON.stringify({ team_id: id }) }),
        });
        if (response.status === 401 || response.status === 403) await refreshTeam();
        if (!response.ok) throw new Error();
        const snapshot = await response.json();
        if (controller.signal.aborted) return;
        received = performance.now();
        setElapsed(0);
        setError(false);
        setData(snapshot);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 4000);
      }
    }
    void poll();
    window.addEventListener("online", retry);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(tick);
      window.removeEventListener("online", retry);
    };
  }, [id, version, progress, refreshTeam, retry]);
  const delta = data?.state === "active" ? elapsed : 0;
  return { data, error, retry, remaining: Math.max(0, (data?.remainingMs ?? 0) - delta),
    hint: data?.hintMs == null ? null : Math.max(0, data.hintMs - delta) };
}
