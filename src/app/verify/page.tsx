"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { safeReturn } from "@/lib/auth/redirects";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function VerifyPage() {
  const { player, domain, refreshTeam, logout } = useAuth();
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [until, setUntil] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const pending = useRef(false);
  const code = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const update = () => setSeconds(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [until]);

  async function submit(action: "send" | "confirm", input: string) {
    if (pending.current) return;
    if (action === "send" && (seconds || input.trim().split("@")[1]?.toLowerCase() !== domain)) {
      setMessage("Use your @" + domain + " email and wait for the resend timer.");
      return;
    }
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/verify/" + action, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "send" ? { email: input } : { code: input }),
        signal: AbortSignal.timeout(20000),
      });
      const result = await response.json();
      const delay = result.retry_after_seconds ?? result.resend_after_seconds;
      if (delay) setUntil(Date.now() + delay * 1000);
      setMessage(result.message + (result.attempts_left > 0 ? " Attempts left: " + result.attempts_left : ""));
      if (action === "send" && response.ok) setSent(true);
      if (action === "confirm" && response.ok) {
        const identity = await refreshTeam();
        if (!identity?.player.is_verified) setMessage("Refresh to check your verification status.");
      }
    } catch {
      setMessage("Connection interrupted. Check your email or try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <main className="flex min-h-screen items-center justify-center p-5">
    <section className="w-full max-w-md space-y-5 rounded-xl border bg-card p-6 text-card-foreground">
      <h1 className="text-xl font-semibold">{player?.is_verified ? "Email verified" : "Verify your email"}</h1>
      {player?.is_verified ? <Button onClick={() => router.replace(safeReturn(new URLSearchParams(location.search).get("redirect")))}>Continue</Button> :
        <>
          <p>Use your @{domain} address to unlock the hunt and scanner.</p>
          <form className="space-y-3" onSubmit={event => {
            event.preventDefault();
            void submit("send", String(new FormData(event.currentTarget).get("email")));
          }}>
            <Label htmlFor="email">Institutional email</Label>
            <Input id="email" name="email" required type="email" autoComplete="email" disabled={busy} />
            <Button disabled={busy || seconds > 0}>{sent ? "Resend code" : "Send code"}{seconds > 0 && " (" + seconds + "s)"}</Button>
          </form>
          <form className="space-y-3" onSubmit={event => {
            event.preventDefault();
            const value = code.current!.value;
            code.current!.value = "";
            void submit("confirm", value);
          }}>
            <Label htmlFor="code">Six-digit code</Label>
            <Input id="code" ref={code} required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" disabled={busy} />
            <Button disabled={busy}>Verify code</Button>
          </form>
          <p role="status">{busy ? "Please wait…" : message}</p>
        </>}
      <Button variant="ghost" onClick={logout}>Logout</Button>
    </section>
  </main>;
}
