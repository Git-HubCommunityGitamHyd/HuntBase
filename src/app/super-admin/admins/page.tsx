"use client";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Admin = {
  id: string;
  username: string;
  fullName: string;
  email: string;
  organizationId: string | null;
  role: string;
  isActive: boolean;
  pending: boolean;
};
const endpoint = "/api/super-admin/admins";

export default function Administrators() {
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([]);
  const [editing, setEditing] = useState<Admin>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const [accounts, clubs] = await Promise.all(
        [endpoint, "/api/super-admin/organizations"].map((url) => fetch(url).then((r) => r.json())),
      );
      if (!accounts.success || !clubs.success) throw new Error();
      setAdmins(accounts.data);
      setOrgs(clubs.data);
    } catch {
      setMessage("Could not load accounts. Refresh to retry.");
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function save(body: object, method: string) {
    setBusy(true);
    try {
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (res.ok) setEditing(undefined);
      setMessage(
        result.message ||
          (res.ok ? (method === "PUT" ? "Changes saved" : "Setup email requested") : "Check the account details"),
      );
      await refresh();
    } catch {
      setMessage("Connection failed. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5 text-white">
      <h1 className="text-3xl font-bold">Administrators</h1>
      <form
        key={editing?.id ?? "new"}
        className="grid gap-4 rounded-xl border border-white/15 p-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (
            data.get("role") === "super_admin" &&
            editing?.role !== "super_admin" &&
            !confirm("Grant platform-wide superadmin access?")
          )
            return;
          void save(
            { ...Object.fromEntries(data), id: editing?.id, isActive: data.has("active") },
            editing ? "PUT" : "POST",
          );
        }}
      >
        <label>
          Full name
          <Input name="fullName" defaultValue={editing?.fullName} required />
        </label>
        <label>
          Username
          <Input name="username" defaultValue={editing?.username} required />
        </label>
        <label>
          Email
          <Input name="email" type="email" readOnly={!!editing} defaultValue={editing?.email} required />
        </label>
        <label>
          Role
          <select className="block bg-zinc-900 p-2" name="role" defaultValue={editing?.role}>
            <option value="club_admin">Club administrator</option>
            <option value="super_admin">Superadmin</option>
          </select>
        </label>
        <label>
          Organization for club access
          <select
            className="block bg-zinc-900 p-2"
            name="organizationId"
            defaultValue={editing?.organizationId ?? ""}
          >
            <option value="">Select organization</option>
            {orgs.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        {editing && (
          <label>
            <input type="checkbox" name="active" defaultChecked={editing.isActive} /> Active
          </label>
        )}
        <Button disabled={busy}>{editing ? "Save administrator" : "Email setup link"}</Button>
        {editing && (
          <Button type="button" onClick={() => setEditing(undefined)}>
            Cancel
          </Button>
        )}
      </form>
      <p role="status">{message}</p>
      {admins.map((a) => (
        <div key={a.id} className="flex flex-wrap justify-between gap-3 border-b border-white/15 pb-3">
          <div>
            {a.fullName} ({a.username}) / {a.email}
            <p className="text-zinc-400">
              {a.role} / {orgs.find((o) => o.id === a.organizationId)?.name ?? "Platform"} /{" "}
              {a.pending ? "Awaiting setup" : a.isActive ? "Active" : "Disabled"}
            </p>
          </div>
          {a.pending ? (
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => save({ id: a.id, cancel: true }, "PUT")}>
                Invalidate link
              </Button>
              <Button disabled={busy} onClick={() => save({ resend: true, id: a.id }, "POST")}>
                Resend setup
              </Button>
            </div>
          ) : (
            <Button disabled={busy} onClick={() => setEditing(a)}>
              Edit
            </Button>
          )}
        </div>
      ))}
    </div>
  );
}
