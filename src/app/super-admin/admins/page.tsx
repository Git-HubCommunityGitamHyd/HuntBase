"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

interface HostUser {
    id: string;
    username: string;
    email: string;
    fullName: string;
    role: string;
    isActive: boolean;
}

export default function SuperAdminAdminsPage() {
    const [admins, setAdmins] = useState<HostUser[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchAdmins() {
            try {
                const res = await fetch("/api/super-admin/admins");
                const data = await res.json();
                if (data.success) {
                    setAdmins(data.data || []);
                }
            } catch (err) {
                console.error("Failed to fetch admins:", err);
            } finally {
                setIsLoading(false);
            }
        }
        fetchAdmins();
    }, []);

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold text-white">Club Administrators</h1>
                <p className="text-gray-400 mt-1">Manage platform administrators and club hosts</p>
            </div>

            {isLoading ? (
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
                </div>
            ) : admins.length === 0 ? (
                <Card className="bg-zinc-900/50 border-white/10">
                    <CardContent className="py-12 text-center text-gray-400">
                        No administrators found.
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4">
                    {admins.map((admin) => (
                        <Card key={admin.id} className="bg-zinc-900/50 border-white/10">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-white flex items-center gap-3">
                                    {admin.fullName} ({admin.username})
                                    <Badge className={admin.role === "super_admin" ? "bg-purple-500/20 text-purple-400 border-purple-500/50" : "bg-blue-500/20 text-blue-400 border-blue-500/50"}>
                                        {admin.role}
                                    </Badge>
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="text-sm text-gray-400">
                                <p>Email: <span className="text-white">{admin.email}</span></p>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
