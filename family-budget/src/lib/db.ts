import "server-only";

/**
 * Tiny Postgres layer. Production uses Neon (DATABASE_URL); local development
 * falls back to an embedded PGlite database stored in `.data/` so the app runs
 * with zero setup. Both speak the same SQL, so every query is written once.
 */

type Params = unknown[];
type Runner = (text: string, params: Params) => Promise<Record<string, unknown>[]>;

let runnerPromise: Promise<Runner> | null = null;

async function makeRunner(): Promise<Runner> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(url);
    return async (text, params) => (await sql.query(text, params)) as Record<string, unknown>[];
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Connect a Neon database to this Vercel project.");
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || ".data/pglite";
  const fs = await import("node:fs");
  fs.mkdirSync(dir, { recursive: true });
  const g = globalThis as unknown as { __pglite?: InstanceType<typeof PGlite> };
  g.__pglite ??= new PGlite(dir);
  const db = g.__pglite;
  return async (text, params) => (await db.query(text, params)).rows as Record<string, unknown>[];
}

const SCHEMA_VERSION = 1;

const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value text NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS households (
     id text PRIMARY KEY, name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS users (
     id text PRIMARY KEY, household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE,
     name text NOT NULL, color text NOT NULL DEFAULT 'blue', created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS credentials (
     id text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     public_key text NOT NULL, counter bigint NOT NULL DEFAULT 0, transports text,
     device text, created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz)`,
  `CREATE TABLE IF NOT EXISTS invites (
     code text PRIMARY KEY, household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE,
     user_id text REFERENCES users(id) ON DELETE CASCADE, name text,
     expires_at timestamptz NOT NULL, used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS categories (
     id text PRIMARY KEY, household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE,
     name text NOT NULL, icon text NOT NULL, color text NOT NULL, kind text NOT NULL DEFAULT 'expense',
     budget_cents integer NOT NULL DEFAULT 0, sort integer NOT NULL DEFAULT 0, archived boolean NOT NULL DEFAULT false)`,
  `CREATE TABLE IF NOT EXISTS receipts (
     id text PRIMARY KEY, household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE,
     blob_url text, data bytea, mime text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS transactions (
     id text PRIMARY KEY, household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE,
     user_id text REFERENCES users(id) ON DELETE SET NULL,
     date text NOT NULL, merchant text NOT NULL, amount_cents integer NOT NULL,
     kind text NOT NULL DEFAULT 'expense', category_id text REFERENCES categories(id) ON DELETE SET NULL,
     notes text NOT NULL DEFAULT '', tags text[] NOT NULL DEFAULT '{}',
     source text NOT NULL DEFAULT 'manual', doc_type text, receipt_id text REFERENCES receipts(id) ON DELETE SET NULL,
     line_items jsonb, due_date text, import_hash text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS tx_household_date ON transactions (household_id, date DESC)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS tx_import_hash ON transactions (household_id, import_hash) WHERE import_hash IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS kids (
     id text PRIMARY KEY, household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE,
     name text NOT NULL, emoji text NOT NULL DEFAULT '🦊', color text NOT NULL DEFAULT 'orange',
     allowance_cents integer NOT NULL DEFAULT 0, allowance_day integer NOT NULL DEFAULT 6,
     split_spend integer NOT NULL DEFAULT 50, split_save integer NOT NULL DEFAULT 40, split_give integer NOT NULL DEFAULT 10,
     allowance_paid_through text, sort integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS kid_goals (
     id text PRIMARY KEY, kid_id text NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
     name text NOT NULL, emoji text NOT NULL DEFAULT '⭐️', target_cents integer NOT NULL,
     done_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS chores (
     id text PRIMARY KEY, kid_id text NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
     name text NOT NULL, emoji text NOT NULL DEFAULT '🧹', reward_cents integer NOT NULL DEFAULT 100,
     active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS kid_entries (
     id text PRIMARY KEY, kid_id text NOT NULL REFERENCES kids(id) ON DELETE CASCADE,
     kind text NOT NULL, title text NOT NULL, emoji text NOT NULL DEFAULT '🪙',
     spend_cents integer NOT NULL DEFAULT 0, save_cents integer NOT NULL DEFAULT 0, give_cents integer NOT NULL DEFAULT 0,
     status text NOT NULL DEFAULT 'approved', chore_id text REFERENCES chores(id) ON DELETE SET NULL,
     goal_id text REFERENCES kid_goals(id) ON DELETE SET NULL, period text,
     created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz)`,
  `CREATE UNIQUE INDEX IF NOT EXISTS kid_allowance_once ON kid_entries (kid_id, period) WHERE kind = 'allowance'`,
];

let schemaPromise: Promise<void> | null = null;

async function ensureSchema(run: Runner) {
  try {
    const rows = await run(`SELECT value FROM meta WHERE key = 'schema_version'`, []);
    if (rows[0] && Number(rows[0].value) >= SCHEMA_VERSION) return;
  } catch {
    /* meta table missing: first run */
  }
  for (const stmt of SCHEMA) await run(stmt, []);
  await run(
    `INSERT INTO meta (key, value) VALUES ('schema_version', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [String(SCHEMA_VERSION)],
  );
}

export async function q<T = Record<string, unknown>>(text: string, params: Params = []): Promise<T[]> {
  runnerPromise ??= makeRunner();
  const run = await runnerPromise;
  schemaPromise ??= ensureSchema(run).catch((e) => {
    schemaPromise = null;
    throw e;
  });
  await schemaPromise;
  return (await run(text, params)) as T[];
}

export async function one<T = Record<string, unknown>>(text: string, params: Params = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export const newId = () => crypto.randomUUID();
