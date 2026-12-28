export function configuredAppOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const local = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if ((url.protocol !== "https:" && !local) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    if (process.env.NODE_ENV === "production" && /^(localhost\.?|.*\.localhost\.?|127\..*|0\.0\.0\.0|\[::1\])$/i.test(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

export function runtimeOrigin() {
  const env = process.env;
  return configuredAppOrigin(env.APP_ORIGIN ?? env.NEXT_PUBLIC_APP_URL);
}
