import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg, { type PoolClient } from "pg";
import { bindPublicInsightsSeed } from "./seed-public-insights";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

/**
 * Normalize Neon/Postgres connection strings so `pg-connection-string` does not
 * emit deprecation warnings for `sslmode=require` on every cold start while
 * preserving identical TLS verification semantics (`verify-full`).
 */
export function normalizeDatabaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.searchParams.get("sslmode") === "require" &&
      !parsed.searchParams.has("uselibpqcompat")
    ) {
      parsed.searchParams.set("sslmode", "verify-full");
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

const isServerless = Boolean(process.env.VERCEL);
const configuredMax = Number.parseInt(process.env.PG_POOL_MAX ?? "", 10);
const maxConnections =
  Number.isFinite(configuredMax) && configuredMax > 0
    ? configuredMax
    : isServerless
      ? 5
      : 10;

export const pool = new Pool({
  connectionString: normalizeDatabaseUrl(process.env.DATABASE_URL),
  max: maxConnections,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: isServerless ? 10_000 : 30_000,
  allowExitOnIdle: true,
});

// Prevent unhandled EventEmitter errors when Neon auto-suspends or drops idle sockets.
pool.on("error", (err) => {
  console.error("[db] idle postgres client error:", err.message);
});
export type WorkspaceDatabase = NodePgDatabase<typeof schema>;
export const db: WorkspaceDatabase = drizzle(pool, { schema });

export function databaseForClient(client: PoolClient): WorkspaceDatabase {
  return drizzle(client, { schema });
}

export * from "./schema";
export {
  FOLDED_INSIGHT_TARGET_SLUG,
  FOLDED_PUBLIC_INSIGHT_SLUGS,
  PUBLIC_INSIGHT_ARTICLES,
  RETRACTED_PUBLIC_INSIGHT_SLUGS,
  isFoldedPublicInsight,
  isRetractedPublicInsight,
  rewriteAlignNetworkCopy,
  rewriteExclusiveInsightCopy,
} from "./public-insights-copy";

export const seedPublicInsights = bindPublicInsightsSeed(db);
