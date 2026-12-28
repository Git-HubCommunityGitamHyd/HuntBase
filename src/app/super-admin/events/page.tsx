"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils/helpers";
import type { Event } from "@/lib/types";

export default function SuperAdminEventsPage() {
    const [events, setEvents] = useState<Event[]>([]);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function fetchEvents() {
            try {
                const res = await fetch("/api/admin/events");
                const data = await res.json();
                if (data.success) {
                    setEvents(data.data || []);
                }
            } catch (err) {
                console.error("Failed to fetch events:", err);
            } finally {
                setIsLoading(false);
            }
        }
        fetchEvents();
        const timer = setInterval(fetchEvents,10000);
        return () => clearInterval(timer);
    }, []);

    return (
        <div className="space-y-6">
            <div>
                <Link href="/admin/events" className="float-right underline">Create or manage events</Link>
                <h1 className="text-3xl font-bold text-white">Platform Events</h1>
                <p className="text-gray-400 mt-1">View and monitor treasure hunt events across organizations</p>
            </div>

            {isLoading ? (
                <div className="flex justify-center py-12">
                    <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-white"></div>
                </div>
            ) : events.length === 0 ? (
                <Card className="bg-zinc-900/50 border-white/10">
                    <CardContent className="py-12 text-center text-gray-400">
                        No events found.
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4">
                    {events.map((event) => (
                        <Card key={event.id} className="bg-zinc-900/50 border-white/10">
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-white flex items-center gap-3">
                                    {event.organization_name} / {event.name}
                                    {event.expired && <Badge>Expired</Badge>}
                                    {!event.expired && event.hunt_status === "paused" && <Badge>Paused</Badge>}
                                    {!event.expired && event.hunt_status === "active" && (
                                        <Badge className="bg-green-500/20 text-green-400 border-green-500/50">
                                            Active
                                        </Badge>
                                    )}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm text-gray-400">
                                <div>
                                    <span>Start Time:</span>
                                    <p className="text-white">{formatDateTime(event.start_time)}</p>
                                </div>
                                <div>
                                    <span>End Time:</span>
                                    <p className="text-white">{formatDateTime(event.end_time)}</p>
                                </div>
                                <div>
                                    <span>Duration:</span>
                                    <p className="text-white">{event.hunt_duration_minutes || 60} minutes</p>
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
