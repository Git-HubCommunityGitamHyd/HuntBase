"use client";
import { useEffect, useState } from "react";

type Rank = { rank: number; team_name: string; score: number };

export function Rankings({ eventId }: { eventId: string }) {
    const [open, setOpen] = useState(false);
    const [rows, setRows] = useState<Rank[]>();
    const [error, setError] = useState(false);
    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        async function load() {
            try {
                const response = await fetch("/api/hunt/leaderboard?event_id=" + eventId, {
                    cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
                });
                if (!response.ok) throw new Error();
                const result = await response.json();
                if (!controller.signal.aborted) {
                    setRows(result.leaderboard);
                    setError(false);
                }
            } catch {
                if (!controller.signal.aborted) setError(true);
            } finally {
                if (!controller.signal.aborted) timer = setTimeout(load, 10000);
            }
        }
        void load();
        return () => { controller.abort(); clearTimeout(timer); };
    }, [eventId, open]);
    return <details onToggle={event => setOpen(event.currentTarget.open)} className="rounded-lg border bg-card p-4">
        <summary className="cursor-pointer font-semibold">Leaderboard</summary>
        {open && (error ? "Rankings unavailable. Retrying…" : !rows ? "Loading…" : !rows.length ? "No teams yet" :
            rows.map(row => <div key={row.rank} className="flex gap-3 py-2">
                <span>{row.rank}</span><span className="min-w-0 flex-1 break-words">{row.team_name}</span>
                <span>{row.score} pts</span>
            </div>))}
    </details>;
}
