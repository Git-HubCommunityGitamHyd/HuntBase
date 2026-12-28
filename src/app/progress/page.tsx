"use client";

import { useGame } from "@/lib/gameplay/use-game";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import type { Scan, Clue } from "@/lib/types";
import { formatDateTime } from "@/lib/utils/helpers";
import { useAuth } from "@/contexts/AuthContext";
import { PlayerBranding } from "@/components/Branding";

export default function ProgressPage() {
    const { player } = useAuth();
    const { data, error, retry } = useGame(true);
    if (error) return <Button onClick={retry}>Progress unavailable. Retry</Button>;
    if (!data) return <p role="status">Loading progress…</p>;
    const { team: localTeam, totalClues } = data;
    const scans: (Scan & { clue?: Clue })[] = data.scans;
    const isHuntComplete = data.state === "completed";
    const isHuntTimedOut = data.state === "stopped";

    // Block access during active hunt to prevent collusion
    if (!isHuntComplete && !isHuntTimedOut) {
        return (
            <div className="min-h-screen bg-background p-4 flex items-center justify-center">
                <Card className="bg-card rounded-lg border-border max-w-md">
                    <CardContent className="pt-6 text-center">
                        <div className="text-5xl mb-4">🔒</div>
                        <h2 className="text-xl font-bold text-foreground mb-2">{data.state === "paused" ? "Hunt paused" : data.state === "waiting" ? "Waiting for start" : "Journey Locked"}</h2>
                        <p className="text-muted-foreground mb-4">
                            Your journey recap will be available after you complete the hunt or when time runs out.
                        </p>
                        <Link href="/hunt">
                            <Button className="rounded-lg">
                                Back to Hunt
                            </Button>
                        </Link>
                    </CardContent>
                </Card>
            </div>
        );
    }

    const progressPercent = totalClues > 0 ? Math.min(100, (localTeam.current_step / totalClues) * 100) : 0;

    return (
        <div className="min-h-screen bg-background p-4">
            <div className="max-w-lg mx-auto space-y-6">
                <PlayerBranding />
                {/* Header */}
                <div className="flex items-center justify-between">
                    <Link href="/hunt">
                        <Button variant="ghost" className="text-muted-foreground hover:text-accent-foreground">
                            ← Back
                        </Button>
                    </Link>
                    <h1 className="text-xl font-bold text-foreground">🏁 Your Journey</h1>
                    <div className="w-16" />
                </div>

                {/* Stats Card */}
                <Card className="bg-card rounded-lg border-border">
                    <CardHeader>
                        <CardTitle className="text-foreground flex items-center justify-between gap-3">
                            <div className="min-w-0 [overflow-wrap:anywhere]">
                                <span>{localTeam.team_name}</span>
                                {player?.player_name && (
                                    <span className="text-muted-foreground text-sm font-normal ml-2">
                                        ({player.player_name})
                                    </span>
                                )}
                            </div>
                            <Badge className="shrink-0 whitespace-nowrap bg-secondary text-secondary-foreground border-border">
                                {localTeam.score} pts
                            </Badge>
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        <div>
                            <div className="flex justify-between text-sm mb-2">
                                <span className="text-muted-foreground">Progress</span>
                                <span className="text-foreground font-medium">
                                    {localTeam.current_step} / {totalClues} clues
                                </span>
                            </div>
                            <Progress value={progressPercent} className="h-3 bg-secondary" />
                        </div>
                    </CardContent>
                </Card>

                {/* Scan History */}
                <Card className="bg-card rounded-lg border-border">
                    <CardHeader>
                        <CardTitle className="text-foreground text-lg">Scan History</CardTitle>
                    </CardHeader>
                    <CardContent>
                        {scans.length === 0 ? (
                            <p className="text-muted-foreground text-center py-4">
                                No scans yet. Start your hunt!
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {scans.map((scan, index) => (
                                    <div
                                        key={scan.id}
                                        className="flex items-center gap-3 p-3 rounded-lg bg-card"
                                    >
                                        <div className="w-8 h-8 rounded-full bg-secondary/30 flex items-center justify-center flex-shrink-0">
                                            <span className="text-foreground font-bold text-sm">{index + 1}</span>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <p className="text-foreground text-sm truncate">
                                                {scan.clue?.location_name || `Clue ${index + 1}`}
                                            </p>
                                            <p className="text-muted-foreground text-xs">
                                                {formatDateTime(scan.scanned_at)}
                                            </p>
                                        </div>
                                        <svg
                                            className="h-5 w-5 text-foreground flex-shrink-0"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            stroke="currentColor"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                strokeWidth={2}
                                                d="M5 13l4 4L19 7"
                                            />
                                        </svg>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
