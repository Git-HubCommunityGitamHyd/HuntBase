"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";

const navItems = [
    { href: "/super-admin", label: "Overview", icon: "📊" },
    { href: "/super-admin/organizations", label: "Organizations", icon: "🏢" },
    { href: "/super-admin/events", label: "All Events", icon: "📅" },
    { href: "/super-admin/admins", label: "Club Admins", icon: "🛡️" },
    { href: "/super-admin/monitor", label: "Platform Monitor", icon: "📡" },
];

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const pathname = usePathname();
    const [admin, setAdmin] = useState<{ username: string; role: string } | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        async function verifySuperAdmin() {
            try {
                const res = await fetch("/api/auth/me", { signal: controller.signal });
                if (!isMountedRef.current) return;

                if (res.ok) {
                    const data = await res.json();
                    if (!isMountedRef.current) return;
                    if (data?.success && data?.admin && data.admin.role === "super_admin") {
                        setAdmin(data.admin);
                        setIsLoading(false);
                        return;
                    }
                }
                setIsLoading(false);
                router.replace(`/admin-login?redirect=${encodeURIComponent(pathname + location.search)}`);
            } catch {
                if (!isMountedRef.current) return;
                setIsLoading(false);
                router.replace(`/admin-login?redirect=${encodeURIComponent(pathname + location.search)}`);
            } finally {
                if (isMountedRef.current) {
                    clearTimeout(timeoutId);
                }
            }
        }

        verifySuperAdmin();

        return () => {
            isMountedRef.current = false;
            controller.abort();
            clearTimeout(timeoutId);
        };
    }, [router, pathname]);

    const handleLogout = async () => {
        try {
            await fetch("/api/auth/logout?role=admin", { method: "POST" });
        } catch (err) {
            console.error("Logout request failed:", err);
        } finally {
            router.replace("/admin-login");
        }
    };

    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-black">
                <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-white"></div>
            </div>
        );
    }

    if (!admin) {
        return null;
    }

    return (
        <div className="min-h-screen bg-black">
            {/* Mobile Header */}
            <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-black border-b border-white/10 z-50 flex items-center justify-between px-4">
                <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                    className="text-gray-400"
                >
                    <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                </Button>
                <h1 className="text-lg font-bold text-white">Super Admin</h1>
                <Button variant="ghost" size="sm" onClick={handleLogout} className="text-gray-400">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                    </svg>
                </Button>
            </div>

            {/* Sidebar */}
            <aside
                className={`fixed top-0 left-0 h-full w-64 bg-zinc-950 border-r border-white/10 z-40 transform lg:translate-x-0 ${
                    isSidebarOpen ? "translate-x-0" : "-translate-x-full"
                }`}
            >
                <div className="p-6 border-b border-white/10">
                    <h1 className="text-xl font-bold text-white">HuntBase Platform</h1>
                    <p className="text-xs text-emerald-400 font-semibold mt-1">👑 Super Admin Console</p>
                </div>

                <nav className="p-4 space-y-1">
                    {navItems.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setIsSidebarOpen(false)}
                            className={`flex items-center gap-3 px-4 py-3 rounded-lg ${
                                pathname === item.href
                                    ? "bg-white/10 text-white font-medium"
                                    : "text-gray-400 hover:bg-white/5 hover:text-white"
                            }`}
                        >
                            <span>{item.icon}</span>
                            <span>{item.label}</span>
                        </Link>
                    ))}
                </nav>

                <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-white/10 space-y-2">
                    <Link
                        href="/admin/events"
                        className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-400 hover:bg-white/5 hover:text-white w-full text-sm"
                    >
                        <span>🔄</span> Switch to Club Admin
                    </Link>
                    <Link
                        href="/"
                        className="flex items-center gap-3 px-4 py-3 rounded-lg text-gray-400 hover:bg-white/5 hover:text-white w-full text-sm"
                    >
                        <span>🏠</span> Back to Home
                    </Link>
                    <Button
                        variant="ghost"
                        onClick={handleLogout}
                        className="w-full justify-start text-gray-400 hover:text-red-400 hover:bg-red-500/10"
                    >
                        <svg className="h-5 w-5 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                        </svg>
                        Logout
                    </Button>
                </div>
            </aside>

            {/* Mobile Overlay */}
            {isSidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/50 z-30 lg:hidden"
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Main Content */}
            <main className="lg:ml-64 pt-16 lg:pt-0 min-h-screen">
                <div className="p-6">{children}</div>
            </main>
        </div>
    );
}
