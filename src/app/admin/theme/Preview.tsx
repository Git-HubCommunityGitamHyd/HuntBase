import { useState } from "react";
import { BrandImage } from "@/components/Branding";
import type { Branding } from "@/lib/branding";
import { Compass, ScanLine, Trophy, Lightbulb } from "lucide-react";
import { ink, type Theme } from "@/lib/theme";

export function Preview({ theme, organization }: { theme: Theme; organization: Branding }) {
  const [next, setNext] = useState(false);
  const { primary_color: primary, secondary_color: secondary, accent_color: accent,
    card_color: card, border_radius: borderRadius } = theme;
  return (
    <section aria-label="Live mobile preview" className="mx-auto w-full max-w-[350px] lg:sticky lg:top-6">
      <div className="mb-4 flex items-center justify-between text-sm font-medium">
        Live preview <span className="text-xs text-zinc-400">Demo content</span>
      </div>
      <div className="rounded-[2.6rem] border-[7px] border-zinc-800 p-5 shadow-xl ring-1 ring-zinc-700"
        style={{ backgroundColor: theme.background_color, color: theme.text_color,
          fontFamily: theme.font_family + ", var(--font-geist-sans), sans-serif" }}>
        <div className="mx-auto mb-6 h-1.5 w-16 rounded-full bg-current opacity-20" />
        <div className="flex items-center gap-2 text-sm font-semibold">
          <BrandImage kind="logo" src={organization.logo}
            fallback={<Compass size={30} color={accent} className="shrink-0" />} />
          <span className="truncate">{organization.name}</span>
        </div>
        {organization.banner && <div className="mt-4"><BrandImage kind="banner" src={organization.banner} /></div>}
        <h3 className="mt-8 text-2xl font-bold tracking-tight">The Lost Compass</h3>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
          <span>{next ? 3 : 2} of 6 solved</span>
          <span className="flex items-center gap-1" style={{ color: accent }}>
            <Trophy size={16} /> {next ? 300 : 200} pts
          </span>
        </div>
        <div className="mt-2 flex gap-1" aria-hidden>
          {Array.from({ length: 6 }, (_, i) =>
            <div key={i} className="h-1.5 flex-1 rounded-full"
              style={{ backgroundColor: i < (next ? 3 : 2) ? primary : secondary }} />)}
        </div>
        <div className="my-6 border p-4" style={{ backgroundColor: card, borderColor: secondary, borderRadius }}>
          <div className="flex items-center gap-2 text-xs font-bold tracking-widest" style={{ color: accent }}>
            <Lightbulb size={18} /> CLUE {next ? "04" : "03"}
          </div>
          <p className="mt-4 text-base leading-relaxed">
            {next ? "I follow you in sunshine and disappear in darkness. What am I?" :
              "I have a face and two hands, but no arms or legs. What am I?"}
          </p>
        </div>
        <button type="button" onClick={() => setNext(!next)}
          className="flex w-full items-center justify-center gap-2 py-3 text-sm font-bold"
          style={{ backgroundColor: primary, color: ink(primary), borderRadius }}>
          <ScanLine size={18} /> {next ? "Restart demo" : "Try demo scan"}
        </button>
        <div className="mx-auto mt-8 h-1 w-24 rounded-full bg-current opacity-40" />
      </div>
    </section>
  );
}
