'use client';

/**
 * Offline solo play (PLAN §8.6).
 *
 * - **Pack:** while online we keep ~12 levels per difficulty (each size), with solutions, in
 *   IndexedDB (`idb-keyval`), fetched from `GET /api/solo/pack`. Played levels are removed and the
 *   pack is topped up when a bucket runs low.
 * - **Queue:** solo results finished offline (or when the POST fails) are queued in IndexedDB and
 *   synced on the next `online` event / app launch via `POST /api/solo/runs`.
 *
 * Every call fails soft: no IndexedDB (private mode, SSR) just means no offline pack.
 */

import { del, get, set, update } from 'idb-keyval';
import type { Level } from '@/games/path/engine';
import { KEYS, local } from '@/lib/storage';

const PACK_KEY = 'tincan:solo:pack';
const QUEUE_KEY = 'tincan:solo:queue';
const PER_BUCKET = 12;
const LOW_WATER = 6;
const STALE_MS = 3 * 86_400_000;

export interface PackState {
  levels: Level[];
  fetchedAt: number;
}

export interface QueuedRun {
  levelId: string;
  timeMs: number;
  backtracks: number;
  hintsUsed: number;
  path?: number[];
  playedAt: number;
}

const hasIdb = () => typeof indexedDB !== 'undefined';
export const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);
export const bucketKey = (size: number, d: string) => `${size}-${d}`;

/* ───────────────────────── seen + bests (localStorage; logged-out friendly) ───────────────────────── */

const SEEN_MAX = 300;

export function getSeen(): string[] {
  const v = local.get<unknown>(KEYS.seenLevels, []);
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function addSeen(id: string) {
  const s = getSeen().filter((x) => x !== id);
  s.push(id);
  local.set(KEYS.seenLevels, s.slice(-SEEN_MAX));
}

export function getLocalBests(): Record<string, number> {
  const v = local.get<Record<string, number>>(KEYS.soloBests, {});
  return v && typeof v === 'object' ? v : {};
}

/** Saves if it's a new best. Returns the (possibly unchanged) best. */
export function recordLocalBest(size: number, d: string, ms: number): number {
  const all = getLocalBests();
  const k = bucketKey(size, d);
  if (all[k] == null || ms < all[k]) {
    all[k] = ms;
    local.set(KEYS.soloBests, all);
    return ms;
  }
  return all[k];
}

/* ───────────────────────── pack ───────────────────────── */

export async function getPack(): Promise<PackState | null> {
  if (!hasIdb()) return null;
  try {
    return ((await get(PACK_KEY)) as PackState | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function packCounts(): Promise<Record<string, number>> {
  const p = await getPack();
  const out: Record<string, number> = {};
  for (const l of p?.levels ?? []) out[bucketKey(l.size, l.difficulty)] = (out[bucketKey(l.size, l.difficulty)] ?? 0) + 1;
  return out;
}

let refreshing: Promise<PackState | null> | null = null;

/** Download a fresh pack (online only). */
export function refreshPack(): Promise<PackState | null> {
  if (!hasIdb() || !isOnline()) return Promise.resolve(null);
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const seen = getSeen().slice(-150).join(',');
      const res = await fetch(`/api/solo/pack?n=${PER_BUCKET}${seen ? `&seen=${seen}` : ''}`, { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) return null;
      const body = (await res.json()) as { levels?: Level[] };
      if (!Array.isArray(body.levels)) return null;
      const next: PackState = { levels: body.levels.filter((l) => l?.id && l.solution?.length), fetchedAt: Date.now() };
      await set(PACK_KEY, next);
      return next;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Refresh if missing, stale, or any bucket is running low. */
export async function ensurePack(): Promise<void> {
  if (!hasIdb() || !isOnline()) return;
  const p = await getPack();
  if (!p || Date.now() - p.fetchedAt > STALE_MS) {
    await refreshPack();
    return;
  }
  const counts = await packCounts();
  const low = [6, 7].some((s) => ['easy', 'medium', 'hard'].some((d) => (counts[bucketKey(s, d)] ?? 0) < LOW_WATER));
  if (low) await refreshPack();
}

/** A level from the pack for this bucket (not removed until played). Prefers not-yet-seen ones. */
export async function takeFromPack(size: number, difficulty: string, exclude: string[] = []): Promise<Level | null> {
  const p = await getPack();
  if (!p) return null;
  const ex = new Set(exclude);
  const seen = new Set(getSeen());
  const pool = p.levels.filter((l) => l.size === size && l.difficulty === difficulty && !ex.has(l.id));
  if (!pool.length) return null;
  const fresh = pool.filter((l) => !seen.has(l.id));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(Math.random() * from.length)] ?? null;
}

/** Drop a played level from the pack. */
export async function removeFromPack(levelId: string): Promise<void> {
  if (!hasIdb()) return;
  try {
    const p = (await get(PACK_KEY)) as PackState | undefined;
    if (p) await set(PACK_KEY, { ...p, levels: p.levels.filter((l) => l.id !== levelId) });
  } catch {
    /* ignore */
  }
}

export async function clearPack(): Promise<void> {
  if (!hasIdb()) return;
  try {
    await del(PACK_KEY);
  } catch {
    /* ignore */
  }
}

/* ───────────────────────── queue ───────────────────────── */

export async function queueRun(run: QueuedRun): Promise<void> {
  if (!hasIdb()) return;
  try {
    await update(QUEUE_KEY, (q: QueuedRun[] | undefined) => [...(q ?? []).filter((r) => !(r.levelId === run.levelId && r.playedAt === run.playedAt)), run].slice(-200));
  } catch {
    /* ignore */
  }
}

export async function queuedCount(): Promise<number> {
  if (!hasIdb()) return 0;
  try {
    return (((await get(QUEUE_KEY)) as QueuedRun[] | undefined) ?? []).length;
  } catch {
    return 0;
  }
}

/** POST a run now; queue it when offline or the request fails (not on 4xx validation errors). */
export async function submitRun(run: QueuedRun): Promise<'saved' | 'queued' | 'rejected'> {
  if (!isOnline()) {
    await queueRun(run);
    return 'queued';
  }
  try {
    const res = await fetch('/api/solo/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(run),
    });
    if (res.ok) return 'saved';
    if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 408 && res.status !== 429) return 'rejected';
    await queueRun(run);
    return 'queued';
  } catch {
    await queueRun(run);
    return 'queued';
  }
}

let flushing: Promise<number> | null = null;

/** Sync queued runs. Returns how many were saved. */
export function flushQueue(): Promise<number> {
  if (!hasIdb() || !isOnline()) return Promise.resolve(0);
  if (flushing) return flushing;
  flushing = (async () => {
    let saved = 0;
    try {
      const q = ((await get(QUEUE_KEY)) as QueuedRun[] | undefined) ?? [];
      if (!q.length) return 0;
      const keep: QueuedRun[] = [];
      for (const run of q) {
        try {
          const res = await fetch('/api/solo/runs', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(run),
          });
          if (res.ok) saved++;
          else if (res.status === 401 || res.status >= 500 || res.status === 429) keep.push(run);
          // other 4xx: drop (level deleted, invalid)
        } catch {
          keep.push(run);
        }
      }
      // merge with anything queued meanwhile
      await update(QUEUE_KEY, (cur: QueuedRun[] | undefined) => {
        const sent = new Set(q.map((r) => `${r.levelId}:${r.playedAt}`));
        const added = (cur ?? []).filter((r) => !sent.has(`${r.levelId}:${r.playedAt}`));
        return [...keep, ...added];
      });
    } catch {
      /* ignore */
    } finally {
      flushing = null;
    }
    return saved;
  })();
  return flushing;
}

/**
 * Wire it up once per screen: flush the queue (logged in) and top up the pack, now and whenever
 * the connection comes back. Returns a cleanup.
 */
export function startOfflineSync(opts: { loggedIn: boolean }): () => void {
  if (typeof window === 'undefined') return () => {};
  const run = () => {
    if (opts.loggedIn) void flushQueue();
    void ensurePack();
  };
  // let the page settle first
  const t = setTimeout(run, 1200);
  window.addEventListener('online', run);
  return () => {
    clearTimeout(t);
    window.removeEventListener('online', run);
  };
}
