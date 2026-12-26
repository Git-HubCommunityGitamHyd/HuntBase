"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

interface MonitorTeam {
    id: string;
    teamName: string;
    score: number;
    currentStep: number;
    registrationStatus: string;
    isDisqualified: boolean;
}

export default function SuperAdminMonitorPage() {
    const [teams, setTeams] = useState<MonitorTeam[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchMonitor() {
            try {
                const res = await fetch("/api/admin/monitor");
                const data = await res.json();
                if (data.success) {
                    setTeams(data.data || []);
                }
            } catch (err) {
                console.error("Failed to fetch monitor data:", err);
            } finally {
                setIsLoading(false);
            }
        }
        fetchMonitor();
    }, []);

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold text-white">Platform Monitor</h1>
                <p className="text-gray-400 mt-1">Real-time telemetry and team activity across all hunts</p>
            </div>

            {isLoading ? (
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
                </div>
            ) : (
                <Card className="bg-zinc-900/50 border-white/10">
                    <CardHeader>
                        <CardTitle className="text-white">All Teams Status</CardTitle>
                    </CardHeader>
                    <CardContent>
                        <Table>
                            <TableHeader>
                                <TableRow className="border-white/10 hover:bg-transparent">
                                    <TableHead className="text-gray-400">Team Name</TableHead>
                                    <TableHead className="text-gray-400">Score</TableHead>
                                    <TableHead className="text-gray-400">Current Step</TableHead>
                                    <TableHead className="text-gray-400">Status</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {teams.map((t) => (
                                    <TableRow key={t.id} className="border-white/10 hover:bg-white/5">
                                        <TableCell className="text-white font-medium">{t.teamName}</TableCell>
                                        <TableCell className="text-emerald-400 font-bold">{t.score}</TableCell>
                                        <TableCell className="text-gray-300">Step {t.currentStep}</TableCell>
                                        <TableCell>
                                            {t.isDisqualified ? (
                                                <Badge className="bg-red-500/20 text-red-400 border-red-500/50">Disqualified</Badge>
                                            ) : (
                                                <Badge className="bg-green-500/20 text-green-400 border-green-500/50">Active</Badge>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}
