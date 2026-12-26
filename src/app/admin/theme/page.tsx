"use client";

import { useEffect, useState } from "react";
import { Check, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { colorKeys, colors, fonts, isHex, isTheme, presets, radii, type ColorKey, type Theme } from "@/lib/theme";
import type { Branding, AssetType } from "@/lib/branding";
import { BrandingUpload } from "./BrandingUpload";
import { Preview } from "./Preview";

async function requestTheme(theme?: Theme, signal?: AbortSignal) {
  const response = await fetch("/api/admin/theme", {
    signal, cache: "no-store",
    ...(theme && {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(theme),
    }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !isTheme(data?.theme)) {
    throw new Error(data?.message || "Could not access theme settings. Please retry.");
  }
  return data as { theme: Theme; organization?: Branding };
}

export default function ThemePage() {
  const [saved, setSaved] = useState<Theme>();
  const [draft, setDraft] = useState<Theme>();
  const [organization, setOrganization] = useState<Branding>();
  const [previews, setPreviews] = useState<Partial<Record<AssetType, string>>>({});
  const [invalid, setInvalid] = useState<Partial<Record<ColorKey, string>>>({});
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    requestTheme(undefined, controller.signal).then(data => {
      if (controller.signal.aborted) return;
      if (!data.organization) throw new Error("Organization unavailable.");
      setOrganization(data.organization);
      setSaved(data.theme);
      setDraft(data.theme);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [attempt]);

  if (!saved || !draft || !organization) {
    return error ? <div role="alert">{error}
      <Button className="ml-3" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</Button>
    </div> : <p role="status">Loading theme…</p>;
  }

  const hasErrors = Object.keys(invalid).length > 0;
  const dirty = hasErrors || (Object.keys(saved) as (keyof Theme)[]).some(k => saved[k] !== draft[k]);

  function change(theme: Theme, errors: typeof invalid = {}) {
    setError("");
    setSuccess(false);
    setDraft(theme);
    setInvalid(errors);
  }

  function editColor(key: ColorKey, value: string) {
    if (!draft) return;
    // Keep incomplete input visible while the preview uses the last valid color.
    const errors = { ...invalid };
    const theme: Theme = { ...draft, preset_id: "custom" };
    if (isHex(value)) {
      delete errors[key];
      theme[key] = value;
    } else {
      errors[key] = value;
    }
    change(theme, errors);
  }

  async function save() {
    if (!draft || !dirty || hasErrors || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await requestTheme(draft);
      setSaved(result.theme);
      setDraft(result.theme);
      setSuccess(true);
    } catch {
      setError("Save failed. Your edits are still here. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  const choices = [...Object.values(presets), { name: "Custom", theme: { ...draft, preset_id: "custom" as const } }];
  return (
    <div className="mx-auto max-w-6xl text-white">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Theme customizer</h1>
      <p className="mt-1 mb-7 text-sm text-zinc-400">Choose a starting palette or tailor the player experience for {organization.name}.</p>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,34%)]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-white/10 bg-zinc-950 p-4 sm:p-5">
            <h2 className="font-semibold">Club branding</h2>
            <p className="mt-1 mb-4 text-sm text-zinc-400">
              PNG, JPEG or WebP up to 5 MiB and 16 megapixels. Uploads publish separately from theme changes.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {(["logo", "banner"] as const).map(kind => (
                <BrandingUpload key={kind} kind={kind} saved={organization[kind]}
                  onPreview={url => setPreviews(previous => {
                    const next = { ...previous };
                    if (url) next[kind] = url;
                    else delete next[kind];
                    return next;
                  })}
                  onSaved={url => setOrganization(previous => previous && { ...previous, [kind]: url })} />
              ))}
            </div>
          </section>
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-white/10 bg-zinc-950 p-4 sm:p-5">
            <h2 className="mb-4 font-semibold">Presets</h2>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
              {choices.map(({ name, theme }) => {
                const selected = theme.preset_id === draft.preset_id;
                return (
                  <button key={name} type="button" aria-pressed={selected}
                    onClick={() => change(theme, name === "Custom" ? invalid : {})}
                    className="rounded-xl border border-white/15 p-3 text-left text-sm font-medium hover:border-white/50 aria-pressed:border-white aria-pressed:bg-white/10">
                    <span className="mb-3 flex items-center justify-between">
                      {name === "Custom" ? <SlidersHorizontal size={20} /> :
                        <span className="flex -space-x-1">
                          {[theme.primary_color, theme.secondary_color, theme.accent_color].map(c =>
                            <span key={c} className="size-5 rounded-full ring-1 ring-zinc-900" style={{ backgroundColor: c }} />)}
                        </span>}
                      {selected && <Check size={16} />}
                    </span>
                    {name}
                  </button>
                );
              })}
            </div>
          </section>
          <section className="rounded-2xl border border-white/10 bg-zinc-950 p-4 sm:p-5">
            <h2 className="font-semibold">Colors & style</h2>
            <p className="mt-1 text-sm text-zinc-400">Editing any value switches to Custom.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {colorKeys.map(key => (
                <div key={key}>
                  <label className="text-sm" htmlFor={key}>{colors[key]}</label>
                  <div className="mt-1.5 flex gap-2">
                    <input type="color" aria-label={colors[key] + " picker"} value={draft[key]}
                      className="size-10 shrink-0 cursor-pointer rounded-md border border-white/15 bg-transparent p-0.5"
                      onChange={e => editColor(key, e.target.value)} />
                    <Input id={key} className="h-10 font-mono" value={invalid[key] ?? draft[key]}
                      aria-invalid={key in invalid} aria-describedby={key in invalid ? key + "-error" : undefined}
                      spellCheck={false} onChange={e => editColor(key, e.target.value)} />
                  </div>
                  {key in invalid && <p id={key + "-error"} className="mt-1 text-xs text-red-300">Use six hex digits, e.g. #10b981.</p>}
                </div>
              ))}
              {(["font_family", "border_radius"] as const).map(key => (
                <label key={key} className="text-sm">{key === "font_family" ? "Font" : "Corner radius"}
                  <select className="mt-1.5 block h-10 w-full rounded-md border border-white/15 bg-zinc-900 px-2"
                    value={draft[key]} onChange={e => change({ ...draft, preset_id: "custom", [key]: e.target.value }, invalid)}>
                    {(key === "font_family" ? fonts : radii).map(value => <option key={value}>{value}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </section>
          {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span role="status" className="mr-auto text-sm text-zinc-400">
              {success ? "Theme saved" : dirty ? "Unsaved changes" : ""}
            </span>
            <Button variant="outline" disabled={!dirty} onClick={() => change(saved)}><RotateCcw /> Reset</Button>
            <Button disabled={!dirty || hasErrors || saving} onClick={save}>{saving ? "Saving…" : "Save theme"}</Button>
          </div>
        </fieldset>
        </div>
        <Preview theme={draft} organization={{ ...organization, ...previews }} />
      </div>
    </div>
  );
}
