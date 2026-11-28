/**
 * Server clock sync (PLAN §2.7 countdown "timed to server time").
 *
 * Takes N samples of `GET /api/time` and keeps the offset from the sample with the smallest
 * round-trip time (Cristian's algorithm). `serverNow()` = `Date.now() + offset`.
 */

export interface ClockSync {
  offsetMs: number;
  rttMs: number;
  minClientVersion: string | null;
  syncedAt: number;
}

let current: ClockSync | null = null;
let inflight: Promise<ClockSync> | null = null;
const listeners = new Set<(s: ClockSync) => void>();

async function sampleOnce(url: string): Promise<{ offset: number; rtt: number; minClientVersion: string | null }> {
  const t0 = performance.now();
  const wall0 = Date.now();
  const res = await fetch(url, { cache: 'no-store', headers: { accept: 'application/json' } });
  const t1 = performance.now();
  if (!res.ok) throw new Error(`time ${res.status}`);
  const body = (await res.json()) as { now: number; minClientVersion?: string };
  const rtt = t1 - t0;
  // Local wall-clock at the midpoint of the request.
  const localMid = wall0 + rtt / 2;
  return { offset: body.now - localMid, rtt, minClientVersion: body.minClientVersion ?? null };
}

/** Sync with the server. Concurrent callers share one sync. Resolves with offset 0 on failure. */
export function syncClock(opts: { samples?: number; url?: string; force?: boolean } = {}): Promise<ClockSync> {
  const { samples = 5, url = '/api/time', force = false } = opts;
  if (current && !force) return Promise.resolve(current);
  if (inflight) return inflight;
  inflight = (async () => {
    let best: { offset: number; rtt: number; minClientVersion: string | null } | null = null;
    for (let i = 0; i < samples; i++) {
      try {
        const s = await sampleOnce(url);
        if (!best || s.rtt < best.rtt) best = s;
      } catch {
        /* skip failed sample */
      }
    }
    const result: ClockSync = best
      ? { offsetMs: Math.round(best.offset), rttMs: Math.round(best.rtt), minClientVersion: best.minClientVersion, syncedAt: Date.now() }
      : { offsetMs: current?.offsetMs ?? 0, rttMs: -1, minClientVersion: current?.minClientVersion ?? null, syncedAt: Date.now() };
    current = result;
    listeners.forEach((l) => l(result));
    return result;
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Current estimate of the server's epoch ms. Falls back to the local clock before the first sync. */
export function serverNow(): number {
  return Date.now() + (current?.offsetMs ?? 0);
}

export function getClockOffset(): number {
  return current?.offsetMs ?? 0;
}

export function getClockSync(): ClockSync | null {
  return current;
}

export function onClockSync(cb: (s: ClockSync) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Convert a server epoch timestamp into the local `Date.now()` domain. */
export function toLocalTime(serverMs: number): number {
  return serverMs - (current?.offsetMs ?? 0);
}
