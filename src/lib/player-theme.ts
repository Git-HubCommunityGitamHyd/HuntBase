import type { CSSProperties } from "react";
import { ink, playerTheme, type Theme } from "./theme";

// React owns the scope and removes its variables with the player subtree.
export function themeScope(theme?: Theme): { "data-player-theme"?: string; style?: CSSProperties } {
  return theme ? { "data-player-theme": "", style: themeTokens(theme) as CSSProperties } : {};
}

export function themeTokens(value: Theme) {
  const theme = playerTheme(value);
  return {
    "--background": theme.background_color,
    "--foreground": theme.text_color,
    "--card": theme.card_color,
    "--card-foreground": theme.text_color,
    "--primary": theme.primary_color,
    "--primary-foreground": ink(theme.primary_color),
    "--secondary": theme.secondary_color,
    "--secondary-foreground": ink(theme.secondary_color),
    "--accent": theme.accent_color,
    "--accent-foreground": ink(theme.accent_color),
    "--border": theme.secondary_color,
    "--input": theme.secondary_color,
    "--ring": theme.accent_color,
    "--muted-foreground": "color-mix(in srgb, var(--foreground) 75%, transparent)",
    "--radius": theme.border_radius,
    "--player-font": theme.font_family + ", var(--font-geist-sans), sans-serif",
  };
}
