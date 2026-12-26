import type { ThemeConfig, ThemePreset } from "./types";

export const colors = {
  primary_color: "Primary",
  secondary_color: "Secondary",
  accent_color: "Accent",
  background_color: "Background",
  card_color: "Card",
  text_color: "Text",
};

export type ColorKey = keyof typeof colors;
export const colorKeys = Object.keys(colors) as ColorKey[];
export type Theme = Pick<ThemeConfig, ColorKey | "preset_id" | "font_family" | "border_radius">;
export const fonts = ["Inter", "Georgia", "Arial", "Courier New"];
export const radii = ["0rem", "0.25rem", "0.375rem", "0.5rem", "0.75rem", "1rem", "1.5rem"];

export const presets = {
  "cyber-matrix": {
    name: "Cyber Matrix",
    theme: {
      preset_id: "cyber-matrix",
      primary_color: "#10b981",
      secondary_color: "#064e3b",
      accent_color: "#34d399",
      background_color: "#09090b",
      card_color: "#18181b",
      text_color: "#fafafa",
      border_radius: "0.5rem",
      font_family: "Inter",
    },
  },
  "neon-pulse": {
    name: "Neon Pulse",
    theme: {
      preset_id: "neon-pulse",
      primary_color: "#8b5cf6",
      secondary_color: "#4c1d95",
      accent_color: "#a78bfa",
      background_color: "#0f051d",
      card_color: "#1e1033",
      text_color: "#f5f3ff",
      border_radius: "0.75rem",
      font_family: "Inter",
    },
  },
  "parchment-quest": {
    name: "Parchment Quest",
    theme: {
      preset_id: "parchment-quest",
      primary_color: "#d97706",
      secondary_color: "#78350f",
      accent_color: "#fbbf24",
      background_color: "#1c140d",
      card_color: "#291b12",
      text_color: "#fef3c7",
      border_radius: "0.375rem",
      font_family: "Inter",
    },
  },
  "arcade-80s": {
    name: "Arcade 80s",
    theme: {
      preset_id: "arcade-80s",
      primary_color: "#06b6d4",
      secondary_color: "#164e63",
      accent_color: "#22d3ee",
      background_color: "#080b11",
      card_color: "#111827",
      text_color: "#e0f2fe",
      border_radius: "1rem",
      font_family: "Inter",
    },
  },
  "minimalist-mono": {
    name: "Minimalist Mono",
    theme: {
      preset_id: "minimalist-mono",
      primary_color: "#e4e4e7",
      secondary_color: "#3f3f46",
      accent_color: "#ffffff",
      background_color: "#09090b",
      card_color: "#121215",
      text_color: "#f4f4f5",
      border_radius: "0.25rem",
      font_family: "Inter",
    },
  },
} satisfies Record<Exclude<ThemePreset, "custom">, { name: string; theme: Theme }>;

export const defaultTheme: Theme = presets["cyber-matrix"].theme;

// The original PostgreSQL check constraint calls Neon Pulse "neon-kahoot".
export function normalizePreset(theme: unknown) {
  if (theme && typeof theme === "object" && "preset_id" in theme && theme.preset_id === "neon-kahoot") {
    return { ...theme, preset_id: "neon-pulse" };
  }
  return theme;
}

export function playerTheme(value: unknown): Theme {
  const theme = normalizePreset(value);
  return isTheme(theme) ? theme : defaultTheme;
}

export function ink(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return r * 0.2126 + g * 0.7152 + b * 0.0722 > 0.179 ? "#000" : "#fff";
}

export function isHex(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function isTheme(value: unknown): value is Theme {
  if (!value || typeof value !== "object") return false;
  const t = value as Theme;
  return Object.keys(t).length === Object.keys(defaultTheme).length &&
    typeof t.preset_id === "string" &&
    (t.preset_id === "custom" || Object.hasOwn(presets, t.preset_id)) &&
    fonts.includes(t.font_family) && radii.includes(t.border_radius) &&
    colorKeys.every(key => isHex(t[key]));
}
