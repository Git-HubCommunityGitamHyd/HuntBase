// Only navigate to known application pages after authentication.
export function safeReturn(value: string | null, admin = false, root = false) {
  const fallback = admin ? (root ? "/super-admin" : "/admin/events") : "/hunt";
  const url = localPath(value);
  if (!url) return fallback;
  const path = url.split(/[?#]/)[0];
  const allowed = admin ? /^\/(admin|super-admin)(\/[a-z-]+)?$/ : /^\/(hunt|scan|progress)$/;
  return allowed.test(path) ? url : fallback;
}

function localPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (/[\\\s\u0000-\u001f\u007f]/.test(value) || /%(?![\da-f]{2})/i.test(value)) return null;
  const path = value.split(/[?#]/)[0];
  if (/%(?:2f|5c|25|0a|0d)/i.test(path)) return null;
  const url = new URL(value, "https://local.invalid");
  if (url.pathname !== path || url.pathname.startsWith("//")) return null;
  return url.pathname + url.search + url.hash;
}

export function decoyDestination(value: unknown, approvedHosts: string) {
  if (typeof value !== "string") return null;
  if (value.startsWith("/")) {
    const local = localPath(value);
    if (!local || !/^\/(?:hunt|progress|scan|login|register)?(?:[?#]|$)/.test(local)) return null;
    return local;
  }
  if (!/^https:\/\/[a-z0-9.-]+(?:[/?#]|$)/i.test(value) ||
      /[\\\s\u0000-\u001f\u007f]/.test(value) || /%(?![\da-f]{2})/i.test(value)) return null;
  try {
    const url = new URL(value);
    const hosts = approvedHosts.split(",").map(host => host.trim().toLowerCase()).filter(Boolean);
    if (!hosts.every(host => /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/.test(host))) return null;
    if (!hosts.includes(url.hostname) || url.username || url.password || url.port) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function adminReturn(value: string | null, role: string) {
  const root = role === "super_admin";
  const path = safeReturn(value,true,root);
  if (path.startsWith("/super-admin") && !root) return "/admin/events";
  if (root && path.split(/[?#]/)[0] === "/admin/theme") return "/super-admin/organizations";
  return path;
}
