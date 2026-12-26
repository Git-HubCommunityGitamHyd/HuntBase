"use client";

import { useState } from "react";
import Link from "next/link";
import { BrandImage } from "@/components/Branding";
import { useTheme } from "@/contexts/ThemeContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Rankings } from "@/components/Rankings";
import { useGame } from "@/lib/gameplay/use-game";
import { useAuth } from "@/contexts/AuthContext";

export default function HuntPage() {

    const { organization } = useTheme();
    const { team, player, logout } = useAuth();
    const { data, error, retry, remaining: timeRemaining, hint: hintTimeRemaining } = useGame();
    const [hintLoading, setHintLoading] = useState(false);
    if (error) return <Button onClick={retry}>Connection interrupted. Retry</Button>;
    if (!team || !data) return <p role="status">Loading hunt…</p>;
    const localTeam = { ...team, current_step: data.currentStep, score: data.score };
    const currentClue = data.clue;
    const hintText = currentClue?.hint_text;
    const showHint = !!hintText;
    const viewHint = async () => {
        if (!localTeam || !currentClue) return;

        setHintLoading(true);
        try {
            const response = await fetch("/api/hints/view", {
                signal: AbortSignal.timeout(15000),
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    team_id: localTeam.id,
                    clue_id: currentClue.id,
                    player_id: player?.id,
                }),
            });

            const data = await response.json();

            if (data.success) {
                retry();
            } else {
                alert(data.message || "Failed to view hint");
            }
        } catch (error) {
            console.error("View hint error:", error);
            alert("Failed to view hint");
        } finally {
            setHintLoading(false);
        }
    };

    const handleLogout = () => {
        logout();
    };

    // Format time remaining as MM:SS
    const formatTimeRemaining = (ms: number) => {
        const totalSeconds = Math.ceil(ms / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    };

    const isHuntStarted = data.state !== "waiting";
    const isHuntTimedOut = data.state === "stopped";
    const isHuntComplete = data.state === "completed";
    const isDisqualified = data.disqualified;

    return (
        <div className="min-h-screen bg-background p-4">
            <div className="max-w-lg mx-auto space-y-6">
                <BrandImage kind="banner" src={organization?.banner} />
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div className="min-w-0">
                        {organization && (
                            <div className="mb-1 flex items-center gap-2 text-sm text-muted-foreground">
                                <BrandImage kind="logo" src={organization.logo} />
                                <span className="truncate">{organization.name}</span>
                            </div>
                        )}
                        <h1 className="text-xl font-bold text-foreground break-words">{localTeam.team_name}</h1>
                        <p className="text-sm text-muted-foreground">
                            <span>Email verified · </span>
                            {player?.player_name && <span className="text-foreground">{player.player_name}</span>}
                            {player?.player_name && " • "}
                            <span className="text-accent">Score: {localTeam.score} points</span>
                        </p>
                    </div>
                    <Button variant="ghost" onClick={handleLogout} className="text-muted-foreground hover:text-accent-foreground">
                        Logout
                    </Button>
                </div>

                {/* Global Timer - Only show when hunt is active */}
                {(data.state === "active" || data.state === "paused") && (
                    <div className={`text-center py-3 px-4 rounded-lg ${timeRemaining < 5 * 60 * 1000
                        ? 'bg-red-500/20 border border-red-500/50'
                        : 'bg-card border border-border'
                        }`}>
                        <p className="text-xs text-muted-foreground mb-1">⏱️ Time Remaining</p>
                        <p className={`text-2xl font-mono font-bold ${timeRemaining < 5 * 60 * 1000 ? 'text-red-400 animate-pulse' : 'text-foreground'
                            }`}>
                            {formatTimeRemaining(timeRemaining)}
                        </p>
                    </div>
                )}

                {/* Progress Badge - only show completion/status badges */}
                <div className="flex gap-2 flex-wrap">
                    {isDisqualified && (
                        <Badge variant="destructive">Disqualified</Badge>
                    )}
                    {isHuntComplete && !isDisqualified && (
                        <Badge className="bg-secondary text-secondary-foreground border-border">
                            Hunt Complete! 🎉
                        </Badge>
                    )}
                    {isHuntTimedOut && !isHuntComplete && (
                        <Badge className="bg-yellow-500/20 text-yellow-400 border-yellow-500/50">
                            Hunt stopped
                        </Badge>
                    )}
                </div>

                {/* Main Content */}
                {isDisqualified ? (
                    <Card className="bg-red-500/10 border-red-500/30">
                        <CardContent className="pt-6 text-center">
                            <div className="text-6xl mb-4">🚫</div>
                            <h2 className="text-xl font-bold text-red-400 mb-2">Team Disqualified</h2>
                            <p className="text-muted-foreground">
                                Your team has been disqualified from this event. Please contact an event organizer for more information.
                            </p>
                        </CardContent>
                    </Card>
                ) : data.state === "paused" ? (
                    <p role="status">Hunt paused. Your timer will resume automatically.</p>
                ) : data.state === "unassigned" ? (
                    <div role="alert">Waiting for your team&apos;s clue assignment. <Button onClick={retry}>Retry</Button></div>
                ) : !isHuntStarted ? (
                    <Card className="bg-card rounded-lg border-border">
                        <CardContent className="pt-6 text-center">
                            <div className="text-6xl mb-4">⏳</div>
                            <h2 className="text-xl font-bold text-foreground mb-2">Waiting for {data.event.name} to start</h2>
                            <p className="text-muted-foreground">
                                The hunt hasn&apos;t started yet. Wait for the organizer to begin the game!
                            </p>
                        </CardContent>
                    </Card>
                ) : isHuntTimedOut && !isHuntComplete ? (
                    <Card className="bg-yellow-500/10 border-yellow-500/30">
                        <CardContent className="pt-6 text-center">
                            <div className="text-6xl mb-4">⏰</div>
                            <h2 className="text-xl font-bold text-yellow-400 mb-2">Hunt stopped</h2>
                            <p className="text-muted-foreground mb-4">
                                The hunt has ended. Your final score: {localTeam.score} points
                            </p>
                            <Link href="/progress">
                                <Button className="rounded-lg">
                                    View Your Journey
                                </Button>
                            </Link>
                        </CardContent>
                    </Card>
                ) : isHuntComplete ? (
                    <Card className="bg-card rounded-lg border-border">
                        <CardContent className="pt-6 text-center">
                            <div className="text-6xl mb-4">🏆</div>
                            <h2 className="text-xl font-bold text-foreground mb-2">Congratulations!</h2>
                            <p className="text-muted-foreground mb-4">
                                You&apos;ve completed the treasure hunt with a score of {localTeam.score} points!
                            </p>
                            <Link href="/progress">
                                <Button className="rounded-lg">
                                    View Your Journey
                                </Button>
                            </Link>
                        </CardContent>
                    </Card>
                ) : currentClue ? (
                    <>
                        <Card className="bg-card rounded-lg border-border">
                            <CardHeader>
                                <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-2">
                                        <div className="w-8 h-8 rounded-full bg-secondary/30 flex items-center justify-center">
                                            <span className="text-foreground font-bold">{localTeam.current_step + 1}</span>
                                        </div>
                                        <CardTitle className="text-lg text-foreground">Current Clue</CardTitle>
                                    </div>
                                    {showHint && (
                                        <Badge className="bg-secondary text-secondary-foreground border-border">
                                            Hint Used (-5 pts)
                                        </Badge>
                                    )}
                                </div>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <p className="text-foreground text-lg leading-relaxed whitespace-pre-wrap">
                                    {currentClue.clue_text}
                                </p>

                                {/* Timed Hint Section */}
                                {currentClue.has_hint && (
                                    <div className="pt-4 border-t border-border">
                                        {showHint ? (
                                            <Alert className="bg-secondary/20 border-border">
                                                <AlertDescription className="text-foreground">
                                                    <span className="font-semibold text-accent">💡 Hint: </span>
                                                    {hintText}
                                                </AlertDescription>
                                            </Alert>
                                        ) : hintTimeRemaining === 0 ? (
                                            <Button
                                                onClick={viewHint}
                                                disabled={hintLoading}
                                                className="w-full bg-secondary text-secondary-foreground hover:bg-secondary/90 rounded-lg"
                                            >
                                                {hintLoading ? "Loading..." : "💡 Show Hint (-5 points)"}
                                            </Button>
                                        ) : hintTimeRemaining !== null ? (
                                            <div className="text-center py-2 px-4 bg-card rounded-lg border border-border">
                                                <p className="text-sm text-muted-foreground">
                                                    💡 Hint available in{" "}
                                                    <span className="font-mono text-foreground">
                                                        {Math.ceil(hintTimeRemaining / 1000)}s
                                                    </span>
                                                </p>
                                            </div>
                                        ) : null}
                                    </div>
                                )}
                            </CardContent>
                        </Card>

                        <Link href="/scan" className="block">
                            <Button className="w-full h-16 text-lg rounded-lg font-semibold">
                                <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                                </svg>
                                Scan QR Code
                            </Button>
                        </Link>
                    </>
                ) : (
                    <Card className="bg-card rounded-lg border-border">
                        <CardContent className="pt-6 text-center">
                            <div className="text-6xl mb-4">🎯</div>
                            <h2 className="text-xl font-bold text-foreground mb-2">Getting Your Clues Ready...</h2>
                            <p className="text-muted-foreground">
                                The hunt has started! Your first clue is being loaded.
                            </p>
                        </CardContent>
                    </Card>
                )}
                <Rankings eventId={localTeam.event_id} />
            </div>
        </div>
    );
}
