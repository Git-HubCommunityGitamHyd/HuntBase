import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";

export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function exceeded(key: string, limit: number, database: Pick<typeof db, "execute">) {
  const result = await database.execute(sql`
    INSERT INTO auth_limits(bucket, attempts, expires_at)
    VALUES (${digest(key)}, 1, now() + interval '10 minutes')
    ON CONFLICT (bucket) DO UPDATE SET
      attempts = CASE WHEN auth_limits.expires_at <= now() THEN 1 ELSE auth_limits.attempts + 1 END,
      expires_at = CASE WHEN auth_limits.expires_at <= now() THEN excluded.expires_at ELSE auth_limits.expires_at END
    RETURNING attempts`);
  return Number(result.rows[0].attempts) > limit;
}

export async function throttle(
  request: Request,
  scope: string,
  identity: string,
  limit = 8,
  database: Pick<typeof db, "execute"> = db,
) {
  // Only opt in behind an ingress that overwrites this header and prevents direct access.
  const header = process.env.TRUSTED_CLIENT_IP_HEADER;
  const ip = header && request.headers.get(header);
  await database.execute(sql`delete from auth_limits where bucket in
    (select bucket from auth_limits where expires_at <= now() limit 50 for update skip locked)`);
  if (
    (await exceeded(scope + ":source:" + (ip && isIP(ip) ? ip : "shared"), ip && isIP(ip) ? 60 : 600, database)) ||
    (await exceeded(scope + ":account:" + identity.toLowerCase(), limit, database))
  )
    return NextResponse.json(
      { success: false, message: "Too many attempts. Try again in 10 minutes." },
      { status: 429, headers: { "Retry-After": "600" } },
    );
}
