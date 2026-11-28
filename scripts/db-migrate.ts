/**
 * Apply SQL migrations from supabase/migrations in filename order.
 *
 *   npm run db:migrate            # apply pending migrations
 *   npm run db:migrate -- --dry   # list pending migrations, change nothing
 *
 * Env: DATABASE_URL (Supabase → Project Settings → Database → connection string; the session
 * pooler or direct connection is best for DDL). Loaded from .env.local / .env.
 * Each file runs in its own transaction and is recorded in public._migrations (name, checksum).
 */
import { config } from 'dotenv';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

config({ path: ['.env.local', '.env'], quiet: true });

const MIGRATIONS_DIR = path.resolve(process.cwd(), 'supabase', 'migrations');
const dry = process.argv.includes('--dry') || process.argv.includes('--dry-run');

interface MigrationFile {
  name: string;
  sql: string;
  checksum: string;
}

function loadFiles(): MigrationFile[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en'))
    .map((name) => {
      const sql = readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex').slice(0, 16) };
    });
}

async function main() {
  const files = loadFiles();
  const url = process.env.DATABASE_URL;

  if (!url) {
    if (dry) {
      console.log('DATABASE_URL is not set; cannot check what is applied. Migrations on disk:');
      for (const f of files) console.log(`  - ${f.name}`);
      return;
    }
    console.error('DATABASE_URL is not set. Add it to .env (never commit it).');
    process.exit(1);
  }

  const sql = postgres(url, {
    max: 1,
    prepare: false, // works through Supabase's transaction pooler too
    onnotice: () => {},
    connect_timeout: 15,
  });

  try {
    await sql.unsafe(`
      create table if not exists public._migrations (
        name text primary key,
        checksum text not null,
        applied_at timestamptz not null default now()
      );
      alter table public._migrations enable row level security;
      do $$ begin
        if exists (select 1 from pg_roles where rolname = 'anon') then
          revoke all on public._migrations from anon;
        end if;
        if exists (select 1 from pg_roles where rolname = 'authenticated') then
          revoke all on public._migrations from authenticated;
        end if;
      end $$;
    `).simple();

    const applied = new Map<string, string>(
      (await sql.unsafe<{ name: string; checksum: string }[]>('select name, checksum from public._migrations')).map(
        (r) => [r.name, r.checksum],
      ),
    );

    for (const f of files) {
      const prev = applied.get(f.name);
      if (prev && prev !== f.checksum) {
        console.warn(`! ${f.name} changed since it was applied (checksum ${prev} → ${f.checksum}). Not re-running.`);
      }
    }

    const pending = files.filter((f) => !applied.has(f.name));
    if (pending.length === 0) {
      console.log('Database is up to date.');
      return;
    }

    if (dry) {
      console.log(`${pending.length} pending migration(s):`);
      for (const f of pending) console.log(`  - ${f.name}`);
      return;
    }

    for (const f of pending) {
      process.stdout.write(`→ ${f.name} … `);
      const started = Date.now();
      try {
        await sql.begin(async (tx) => {
          await tx.unsafe(f.sql).simple();
          await tx.unsafe('insert into public._migrations (name, checksum) values ($1, $2)', [f.name, f.checksum]);
        });
      } catch (err) {
        console.log('FAILED');
        const e = err as { message?: string; position?: string; where?: string; detail?: string; hint?: string };
        console.error(`\n${f.name}: ${e.message ?? String(err)}`);
        if (e.detail) console.error(`detail: ${e.detail}`);
        if (e.hint) console.error(`hint: ${e.hint}`);
        if (e.where) console.error(`where: ${e.where}`);
        if (e.position) {
          const pos = Number(e.position);
          const line = f.sql.slice(0, pos).split('\n').length;
          console.error(`at line ${line}: ${f.sql.split('\n')[line - 1]?.trim()}`);
        }
        console.error('Rolled back this migration; later migrations were not run.');
        process.exitCode = 1;
        return;
      }
      console.log(`ok (${Date.now() - started} ms)`);
    }
    console.log('All migrations applied.');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
