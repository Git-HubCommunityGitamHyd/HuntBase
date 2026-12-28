"use client";

import { useEffect, useState, useRef, useCallback, Suspense } from "react";
import { decoyDestination } from "@/lib/auth/redirects";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import type { Team } from "@/lib/types";
import Link from "next/link";
import { useGame } from "@/lib/gameplay/use-game";
import { useAuth } from "@/contexts/AuthContext";
import { PlayerBranding } from "@/components/Branding";

function ScanContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { team, isLoading: authLoading } = useAuth();
    const [localTeam, setLocalTeam] = useState<Team | null>(null);
    const [isScanning, setIsScanning] = useState(false);
    const [result, setResult] = useState<{ success: boolean; message: string; pointsEarned?: number } | null>(null);
    const [isProcessing, setIsProcessing] = useState(false);
    const [manualCode, setManualCode] = useState("");
    const [showManualInput, setShowManualInput] = useState(false);
    const mounted = useRef(true);
    const [blocked,setBlocked] = useState(false);
    const locked = useRef(false);
    const cameraGeneration = useRef(0);
    const queue = useRef(Promise.resolve());
    const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const scannerRef = useRef<HTMLDivElement>(null);
    const html5QrCodeRef = useRef<{ isScanning?: boolean; stop: () => Promise<void>; clear: () => void } | null>(null);
    const lastScannedRef = useRef<string>("");
    const autoProcessedRef = useRef<boolean>(false);

    const cameraStream = useRef<MediaStream | null>(null);
    const release = useCallback(async () => {
        if (html5QrCodeRef.current) {
            try {
                const scanner = html5QrCodeRef.current;
                if (scanner.isScanning) {
                    await scanner.stop();
                }
                scanner.clear();
            } catch (error) {
                console.warn("Scanner cleanup notice:", error);
            } finally {
                cameraStream.current?.getTracks().forEach(track => track.stop());
                cameraStream.current = null;
                html5QrCodeRef.current = null;
            }
        }
    }, []);

    const stopScanner = useCallback(() => {
        cameraGeneration.current++;
        queue.current = queue.current.then(release);
        return queue.current;
    }, [release]);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            clearTimeout(timeout.current);
            void stopScanner();
        };
    }, [stopScanner]);

    const processQRCode = useCallback(async (rawText: string) => {
        if (!rawText || locked.current) return;

        // Extract clean token
        let token = rawText.trim();
        try {
            if (token.includes("token=")) {
                const dummyUrl = token.startsWith("http://") || token.startsWith("https://") 
                    ? token 
                    : `http://localhost/?${token.includes("?") ? token.split("?")[1] : token}`;
                const parsed = new URL(dummyUrl);
                token = parsed.searchParams.get("token") || token;
            }
        } catch {
            // Keep token as is
        }

        // Debounce: ignore same token within 3 seconds
        if (lastScannedRef.current === token) return;
        lastScannedRef.current = token;

        // Lock scanning & halt camera
        locked.current = true;
        setBlocked(true);
        setIsProcessing(true);
        await stopScanner();
        setIsScanning(false);

        // Haptic feedback if supported
        if (typeof window !== "undefined" && "vibrate" in navigator) {
            try {
                navigator.vibrate([80, 40, 80]);
            } catch {
                // Ignore if not permitted
            }
        }

        const activeTeam = localTeam || team;
        if (!activeTeam) {
            setResult({ success: false, message: "Please log in with your team account first." });
            setIsProcessing(false);
            lastScannedRef.current = "";
            locked.current = false; setBlocked(false);
            return;
        }

        try {
            const response = await fetch("/api/scan", {
                signal: AbortSignal.timeout(15000),
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, team_id: activeTeam.id }),
            });

            const data = await response.json();
            if (!mounted.current) return;

            // Handle fake QR codes (rickrolls)
            if (data.isFake && data.redirect_url) {
                setResult({ success: false, message: data.message });
                timeout.current = setTimeout(() => {
                    const destination = decoyDestination(data.redirect_url, data.redirect_url.match(/^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i)?.[1] ?? "");
                    if (destination) window.location.assign(destination);
                }, 1500);
                return;
            }

            setResult(data);

            if (data.success) {
                const updatedTeam = { 
                    ...activeTeam, 
                    score: data.newScore ?? activeTeam.score, 
                    current_step: data.nextStep ?? activeTeam.current_step 
                };
                setLocalTeam(updatedTeam);

                timeout.current = setTimeout(() => {
                    router.push("/hunt");
                }, 1800);
            } else {
                // For non-fatal errors (e.g. wrong clue), allow trying again after delay
                timeout.current = setTimeout(() => {
                    locked.current = false; setBlocked(false);
                    lastScannedRef.current = "";
                }, 3000);
            }
        } catch (error) {
            if (!mounted.current) return;
            console.error("Scan processing error:", error);
            setResult({ success: false, message: "Network error processing QR code. Please check your connection." });
            timeout.current = setTimeout(() => {
                locked.current = false; setBlocked(false);
                lastScannedRef.current = "";
            }, 3000);
        } finally {
            setIsProcessing(false);
        }
    }, [stopScanner, localTeam, team, router]);

    // Handle authentication & URL token auto-scan
    useEffect(() => {
        if (authLoading) return;

        const tokenFromUrl = searchParams.get("token");

        if (!team) {
            // Save redirect so user is brought back directly to this scan after login
            const redirectUrl = tokenFromUrl 
                ? `/scan?token=${encodeURIComponent(tokenFromUrl)}` 
                : "/scan";
            router.push(`/login?redirect=${encodeURIComponent(redirectUrl)}`);
            return;
        }

        setLocalTeam(team);

        // Auto-process if user opened a scan link via native camera
        if (tokenFromUrl && !autoProcessedRef.current) {
            autoProcessedRef.current = true;
            processQRCode(tokenFromUrl);
        }
    }, [authLoading, team, router, searchParams, processQRCode, stopScanner]);

    const startScanner = () => {
        if (!scannerRef.current || locked.current) return;
        const generation = ++cameraGeneration.current;
        queue.current = queue.current.then(async () => {
            if (generation !== cameraGeneration.current) return;

            setResult(null);
            setIsScanning(true);

            try {
                await release();

                const { Html5Qrcode } = await import("html5-qrcode");
                if (generation !== cameraGeneration.current) return;
                const reader = scannerRef.current;
                const html5QrCode = new Html5Qrcode("qr-reader");
                html5QrCodeRef.current = html5QrCode;

                const config = {
                    fps: 15,
                    qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
                        const edgeSize = Math.min(viewfinderWidth, viewfinderHeight);
                        const boxSize = Math.floor(edgeSize * 0.72);
                        return { width: boxSize, height: boxSize };
                    },
                    aspectRatio: 1.0,
                };

                await html5QrCode.start(
                    { facingMode: "environment" },
                    config,
                    (decodedText: string) => {
                        if (generation === cameraGeneration.current) void processQRCode(decodedText);
                    },
                    () => {
                        // Silent detection frame error
                    }
                );
                const stream = reader?.querySelector("video")?.srcObject;
                if (stream instanceof MediaStream) cameraStream.current = stream;
                if (generation !== cameraGeneration.current) await release();
            } catch (error: unknown) {
                await release();
                if (generation !== cameraGeneration.current) return;
                const isNotAllowed = /NotAllowedError|permission denied/i.test(String(error));
                console.error("Camera startup error:", error);
                const msg = isNotAllowed
                    ? "Camera permission denied. Please allow camera access in your browser settings."
                    : "Unable to access back camera. You can enter the code manually below.";
                setResult({ success: false, message: msg });
                setIsScanning(false);
            }
        });
    };

    return (
        <div className="min-h-screen bg-background text-foreground p-4 flex flex-col justify-between">
            <div className="max-w-md w-full mx-auto space-y-5">
                <PlayerBranding compact />
                {/* Header */}
                <div className="flex items-center justify-between pt-2">
                    <Button
                        variant="ghost"
                        onClick={() => {
                            stopScanner();
                            router.push("/hunt");
                        }}
                        className="text-muted-foreground hover:text-accent-foreground pl-0"
                    >
                        ← Back to Clues
                    </Button>
                    <span className="min-w-0 [overflow-wrap:anywhere] text-xs uppercase tracking-wider font-semibold text-accent bg-card border border-border px-2.5 py-1 rounded-full">
                        {localTeam?.team_name || "HuntBase Scanner"}
                    </span>
                </div>

                <div className="text-center space-y-1">
                    <h1 className="text-2xl font-black tracking-tight text-foreground">Scan Checkpoint</h1>
                    <p className="text-xs text-muted-foreground">Scan the QR code at your current target location</p>
                </div>

                {/* Status / Alert Display */}
                {result && (
                    <Alert
                        className={
                            result.success
                                ? "bg-emerald-950/80 border-emerald-500/50 text-emerald-300 shadow-lg shadow-emerald-950/40"
                                : "bg-red-950/80 border-red-500/50 text-red-300 shadow-lg shadow-red-950/40"
                        }
                    >
                        <AlertDescription className="flex items-center gap-2 font-medium text-sm">
                            {result.success ? (
                                <>
                                    <span className="text-lg">✅</span>
                                    <span>{result.message}</span>
                                </>
                            ) : (
                                <>
                                    <span className="text-lg">⚠️</span>
                                    <span>{result.message}</span>
                                </>
                            )}
                        </AlertDescription>
                    </Alert>
                )}

                {/* Scanner Viewport */}
                <Card className="bg-card rounded-lg border-border overflow-hidden relative shadow-2xl">
                    <CardContent className="p-0 relative">
                        <div
                            id="qr-reader"
                            ref={scannerRef}
                            className="w-full aspect-square bg-card flex items-center justify-center overflow-hidden"
                        />

                        {/* Standby State Graphic when not scanning */}
                        {!isScanning && !isProcessing && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/90 p-6 text-center space-y-4">
                                <div className="w-16 h-16 rounded-lg bg-card border border-border flex items-center justify-center text-3xl">
                                    📷
                                </div>
                                <div className="space-y-1">
                                    <p className="text-sm font-semibold text-foreground">Camera Ready</p>
                                    <p className="text-xs text-muted-foreground max-w-xs">
                                        Tap below to activate your phone camera and scan the location QR.
                                    </p>
                                </div>
                            </div>
                        )}

                        {/* Processing Loading Overlay */}
                        {isProcessing && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/80 backdrop-blur-sm p-6 text-center space-y-3 z-20">
                                <div className="w-10 h-10 border-3 border-primary border-t-transparent rounded-full animate-spin" />
                                <p className="text-sm font-bold text-accent">Validating Checkpoint...</p>
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* Primary Action Button */}
                <div className="space-y-3">
                    {result?.success ? (
                        <div className="text-center py-3 bg-emerald-950/40 border border-emerald-500/30 rounded-lg animate-pulse">
                            <p className="text-emerald-400 font-semibold text-sm">Redirecting to next clue...</p>
                        </div>
                    ) : result && !result.success ? (
                        <Button
                            onClick={() => {
                                setResult(null);
                                startScanner();
                            }}
                            disabled={blocked}
                            className="w-full h-13 text-base font-bold rounded-lg shadow-lg"
                        >
                            🔄 Try Scanning Again
                        </Button>
                    ) : !isScanning ? (
                        <Button
                            onClick={startScanner}
                            disabled={blocked}
                            className="w-full h-13 text-base font-bold rounded-lg shadow-lg transition-transform active:scale-[0.98]"
                        >
                            Start Camera Scanner
                        </Button>
                    ) : (
                        <Button
                            onClick={async () => {
                                await stopScanner();
                                setIsScanning(false);
                            }}
                            variant="secondary"
                            disabled={blocked}
                            className="w-full h-13 text-base rounded-lg"
                        >
                            Pause Camera
                        </Button>
                    )}
                </div>

                {/* Manual Code Input Option */}
                <div className="pt-2 border-t border-border">
                    <Button
                        variant="ghost"
                        onClick={() => setShowManualInput(!showManualInput)}
                        className="w-full text-muted-foreground text-xs hover:text-accent-foreground"
                    >
                        {showManualInput ? "▲ Hide manual entry" : "▼ Can't scan? Enter code manually"}
                    </Button>

                    {showManualInput && (
                        <div className="mt-3 space-y-2 p-3 bg-card/80 border border-border rounded-lg">
                            <p className="text-xs text-muted-foreground font-medium">
                                If the physical QR is damaged, enter the token text printed below the QR code:
                            </p>
                            <div className="flex gap-2">
                                <Input
                                    value={manualCode}
                                    onChange={(e) => setManualCode(e.target.value)}
                                    placeholder="e.g. QR_ABC12345678"
                                    className="bg-background dark:bg-background border-border text-foreground font-mono text-sm uppercase"
                                />
                                <Button
                                    onClick={() => {
                                        if (manualCode.trim()) {
                                            void processQRCode(manualCode.trim());
                                        }
                                    }}
                                    disabled={blocked || !manualCode.trim() || isProcessing || !!result?.success}
                                    className="rounded-lg font-bold"
                                >
                                    Verify
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {/* Footer status */}
            <div className="text-center py-3 text-[11px] text-muted-foreground">
                HuntBase Engine • Secure Scavenger Hunt System
            </div>
        </div>
    );
}

export default function ScanPage() {
    const { data, error, retry } = useGame(true);
    if (error) return <Button onClick={retry}>Scanner unavailable. Retry</Button>;
    if (!data) return <p role="status">Checking hunt…</p>;
    if (data.state !== "active" || data.team.is_disqualified) {
        return <main className="p-6 space-y-4">
            <PlayerBranding />
            <p role="status">{data.team.is_disqualified ? "Team disqualified" : {
                active: "Hunt active", waiting: "Waiting for the hunt to start", paused: "Hunt paused", completed: "Hunt complete",
                stopped: "Hunt stopped", unassigned: "Waiting for clues",
            }[data.state]}</p>
            <Link href="/hunt">Return to hunt</Link>
        </main>;
    }
    return (
        <Suspense fallback={<div className="min-h-screen bg-background text-foreground p-6 flex items-center justify-center">Loading scanner...</div>}>
            <ScanContent />
        </Suspense>
    );
}
