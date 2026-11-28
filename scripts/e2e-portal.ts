/**
 * S2-portal smoke test against a running dev server (default http://localhost:3400).
 *
 *   npx tsx scripts/e2e-portal.ts            # run, then delete the test users
 *   npx tsx scripts/e2e-portal.ts --keep     # keep the users (prints their credentials)
 *   E2E_BASE=http://localhost:3000 npx tsx scripts/e2e-portal.ts
 *
 * Creates two players (e2e_p_* / e2e_q_*), pairs them through the partner API with separate
 * cookie jars, checks the portal pages render, exercises the solo + profile APIs, unpairs, then
 * deletes everything via the service role (dependent rows first).
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const BASE = (process.env.E2E_BASE ?? 'http://localhost:3400').replace(/\/+$/, '');
const KEEP = process.argv.includes('--keep');

class Jar {
  private c = new Map<string, string>();
  header() {
    return [...this.c].map(([k, v]) => `${k}=${v}`).join('; ');
  }
  take(res: Response) {
    const list = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
    for (const sc of list) {
      const [pair] = sc.split(';');
      const i = pair.indexOf('=');
      if (i < 0) continue;
      const k = pair.slice(0, i).trim();
      const v = pair.slice(i + 1).trim();
      if (!v || /max-age=0/i.test(sc)) this.c.delete(k);
      else this.c.set(k, v);
    }
  }
}

let failures = 0;
const ok = (name: string, cond: unknown, extra?: unknown) => {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.log(`  ✗ ${name}`, extra === undefined ? '' : typeof extra === 'string' ? extra.slice(0, 400) : JSON.stringify(extra).slice(0, 400));
  }
};

async function call(jar: Jar | null, path: string, init: { method?: string; json?: unknown } = {}) {
  const res = await fetch(BASE + path, {
    method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
    headers: {
      accept: path.startsWith('/api/') ? 'application/json' : 'text/html',
      ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(jar ? { cookie: jar.header() } : {}),
    },
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    redirect: 'manual',
  });
  jar?.take(res);
  const text = await res.text();
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* html */
  }
  return { status: res.status, body, text, location: res.headers.get('location') };
}

const rnd = () => Math.random().toString(36).slice(2, 8);

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing');
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const tag = rnd();
  const P = { username: `e2e_p_${tag}`, password: `pw-${rnd()}-${rnd()}`, displayName: 'Pia' };
  const Q = { username: `e2e_q_${tag}`, password: `pw-${rnd()}-${rnd()}`, displayName: 'Quinn' };
  const jp = new Jar();
  const jq = new Jar();
  const ids: string[] = [];

  try {
    console.log(`base ${BASE}`);
    console.log('signup');
    for (const [u, j] of [
      [P, jp],
      [Q, jq],
    ] as const) {
      const r = await call(j, '/api/auth/signup', { json: u });
      ok(`signup ${u.username}`, r.status === 200, r.body);
      const me = await call(j, '/api/auth/me');
      const id = (me.body as { user?: { id: string } }).user?.id;
      ok(`me ${u.username}`, !!id, me.body);
      if (id) ids.push(id);
    }
    const [pid, qid] = ids;

    console.log('pages before pairing (p)');
    for (const [path, needle] of [
      ['/home', 'invite your person'],
      ['/onboarding', 'what should your person call you'],
      ['/us', 'invite your person'],
    ] as const) {
      const r = await call(jp, path);
      ok(`${path} 200`, r.status === 200, `${r.status} ${r.location ?? ''}`);
      ok(`${path} renders "${needle}"`, r.text.includes(needle), r.text.match(/<title>.*?<\/title>/)?.[0]);
    }

    console.log('pairing');
    const inv = await call(jp, '/api/partner/invite', { json: {} });
    const code = (inv.body as { code?: string }).code;
    ok('invite code', !!code && code.length === 6, inv.body);
    const peek = await call(null, `/api/partner/peek?code=${code}`);
    ok('peek (logged out) valid', (peek.body as { valid?: boolean }).valid === true, peek.body);
    const join = await call(null, `/join/${code}`);
    ok('/join/{code} 200', join.status === 200, join.status);
    const acc = await call(jq, '/api/partner/accept', { json: { code } });
    ok('accept', acc.status === 200 && (acc.body as { partner?: { id: string } }).partner?.id === pid, acc.body);
    const meP = await call(jp, '/api/auth/me');
    ok('p now has partner q', (meP.body as { partner?: { id: string } }).partner?.id === qid, meP.body);

    console.log('profile');
    const patch = await call(jp, '/api/profile', { method: 'PATCH', json: { emoji: '🦦', timezone: 'Asia/Kolkata', displayName: 'Pia P' } });
    ok('PATCH /api/profile', patch.status === 200 && (patch.body as { profile?: { emoji: string } }).profile?.emoji === '🦦', patch.body);
    const badTz = await call(jp, '/api/profile', { method: 'PATCH', json: { timezone: 'Mars/Base' } });
    ok('PATCH rejects bad timezone (400)', badTz.status === 400, badTz.body);
    const hb = await call(jp, '/api/profile/heartbeat', { json: {} });
    ok('heartbeat', hb.status === 200, hb.body);
    const anonHb = await call(null, '/api/profile/heartbeat', { json: {} });
    ok('heartbeat logged out → 401', anonHb.status === 401, anonHb.status);

    console.log('pages after pairing (p, logged in)');
    for (const [path, needle] of [
      ['/home', 'Quinn'],
      ['/onboarding', 'what should your person call you'],
      ['/games/path', 'play solo'],
      ['/games/path/solo?size=6&d=easy', 'Zip'],
      ['/history', 'no races yet'],
      ['/history/00000000-0000-0000-0000-000000000000', 'wandered off'],
      ['/settings', 'look &amp; feel'],
      ['/us', 'Quinn'],
    ] as const) {
      const r = await call(jp, path);
      ok(`${path} 200`, r.status === 200, `${r.status} ${r.location ?? ''}`);
      ok(`${path} renders "${needle}"`, r.text.includes(needle));
    }

    console.log('public pages (logged out)');
    for (const path of ['/games/path', '/games/path/solo?size=7&d=hard']) {
      const r = await call(null, path);
      ok(`${path} 200 logged out`, r.status === 200, r.status);
    }
    const guard = await call(null, '/home');
    ok('/home logged out → redirect to login', guard.status === 307 && (guard.location ?? '').includes('/login'), `${guard.status} ${guard.location}`);

    console.log('solo api');
    const lv = await call(jp, '/api/solo/level?size=6&d=easy');
    const level = (lv.body as { level?: { id: string; solution?: number[]; puzzle?: { size: number } } }).level;
    ok('GET /api/solo/level returns a level with solution', lv.status === 200 && !!level?.id && (level.solution?.length ?? 0) === 36, lv.body);
    const anonLv = await call(null, '/api/solo/level?size=7&d=medium');
    ok('GET /api/solo/level works logged out', anonLv.status === 200 && !!(anonLv.body as { level?: { id: string } }).level?.id, anonLv.status);
    if (level?.id) {
      const bad = await call(jp, '/api/solo/runs', { json: { levelId: level.id, timeMs: 1000, backtracks: 0, hintsUsed: 0, path: [0, 1, 2] } });
      ok('POST /api/solo/runs rejects an invalid path (422)', bad.status === 422, bad.body);
      const run = await call(jp, '/api/solo/runs', { json: { levelId: level.id, timeMs: 42_000, backtracks: 3, hintsUsed: 1, path: level.solution } });
      ok('POST /api/solo/runs saves', run.status === 200 && (run.body as { ok?: boolean }).ok === true, run.body);
      const anonRun = await call(null, '/api/solo/runs', { json: { levelId: level.id, timeMs: 1, backtracks: 0, hintsUsed: 0 } });
      ok('POST /api/solo/runs logged out → 401', anonRun.status === 401, anonRun.status);
      const { data: runs } = await admin.from('solo_runs').select('id, time_ms').eq('user_id', pid);
      ok('solo_runs row in db', runs?.length === 1 && runs[0].time_ms === 42_000, runs);
      const { data: plays } = await admin.from('level_plays').select('level_id, context').eq('user_id', pid);
      ok('level_plays row in db', plays?.length === 1 && plays[0].level_id === level.id && plays[0].context === 'solo', plays);
      const next = await call(jp, `/api/solo/level?size=6&d=easy`);
      const nid = (next.body as { level?: { id: string }; reason?: string }).level?.id;
      ok('next level skips the played one (when unseen remain)', nid && (nid !== level.id || (next.body as { reason?: string }).reason === 'least_recent'), next.body);
      const zip = await call(jp, '/games/path');
      ok('/games/path shows the new best', zip.text.includes('0:42'));
    }
    const pack = await call(jp, '/api/solo/pack?n=2');
    const packLevels = (pack.body as { levels?: unknown[] }).levels ?? [];
    ok('GET /api/solo/pack', pack.status === 200 && packLevels.length > 0, `${pack.status} ${packLevels.length} levels`);

    console.log('unpair');
    const un = await call(jq, '/api/partner/unpair', { json: {} });
    ok('unpair', un.status === 200, un.body);
    const meP2 = await call(jp, '/api/auth/me');
    ok('p partner cleared', (meP2.body as { partner?: unknown }).partner === null, meP2.body);
  } finally {
    if (KEEP) {
      console.log('\n--keep: users left in place', { p: P, q: Q });
    } else if (ids.length) {
      console.log('cleanup');
      const { data: pms } = await admin.from('partnership_members').select('partnership_id').in('user_id', ids);
      const pids = [...new Set((pms ?? []).map((r: { partnership_id: string }) => r.partnership_id))];
      const { data: created } = await admin.from('partnerships').select('id').in('created_by', ids);
      const allP = [...new Set([...pids, ...(created ?? []).map((r: { id: string }) => r.id)])];
      const steps: Array<[string, () => PromiseLike<{ error: { message: string } | null }>]> = [
        ['matches', () => admin.from('matches').delete().or(`created_by.in.(${ids.join(',')}),opponent_id.in.(${ids.join(',')})`)],
        ['solo_runs', () => admin.from('solo_runs').delete().in('user_id', ids)],
        ['level_plays', () => admin.from('level_plays').delete().in('user_id', ids)],
        ['partnership_members', () => admin.from('partnership_members').delete().in('user_id', ids)],
        ['partnerships', () => (allP.length ? admin.from('partnerships').delete().in('id', allP) : Promise.resolve({ error: null }))],
      ];
      for (const [name, run] of steps) {
        const { error } = await run();
        if (error) console.log(`  ! ${name}: ${error.message}`);
      }
      for (const id of ids) {
        const { error } = await admin.auth.admin.deleteUser(id);
        ok(`deleted user ${id.slice(0, 8)}`, !error, error?.message);
      }
      const { data: left } = await admin.from('profiles').select('id').in('id', ids);
      ok('no profiles left', (left ?? []).length === 0, left);
    }
  }

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
