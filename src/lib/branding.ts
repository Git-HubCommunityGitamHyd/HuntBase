export const maxImageBytes = 5 * 1024 * 1024;
export const imageTypes = ["image/png", "image/jpeg", "image/webp"];
export type AssetType = "logo" | "banner";
export type Branding = { name: string; logo: string | null; banner: string | null };

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assetUrl(value: unknown) {
  const prefix = "/api/assets/";
  return typeof value === "string" && value.startsWith(prefix) && uuidPattern.test(value.slice(prefix.length))
    ? value : null;
}
