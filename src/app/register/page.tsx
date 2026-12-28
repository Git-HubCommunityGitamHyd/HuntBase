"use client";

import { themeScope } from "@/lib/player-theme";
import type { Branding } from "@/lib/branding";
import { PlayerBranding } from "@/components/Branding";
import type { Theme } from "@/lib/theme";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { safeReturn } from "@/lib/auth/redirects";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

const inputClass = "bg-zinc-900 border-white/10 themed:bg-background themed:border-border themed:rounded-lg text-white themed:text-foreground placeholder:text-gray-500 focus:border-white/30 themed:placeholder:text-muted-foreground themed:focus:border-ring";

interface AvailableTeam {
    branding: Branding;
    theme: Theme;
    id: string;
    team_name: string;
    event_name: string;
    organization_name: string;
    current_members: number;
    max_players: number;
}

export default function RegisterPage() {
    const router = useRouter();
    const [teams, setTeams] = useState<AvailableTeam[]>([]);
    const [selectedTeam, setSelectedTeam] = useState("");
    const [playerName, setPlayerName] = useState("");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [fetchingTeams, setFetchingTeams] = useState(true);

    const pending = useRef<AbortController | null>(null);
    const [unavailable,setUnavailable] = useState(false);
    useEffect(() => {
        fetchAvailableTeams();
        window.addEventListener("online", fetchAvailableTeams);
        return () => { pending.current?.abort(); pending.current = null; window.removeEventListener("online", fetchAvailableTeams); };
    }, []);

    const fetchAvailableTeams = async () => {
        setFetchingTeams(true);
        pending.current?.abort();
        const controller = new AbortController();
        pending.current = controller;
        const timeoutId = setTimeout(() => controller.abort(), 5000);
        try {
            const response = await fetch("/api/teams/available", { signal: controller.signal });
            const data = await response.json();
            if (pending.current !== controller) return;
            if (!response.ok || !data.success || !Array.isArray(data.data)) throw new Error();
            setUnavailable(false);
            setTeams(data.data);
            setSelectedTeam(id => data.data.some((team:AvailableTeam) => team.id === id) ? id : "");
        } catch {
            if (pending.current === controller) setUnavailable(true);
        } finally {
            clearTimeout(timeoutId);
            if (pending.current === controller) setFetchingTeams(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError("");

        // Validation
        if (!selectedTeam) {
            setError("Please select a team");
            return;
        }
        if (!playerName.trim()) {
            setError("Please enter your name");
            return;
        }
        if (!username.trim()) {
            setError("Please enter a username");
            return;
        }
        if (password.length < 4) {
            setError("Password must be at least 4 characters");
            return;
        }
        if (password !== confirmPassword) {
            setError("Passwords do not match");
            return;
        }

        setIsLoading(true);

        try {
            const response = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    team_id: selectedTeam,
                    player_name: playerName.trim(),
                    username: username.trim().toLowerCase(),
                    password,
                }),
            });

            const data = await response.json();

            if (data.success) {
                // Redirect to login with success message
                const target = safeReturn(new URLSearchParams(location.search).get("redirect"));
                router.push("/login?registered=true&redirect=" + encodeURIComponent(target));
            } else {
                setError(data.message || "Registration failed");
            }
        } catch {
            setError("An error occurred. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    const selectedTeamData = teams.find(t => t.id === selectedTeam);
    const scope = themeScope(selectedTeamData?.theme);

    return (
        <div {...scope} className="min-h-screen flex items-center justify-center bg-black p-4 themed:bg-background themed:text-foreground themed:font-player">
            <Card className="w-full max-w-md bg-zinc-950 border-white/10 themed:bg-card themed:border-border themed:rounded-lg">
                <CardHeader className="text-center space-y-4">
                    {selectedTeamData && <PlayerBranding branding={selectedTeamData.branding} />}
                    <div className="mx-auto w-16 h-16 bg-white rounded-2xl themed:bg-primary themed:rounded-lg flex items-center justify-center">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            className="h-8 w-8 text-black themed:text-primary-foreground"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                        >
                            <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
                            />
                        </svg>
                    </div>
                    <CardTitle className="text-2xl font-bold text-white themed:text-foreground">
                        Join Your Team
                    </CardTitle>
                    <CardDescription className="text-gray-400 themed:text-muted-foreground">
                        Create your team and join the hunt.
                    </CardDescription>
                </CardHeader>

                <CardContent>
                    {fetchingTeams ? (
                        <div className="flex justify-center py-8">
                            <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
                        </div>
                    ) : unavailable ? (
                        <div role="alert">Unable to load teams. Check your connection.
                            <Button type="button" onClick={fetchAvailableTeams}>Retry</Button>
                        </div>
                    ) : teams.length === 0 ? (
                        <div className="text-center py-8">
                            <p className="text-gray-400 themed:text-muted-foreground mb-4">No teams available for registration yet.</p>
                            <p className="text-gray-500 themed:text-muted-foreground text-sm">Please wait for the organizers to create teams.</p>
                        </div>
                    ) : (
                        <form onSubmit={handleSubmit} className="space-y-4">
                            {error && (
                                <Alert variant="destructive" className="bg-red-500/10 border-red-500/50 text-red-400">
                                    <AlertDescription>{error}</AlertDescription>
                                </Alert>
                            )}

                            <div className="space-y-2">
                                <Label htmlFor="team" className="text-gray-300 themed:text-muted-foreground">Select Your Team</Label>
                                <Select value={selectedTeam} onValueChange={setSelectedTeam}>
                                    <SelectTrigger className="bg-zinc-900 border-white/10 themed:bg-background themed:border-border themed:rounded-lg text-white themed:text-foreground">
                                        <SelectValue placeholder="Choose your team" />
                                    </SelectTrigger>
                                    <SelectContent {...scope} className="themed:font-player bg-zinc-900 border-white/10 themed:bg-background themed:border-border themed:rounded-lg">
                                        {teams.map((team) => (
                                            <SelectItem
                                                key={team.id}
                                                value={team.id}
                                                className="whitespace-normal [overflow-wrap:anywhere] text-white themed:text-foreground hover:bg-white/10"
                                                disabled={team.current_members >= team.max_players}
                                            >
                                                {team.organization_name} / {team.event_name} / {team.team_name} ({team.current_members}/{team.max_players})
                                                {team.current_members >= team.max_players && " - Full"}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {selectedTeamData && (
                                    <p className="text-xs text-gray-500 themed:text-muted-foreground">
                                        {selectedTeamData.max_players - selectedTeamData.current_members} spot(s) remaining
                                    </p>
                                )}
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="playerName" className="text-gray-300 themed:text-muted-foreground">Your Name</Label>
                                <Input
                                    id="playerName"
                                    type="text"
                                    placeholder="e.g., Harsha"
                                    value={playerName}
                                    onChange={(e) => setPlayerName(e.target.value)}
                                    required
                                    className={inputClass}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="username" className="text-gray-300 themed:text-muted-foreground">Choose a Username</Label>
                                <Input
                                    id="username"
                                    type="text"
                                    placeholder="e.g., harsha_dev"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                                    required
                                    className={inputClass}
                                />
                                <p className="text-xs text-gray-500 themed:text-muted-foreground">Lowercase letters, numbers, and underscores only</p>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="password" className="text-gray-300 themed:text-muted-foreground">Set Password</Label>
                                <Input
                                    id="password"
                                    type="password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                    className={inputClass}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="confirmPassword" className="text-gray-300 themed:text-muted-foreground">Confirm Password</Label>
                                <Input
                                    id="confirmPassword"
                                    type="password"
                                    placeholder="••••••••"
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    required
                                    className={inputClass}
                                />
                            </div>

                            <Button
                                type="submit"
                                className="w-full bg-white hover:bg-gray-200 themed:bg-primary themed:hover:bg-primary/90 themed:rounded-lg text-black themed:text-primary-foreground font-semibold py-3"
                                disabled={isLoading}
                            >
                                {isLoading ? (
                                    <span className="flex items-center gap-2">
                                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                        </svg>
                                        Registering...
                                    </span>
                                ) : (
                                    "Register & Join Team"
                                )}
                            </Button>
                        </form>
                    )}

                    <div className="mt-6 flex flex-col items-center gap-2">
                        <Link
                            href="/login"
                            className="text-sm text-gray-500 themed:text-muted-foreground hover:text-white themed:hover:text-foreground"
                        >
                            Already registered? Login →
                        </Link>
                        <Link
                            href="/"
                            className="text-sm text-gray-600 themed:text-muted-foreground hover:text-white themed:hover:text-foreground"
                        >
                            Back to Home
                        </Link>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}
