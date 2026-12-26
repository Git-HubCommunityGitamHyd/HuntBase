import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_TTL_SECONDS = 600; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const OTP_MAX_SENDS_PER_HOUR = 5;

export function allowedDomain(): string {
  return (process.env.GITAM_EMAIL_DOMAIN ?? "student.gitam.edu").toLowerCase();
}

// Returns the cleaned address, or null if it isn't an address on the allowed domain.
export function normalizeGitamEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254) return null;
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (domain !== allowedDomain()) return null; // exact match, not "ends with"
  if (local.length > 64 || !/^[a-z0-9_%+-]+(?:\.[a-z0-9_%+-]+)*$/.test(local)) return null;
  return email;
}

export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function otpSecret(): string {
  const s = process.env.OTP_SECRET;
  if (!s || s.trim() !== s || s.length < 32 || s === process.env.SESSION_SECRET) throw new Error("OTP_SECRET must be set (32+ characters)");
  return s;
}

export function hashOtp(otp: string, memberId: string, email: string): string {
  return createHmac("sha256", otpSecret()).update(`${memberId}:${email}:${otp}`).digest("hex");
}

export function otpMatches(
  otp: string,
  memberId: string,
  email: string,
  storedHash: string
): boolean {
  const a = Buffer.from(hashOtp(otp, memberId, email));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Newest first, within the last hour. Delivery failures have a separate budget.
export function resendDelay(history: { createdAt: Date; failed: boolean }[], now: number) {
  let until = now;
  for (const failed of [true, false]) {
    const rows = history.filter(row => row.failed === failed);
    if (!rows.length) continue;
    until = Math.max(until, rows[0].createdAt.getTime() + (failed ? 10 : OTP_RESEND_COOLDOWN_SECONDS) * 1000);
    if (rows.length >= OTP_MAX_SENDS_PER_HOUR) {
      until = Math.max(until, rows[OTP_MAX_SENDS_PER_HOUR - 1].createdAt.getTime() + 3600000);
    }
  }
  return Math.ceil((until - now) / 1000);
}
