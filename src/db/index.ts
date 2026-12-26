import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { pgPool?: Pool };

const connectionString = process.env.DATABASE_URL || process.env.DATABASE_URL_DIRECT;

if (!connectionString) {
  throw new Error(
    "DATABASE_URL or DATABASE_URL_DIRECT is required to connect to PostgreSQL. Configure it in the environment."
  );
}

const finalConnectionString = connectionString;

const pool =
  globalForDb.pgPool ??
  new Pool({ connectionString: finalConnectionString, max: 5 });

// Reuse the pool during dev hot-reloads so connections don't pile up.
if (process.env.NODE_ENV !== "production") globalForDb.pgPool = pool;

export const db = drizzle(pool, { schema });
