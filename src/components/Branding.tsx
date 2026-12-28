"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { AssetType, Branding } from "@/lib/branding";
import { useTheme } from "@/contexts/ThemeContext";

export function BrandImage({ src, kind, fallback = null }: {
  src?: string | null; kind: AssetType; fallback?: ReactNode;
}) {
  return <RecoverableImage key={src} src={src} kind={kind} fallback={fallback} />;
}

function RecoverableImage({src,kind,fallback}: {src?:string|null,kind:AssetType,fallback:ReactNode}) {
  const [failed, setFailed] = useState<string>();
  if (!src || src === failed) return fallback;
  const logo = kind === "logo";
  return (
    <Image unoptimized src={src} alt={logo ? "Organization logo" : "Organization banner"}
      width={logo ? 32 : 800} height={logo ? 32 : 200}
      className={logo ? "size-8 shrink-0 rounded-full object-contain" : "w-full aspect-[4/1] rounded-lg object-cover"}
      onError={() => setFailed(src)} />
  );
}

export function PlayerBranding({ branding, compact = false }: { branding?: Branding; compact?: boolean }) {
  const { organization } = useTheme();
  const brand = branding ?? organization;
  if (!brand || (!brand.logo && (!brand.banner || compact))) return null;
  return (
    <div className="space-y-2">
      {!compact && <BrandImage kind="banner" src={brand.banner} />}
      {brand.logo && (
        <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
          <BrandImage kind="logo" src={brand.logo} />
          <span className="truncate">{brand.name}</span>
        </div>
      )}
    </div>
  );
}
