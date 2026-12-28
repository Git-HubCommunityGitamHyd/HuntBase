"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function Setup() {
  const [error, setError] = useState("");
  return (
    <form
      className="mx-auto max-w-md space-y-4 p-8"
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (data.get("password") !== data.get("confirm")) return setError("Passwords must match");
        try {
          const res = await fetch("/api/auth/admin-setup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: location.hash.slice(1), password: data.get("password") }),
          });
          if (res.ok) location.replace("/admin-login");
          else
            setError(
              res.status === 429 ? "Too many requests. Try later." : "Setup unavailable. Request a new link.",
            );
        } catch {
          setError("Connection failed. Retry.");
        }
      }}
    >
      <h1>Set up HuntBase administrator access</h1>
      <label>
        New password (12-128 characters)
        <Input
          type="password"
          autoComplete="new-password"
          name="password"
          minLength={12}
          maxLength={128}
          required
        />
      </label>
      <label>
        Repeat password
        <Input type="password" autoComplete="new-password" name="confirm" required />
      </label>
      <p role="alert">{error}</p>
      <Button>Activate account</Button>
    </form>
  );
}
