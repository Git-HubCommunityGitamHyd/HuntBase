"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Stats {
    organizations: number;
    events: number;
    teams: number;
    admins: number;
}

export default function SuperAdminOverviewPage() {
    const [stats, setStats] = useState<Stats | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchStats() {
            try {
                const res = await fetch("/api/super-admin/stats");
                const data = await res.json();
                if (data.success) {
                    setStats(data.stats);
                }
            } catch (err) {
                console.error("Failed to fetch super admin stats:", err);
            } finally {
                setIsLoading(false);
            }
        }
        fetchStats();
    }, []);

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold text-white">Platform Overview</h1>
                <p className="text-gray-400 mt-1">Superadmin dashboard and platform metrics</p>
            </div>

            {isLoading ? (
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
                </div>
            ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="bg-zinc-900/50 border-white/10">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium text-gray-400">Organizations</CardTitle>
                            <span className="text-2xl">🏢</span>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-bold text-white">{stats?.organizations ?? 0}</div>
                            <p className="text-xs text-gray-500 mt-1">Active clubs & orgs</p>
                        </CardContent>
                    </Card>

                    <Card className="bg-zinc-900/50 border-white/10">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium text-gray-400">Total Events</CardTitle>
                            <span className="text-2xl">📅</span>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-bold text-white">{stats?.events ?? 0}</div>
                            <p className="text-xs text-gray-500 mt-1">Campus treasure hunts</p>
                        </CardContent>
                    </Card>

                    <Card className="bg-zinc-900/50 border-white/10">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium text-gray-400">Registered Teams</CardTitle>
                            <span className="text-2xl">👥</span>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-bold text-white">{stats?.teams ?? 0}</div>
                            <p className="text-xs text-gray-500 mt-1">Competing player teams</p>
                        </CardContent>
                    </Card>

                    <Card className="bg-zinc-900/50 border-white/10">
                        <CardHeader className="flex flex-row items-center justify-between pb-2">
                            <CardTitle className="text-sm font-medium text-gray-400">Administrators</CardTitle>
                            <span className="text-2xl">🛡️</span>
                        </CardHeader>
                        <CardContent>
                            <div className="text-3xl font-bold text-white">{stats?.admins ?? 0}</div>
                            <p className="text-xs text-gray-500 mt-1">Super & club admins</p>
                        </CardContent>
                    </Card>
                </div>
            )}
        </div>
    );
}
