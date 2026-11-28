/**
 * Run the scheduler tick locally by calling the route on the dev server (PLAN §6.1).
 *
 *   npx tsx scripts/tick-local.ts                    # one tick against http://localhost:3000
 *   npx tsx scripts/tick-local.ts --every 10         # keep ticking every 10 minutes
 *   npx tsx scripts/tick-local.ts --url http://localhost:3200
 *
 * Env: CRON_SECRET (from .env.local / .env). The secret is never printed.
 */
import { config } from 'dotenv';

config({ path: ['.env.local', '.env'], quiet: true });

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : 'true';
}

const base = (arg('url') ?? process.env.TICK_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const every = arg('every') ? Number(arg('every')) : 0;
const secret = process.env.CRON_SECRET;

async function tick() {
  const started = new Date();
  try {
    const res = await fetch(`${base}/api/internal/scheduler/tick?trigger=local`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(320_000),
    });
    const text = await res.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {}
    console.log(`[${started.toISOString()}] ${res.status}`);
    console.log(typeof body === 'string' ? body.slice(0, 2000) : JSON.stringify(body, null, 2));
  } catch (e) {
    console.error(`[${started.toISOString()}] tick request failed:`, e instanceof Error ? e.message : e);
  }
}

async function main() {
  if (!secret) {
    console.error('CRON_SECRET is not set');
    process.exit(1);
  }
  if (!every) return tick();
  if (!Number.isFinite(every) || every <= 0) throw new Error('--every must be a positive number of minutes');
  console.log(`ticking ${base} every ${every} min (ctrl+c to stop)`);
  for (;;) {
    const t = Date.now();
    await tick();
    const wait = Math.max(1000, every * 60_000 - (Date.now() - t));
    await new Promise((r) => setTimeout(r, wait));
  }
}

main();
