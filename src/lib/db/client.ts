import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import * as schema from "./schema";
import { SCHEMA_DDL } from "./schema-ddl";

export { SCHEMA_DDL };

/**
 * Where the app reads from.
 *
 * 1. Local development: `TURSO_DATABASE_URL=file:./data/…` wins, so the PC
 *    database stays the working copy the scraper writes to.
 * 2. Published site: `data/runtime.db`, rebuilt from the committed `snapshot/`
 *    read-model by `scripts/build-snapshot-db.ts` before every build. Reads are
 *    local disk — no network, no row-read quota, no blocked months.
 * 3. Fallback: whatever `TURSO_DATABASE_URL` says.
 */
const RUNTIME_REL = "data/runtime.db";
const SNAPSHOT_META = "snapshot/meta.json";

export interface SnapshotMeta {
  version: number;
  generatedAt: number;
  workingDb: string;
  sources: string[];
  counts: Record<string, number>;
  newestCheckAt: number | null;
  newestObservationAt: number | null;
}

function findRuntimeFile(): string | null {
  // Next traces the file into the serverless bundle relative to the app root.
  const candidates = [resolve(RUNTIME_REL), resolve(process.cwd(), RUNTIME_REL)];
  for (const c of candidates) if (existsSync(c)) return c;
  return null;
}

/** Serverless bundles are read-only; SQLite needs a writable directory. */
function writableCopy(src: string): string {
  try {
    accessSync(dirname(src), constants.W_OK);
    return src;
  } catch {
    /* read-only bundle — fall through to /tmp */
  }
  const dest = join(tmpdir(), "dealsense-runtime.db");
  const st = statSync(src);
  const stamp = `${st.size}:${Math.round(st.mtimeMs)}`;
  const stampFile = `${dest}.stamp`;
  const current = existsSync(stampFile) ? readFileSync(stampFile, "utf8").trim() : "";
  if (!existsSync(dest) || current !== stamp) {
    copyFileSync(src, dest);
    writeFileSync(stampFile, stamp);
  }
  return dest;
}

const explicitUrl = process.env.TURSO_DATABASE_URL ?? null;
const usesExplicitFile = Boolean(explicitUrl && explicitUrl.startsWith("file:"));
const remoteUrl = usesExplicitFile ? null : explicitUrl;

const runtimeFile = usesExplicitFile ? null : findRuntimeFile();

/** True when this process serves the published snapshot rather than a live database. */
export const isSnapshotRuntime = Boolean(runtimeFile);

export const snapshotMeta: SnapshotMeta | null = (() => {
  if (!isSnapshotRuntime || !existsSync(SNAPSHOT_META)) return null;
  try {
    return JSON.parse(readFileSync(SNAPSHOT_META, "utf8")) as SnapshotMeta;
  } catch {
    return null;
  }
})();

function resolveUrl(): string {
  const explicit = process.env.TURSO_DATABASE_URL;
  if (explicit && explicit.startsWith("file:")) return explicit;
  if (runtimeFile) return `file:${writableCopy(runtimeFile)}`;
  return explicit || "file:./data/dealsense.db";
}

function ensureLocalDir(url: string) {
  if (!url.startsWith("file:")) return;
  const path = url.replace(/^file:/, "");
  try {
    mkdirSync(dirname(path), { recursive: true });
  } catch {
    /* ignore */
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __dealsense_client: Client | undefined;
  // eslint-disable-next-line no-var
  var __dealsense_db: LibSQLDatabase<typeof schema> | undefined;
  // eslint-disable-next-line no-var
  var __dealsense_ready: Promise<void> | undefined;
}

const url = resolveUrl();
ensureLocalDir(url);

export const client: Client =
  global.__dealsense_client ??
  createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

export const db: LibSQLDatabase<typeof schema> =
  global.__dealsense_db ?? drizzle(client, { schema });

/**
 * Analytics-only connection to the hosted database. The published snapshot is
 * ephemeral per instance, so outbound-click events would vanish on recycle;
 * they go to the hosted `events` table instead. Best effort by construction —
 * see recordEvent, which swallows every failure.
 */
export const writeClient: Client | null =
  isSnapshotRuntime && remoteUrl
    ? createClient({ url: remoteUrl, authToken: process.env.TURSO_AUTH_TOKEN })
    : null;

if (process.env.NODE_ENV !== "production") {
  global.__dealsense_client = client;
  global.__dealsense_db = db;
}

export function ensureSchema(): Promise<void> {
  if (!global.__dealsense_ready) {
    global.__dealsense_ready = (async () => {
      await client.execute("PRAGMA journal_mode=WAL;").catch(() => {});
      await client.execute("PRAGMA busy_timeout=5000;").catch(() => {});
      await client.executeMultiple(SCHEMA_DDL);
    })();
  }
  return global.__dealsense_ready;
}

export { schema };