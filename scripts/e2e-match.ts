/**
 * End-to-end check of the race APIs against a running dev server + the live database.
 *
 *   npx next dev -p 3300        (in another terminal)
 *   npx tsx scripts/e2e-match.ts [--base http://localhost:3300] [--keep]
 *
 * Creates two throwaway players (e2e_a_* / e2e_b_*), pairs them, plays a best-of-2 race:
 *   round 1: tampered paths rejected (422), early give-up refused (409), A finishes, B gives up
 *   round 2: B takes a hint (+penalty), both finish → match completes, v_match_summary has it
 * Also checks realtime: B gets the invite via Postgres Changes; Broadcast on the private
 * `match:{id}` channel reaches the partner. Cleans up (matches, partnership, users) unless --keep.
 */
import 'dotenv/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const BASE = argVal('base') ?? 'http://localhost:3300';
const KEEP = process.argv.includes('--keep');
const DOMAIN = process.env.AUTH_EMAIL_DOMAIN || 'users.tincan.invalid';
const PENALTY = Number(process.env.HINT_PENALTY_SECONDS || 15);

function argVal(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

let failures = 0;
function check(cond: unknown, label: string, extra?: unknown) {
  if (cond) console.log(`  ✓ ${label}`);
  else {
    failures++;
    console.log(`  ✗ ${label}`, extra !== undefined ? JSON.stringify(extra) : '');
  }
}

class Player {
  cookies = new Map<string, string>();
  id = '';
  constructor(
    public username: string,
    public password: string,
  ) {}

  async req<T = Record<string, unknown>>(method: string, path: string, body?: unknown): Promise<{ status: number; json: T }> {
    const res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const eq = pair.indexOf('=');
      const k = pair.slice(0, eq).trim();
      const v = pair.slice(eq + 1).trim();
      if (!v || /max-age=0/i.test(c)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    const json = (await res.json().catch(() => ({}))) as T;
    return { status: res.status, json };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const admin: Db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const rnd = Math.random().toString(36).slice(2, 8);
  const A = new Player(`e2e_a_${rnd}`, `pw-${rnd}-Aa1!x`);
  const B = new Player(`e2e_b_${rnd}`, `pw-${rnd}-Bb1!x`);
  let matchId = '';
  let partnershipId = '';
  const clients: Db[] = [];
  const extraIds: string[] = [];

  try {
    console.log(`base ${BASE}, players ${A.username} / ${B.username}`);

    console.log('signup + pair');
    for (const p of [A, B]) {
      const r = await p.req('POST', '/api/auth/signup', { username: p.username, password: p.password, displayName: p.username.slice(0, 8) });
      check(r.status === 200, `signup ${p.username}`, r);
      const me = await p.req<{ user: { id: string } }>('GET', '/api/auth/me');
      p.id = me.json.user?.id ?? '';
      check(!!p.id, `me ${p.username}`);
    }
    const inv = await A.req<{ code: string }>('POST', '/api/partner/invite');
    check(inv.status === 200 && inv.json.code, 'invite code', inv);
    const acc = await B.req<{ partnershipId: string }>('POST', '/api/partner/accept', { code: inv.json.code });
    check(acc.status === 200, 'accept partner', acc);
    partnershipId = acc.json.partnershipId;

    // realtime clients (direct password sign-in)
    const rtA: Db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    const rtB: Db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    clients.push(rtA, rtB);
    await rtA.auth.signInWithPassword({ email: `${A.username}@${DOMAIN}`, password: A.password });
    await rtB.auth.signInWithPassword({ email: `${B.username}@${DOMAIN}`, password: B.password });
    await rtA.realtime.setAuth();
    await rtB.realtime.setAuth();

    let inviteSeen: string | null = null;
    const invCh = rtB
      .channel(`invites:${B.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'matches', filter: `opponent_id=eq.${B.id}` }, (p) => {
        inviteSeen = (p.new as { id: string }).id;
      });
    await new Promise<void>((resolve) => invCh.subscribe((s) => s === 'SUBSCRIBED' && resolve()));
    await sleep(800);

    console.log('validation');
    const bad = await A.req('POST', '/api/matches', { gridSize: 5, difficulty: 'easy', totalRounds: 2 });
    check(bad.status === 400, 'gridSize 5 → 400', bad);
    const bad2 = await A.req('POST', '/api/matches', { gridSize: 6, difficulty: 'easy', totalRounds: 100 });
    check(bad2.status === 400, 'totalRounds 100 → 400', bad2);
    const anon = await new Player('x', 'y').req('GET', '/api/matches/00000000-0000-0000-0000-000000000000');
    check(anon.status === 401, 'anonymous snapshot → 401', anon);

    console.log('create match (best of 2)');
    const cr = await A.req<{ matchId: string; url: string; notice: string | null }>('POST', '/api/matches', { gridSize: 6, difficulty: 'easy', totalRounds: 2 });
    check(cr.status === 201 && cr.json.matchId, 'create → 201', cr);
    matchId = cr.json.matchId;
    const dup = await A.req('POST', '/api/matches', { gridSize: 6, difficulty: 'easy', totalRounds: 2 });
    check(dup.status === 409, 'second live match → 409 match_in_progress', dup);

    for (let i = 0; i < 30 && !inviteSeen; i++) await sleep(200);
    check(inviteSeen === matchId, 'B got the invite over Postgres Changes', { inviteSeen });

    const sB0 = await B.req<{ match: { status: string; isCreator: boolean } }>('GET', `/api/matches/${matchId}`);
    check(sB0.status === 200 && sB0.json.match.status === 'invited' && !sB0.json.match.isCreator, 'B sees invited snapshot', sB0.json);
    const selfRespond = await A.req('POST', `/api/matches/${matchId}/respond`, { accept: true });
    check(selfRespond.status === 403, 'inviter cannot respond → 403', selfRespond);
    const resp = await B.req<{ status: string }>('POST', `/api/matches/${matchId}/respond`, { accept: true });
    check(resp.status === 200 && resp.json.status === 'lobby', 'B accepts → lobby', resp);

    // private broadcast channel
    let gotProgress: number | null = null;
    const bcA = rtA.channel(`match:${matchId}`, { config: { private: true } });
    const bcB = rtB.channel(`match:${matchId}`, { config: { private: true } });
    bcB.on('broadcast', { event: 'progress' }, ({ payload }) => {
      gotProgress = (payload as { pct: number }).pct;
    });
    const sub = (ch: ReturnType<Db['channel']>) =>
      new Promise<string>((resolve) => {
        const t = setTimeout(() => resolve('TIMEOUT'), 8000);
        ch.subscribe((s, err) => {
          if (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR') {
            clearTimeout(t);
            resolve(s + (err ? `: ${err.message}` : ''));
          }
        });
      });
    const [sa, sb] = await Promise.all([sub(bcA), sub(bcB)]);
    check(sa === 'SUBSCRIBED' && sb === 'SUBSCRIBED', 'both joined private match channel', { sa, sb });
    await bcA.send({ type: 'broadcast', event: 'progress', payload: { userId: A.id, roundId: 'x', pct: 0.42 } });
    for (let i = 0; i < 25 && gotProgress == null; i++) await sleep(200);
    check(gotProgress === 0.42, 'broadcast progress reached partner', { gotProgress });

    // an outsider cannot join the private channel
    const C = new Player(`e2e_c_${rnd}`, `pw-${rnd}-Cc1!x`);
    await C.req('POST', '/api/auth/signup', { username: C.username, password: C.password, displayName: 'c' });
    const rtC: Db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
    clients.push(rtC);
    await rtC.auth.signInWithPassword({ email: `${C.username}@${DOMAIN}`, password: C.password });
    await rtC.realtime.setAuth();
    const sc = await sub(rtC.channel(`match:${matchId}`, { config: { private: true } }));
    check(sc !== 'SUBSCRIBED', 'outsider refused on private match channel', { sc });
    const sC = await C.req('GET', `/api/matches/${matchId}`);
    check(sC.status === 404, 'outsider snapshot → 404', sC);
    const meC = await C.req<{ user: { id: string } }>('GET', '/api/auth/me');
    const cId = meC.json.user?.id;
    if (cId) extraIds.push(cId);

    async function playRound(n: number) {
      console.log(`round ${n}: ready`);
      const ra = await A.req<{ bothReady: boolean }>('POST', `/api/matches/${matchId}/ready`);
      check(ra.status === 200 && !ra.json.bothReady, 'A ready (not both yet)', ra);
      const rb = await B.req<{ bothReady: boolean; round: { id: string; number: number; startsAt: number } }>('POST', `/api/matches/${matchId}/ready`);
      check(rb.status === 200 && rb.json.bothReady && rb.json.round?.number === n, `B ready → round ${n} started`, rb);
      const round = rb.json.round;

      const early = await A.req<{ code: string }>('GET', `/api/rounds/${round.id}/puzzle`);
      check(early.status === 425, 'puzzle before starts_at−300ms → 425', early);
      const snapEarly = await A.req<{ current: unknown }>('GET', `/api/matches/${matchId}`);
      check(snapEarly.json.current === null, 'snapshot hides puzzle during countdown');

      const wait = round.startsAt - Date.now();
      await sleep(Math.max(0, wait - 250));
      const pz = await A.req<{ puzzle: { size: number; checkpoints: number[] }; solution?: unknown }>('GET', `/api/rounds/${round.id}/puzzle`);
      check(pz.status === 200 && pz.json.puzzle?.size === 6 && !('solution' in pz.json), 'puzzle released without solution', pz.status);
      const snap = await B.req<{ current: { puzzle: unknown } | null }>('GET', `/api/matches/${matchId}`);
      check(snap.json.current && !JSON.stringify(snap.json).includes('"solution"'), 'snapshot carries puzzle, no solution');
      await sleep(Math.max(0, round.startsAt - Date.now() + 50));

      const { data: lr } = await admin.from('match_rounds').select('level_id').eq('id', round.id).single();
      const { data: lvl } = await admin.from('levels').select('solution').eq('id', (lr as { level_id: string }).level_id).single();
      const solution = ((lvl as { solution: number[] }).solution ?? []).map(Number);
      check(solution.length === 36, 'service role read the solution (36 cells)');
      return { round, solution };
    }

    // ── round 1 ──
    const { round: r1, solution: s1 } = await playRound(1);
    const tampered = s1.slice();
    [tampered[5], tampered[6]] = [tampered[6], tampered[5]];
    const t1 = await A.req<{ code: string }>('POST', `/api/rounds/${r1.id}/finish`, { path: tampered, backtracks: 0 });
    check(t1.status === 422 && t1.json.code === 'invalid_path', 'tampered path → 422', t1);
    const t2 = await A.req('POST', `/api/rounds/${r1.id}/finish`, { path: s1.slice(0, 20), backtracks: 0 });
    check(t2.status === 422, 'partial path → 422', t2);
    const t3 = await A.req('POST', `/api/rounds/${r1.id}/finish`, { path: [999], backtracks: 0 });
    check(t3.status === 400, 'out-of-range cell → 400', t3);
    if (cId) {
      const t4 = await C.req('POST', `/api/rounds/${r1.id}/finish`, { path: s1, backtracks: 0 });
      check(t4.status === 404, 'outsider finish → 404', t4);
    }
    const g0 = await B.req<{ code: string }>('POST', `/api/rounds/${r1.id}/give-up`);
    check(g0.status === 409 && g0.json.code === 'give_up_not_allowed', 'give up before partner finishes → 409', g0);

    await sleep(1200);
    const f1 = await A.req<{ status: string; timeMs: number; roundResolved: boolean }>('POST', `/api/rounds/${r1.id}/finish`, { path: s1, backtracks: 2 });
    check(f1.status === 200 && f1.json.status === 'finished' && f1.json.timeMs >= 1000 && !f1.json.roundResolved, 'A finishes round 1', f1);
    const again = await A.req<{ already: boolean }>('POST', `/api/rounds/${r1.id}/finish`, { path: s1, backtracks: 0 });
    check(again.status === 200 && again.json.already, 'double finish is idempotent', again);
    const g1 = await B.req<{ status: string; roundResolved: boolean }>('POST', `/api/rounds/${r1.id}/give-up`);
    check(g1.status === 200 && g1.json.status === 'gave_up' && g1.json.roundResolved, 'B gives up → round resolved', g1);

    type Snap = {
      match: { status: string; score: { me: number; partner: number }; winnerId: string | null; currentRound: number };
      rounds: { number: number; status: string; winnerId: string | null; me: { score: number; timeMs: number | null; hintsUsed: number; rawTimeMs: number | null; backtracks: number }; partner: { score: number } }[];
    };
    const sA1 = await A.req<Snap>('GET', `/api/matches/${matchId}`);
    const rr1 = sA1.json.rounds.find((r) => r.number === 1)!;
    check(rr1.status === 'resolved' && rr1.winnerId === A.id, 'round 1 resolved, A wins');
    check(rr1.me.score === 1000 && rr1.partner.score === 0, 'round 1 scores 1000 / 0', rr1);
    check(rr1.me.backtracks === 2, 'backtracks recorded');
    check(sA1.json.match.score.me === 1000 && sA1.json.match.score.partner === 0 && sA1.json.match.status === 'active', 'match totals after round 1', sA1.json.match);

    // ── round 2 ──
    const { round: r2, solution: s2 } = await playRound(2);
    const h = await B.req<{ truncateTo: number; next: number; hintsUsed: number }>('POST', `/api/rounds/${r2.id}/hint`, { path: [] });
    check(h.status === 200 && h.json.truncateTo === 0 && h.json.next === s2[0] && h.json.hintsUsed === 1, 'B hint → first cell, 1 hint', h);
    const h2 = await B.req<{ truncateTo: number; next: number; hintsUsed: number }>('POST', `/api/rounds/${r2.id}/hint`, { path: [s2[0], s2[1], 35 === s2[2] ? 34 : 35] });
    check(h2.status === 200 && h2.json.truncateTo === 2 && h2.json.next === s2[2] && h2.json.hintsUsed === 2, 'hint truncates a wrong turn', h2);
    await sleep(800);
    const fa = await A.req<{ timeMs: number }>('POST', `/api/rounds/${r2.id}/finish`, { path: s2, backtracks: 0 });
    check(fa.status === 200, 'A finishes round 2', fa);
    await sleep(500);
    const fb = await B.req<{ status: string; timeMs: number; rawTimeMs: number; hintsUsed: number; roundResolved: boolean }>('POST', `/api/rounds/${r2.id}/finish`, {
      path: s2,
      backtracks: 1,
    });
    check(fb.status === 200 && fb.json.roundResolved, 'B finishes round 2 → resolved', fb);
    check(fb.json.timeMs === fb.json.rawTimeMs + 2 * PENALTY * 1000, `hint penalty = 2 × ${PENALTY}s`, fb.json);
    const expectedB = Math.round((1000 * fa.json.timeMs) / fb.json.timeMs);

    const sB2 = await B.req<Snap>('GET', `/api/matches/${matchId}`);
    const rr2 = sB2.json.rounds.find((r) => r.number === 2)!;
    check(rr2.me.score === expectedB && rr2.partner.score === 1000, `round 2 scores: A 1000, B ${expectedB}`, rr2);
    check(sB2.json.match.status === 'completed' && sB2.json.match.winnerId === A.id, 'match completed, A wins', sB2.json.match);
    check(sB2.json.match.score.me === expectedB && sB2.json.match.score.partner === 2000, 'final totals from B’s side', sB2.json.match.score);
    const readyAfter = await A.req('POST', `/api/matches/${matchId}/ready`);
    check(readyAfter.status === 409, 'ready after the match → 409', readyAfter);

    const { data: summary } = await admin.from('v_match_summary').select('*').eq('id', matchId).maybeSingle();
    const sm = summary as { status: string; rounds_played: number; creator_rounds_won: number; opponent_rounds_won: number; score_creator: number } | null;
    check(sm && sm.status === 'completed' && sm.rounds_played === 2 && sm.creator_rounds_won === 2 && sm.score_creator === 2000, 'v_match_summary has the match', sm);
    const { data: viaUser } = await rtA.from('v_match_summary').select('id, status').eq('id', matchId).maybeSingle();
    check((viaUser as { status?: string } | null)?.status === 'completed', 'v_match_summary readable by the player (RLS)');

    await rtA.removeAllChannels();
    await rtB.removeAllChannels();
    await rtC.removeAllChannels();
  } finally {
    for (const c of clients) await c.removeAllChannels().catch(() => {});
    if (!KEEP) {
      console.log('cleanup');
      const ids = [A.id, B.id].filter(Boolean);
      if (ids.length) {
        const { error: e1 } = await admin.from('matches').delete().or(ids.map((id) => `created_by.eq.${id},opponent_id.eq.${id}`).join(','));
        if (e1) console.log('  matches delete', e1.message);
        const { data: pms } = await admin.from('partnership_members').select('partnership_id').in('user_id', ids);
        const pids = [...new Set([...(pms ?? []).map((p: { partnership_id: string }) => p.partnership_id), partnershipId].filter(Boolean))];
        if (pids.length) {
          const { error: e2 } = await admin.from('partnerships').delete().in('id', pids);
          if (e2) console.log('  partnerships delete', e2.message);
        }
      }
      // users created by this run (looked up by username in case ids are missing)
      const { data: profs } = await admin.from('profiles').select('id, username').like('username', `e2e\\_%\\_${rnd}`);
      const all = new Set([...ids, ...extraIds, ...((profs ?? []) as { id: string }[]).map((p) => p.id)]);
      for (const id of all) {
        const { error } = await admin.auth.admin.deleteUser(id);
        console.log(error ? `  ✗ delete user ${id}: ${error.message}` : `  ✓ deleted user ${id}`);
        if (error) failures++;
      }
    }
  }

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
