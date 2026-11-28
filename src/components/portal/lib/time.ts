/** Small, pure time helpers for the portal (unit-tested in tests/unit/portal). */

export type PresenceStatus = 'online' | 'playing' | 'away' | 'offline';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** "active now" · "last seen 12m ago" · "last seen 3h ago" · "last seen yesterday" · "last seen 4d ago" */
export function formatLastSeen(lastSeenAt: string | number | null | undefined, now = Date.now()): string {
  if (lastSeenAt == null) return 'not here yet';
  const t = typeof lastSeenAt === 'number' ? lastSeenAt : Date.parse(lastSeenAt);
  if (!Number.isFinite(t)) return 'not here yet';
  const ago = Math.max(0, now - t);
  if (ago < 2 * MIN) return 'active now';
  if (ago < HOUR) return `last seen ${Math.floor(ago / MIN)}m ago`;
  if (ago < DAY) return `last seen ${Math.floor(ago / HOUR)}h ago`;
  if (ago < 2 * DAY) return 'last seen yesterday';
  if (ago < 30 * DAY) return `last seen ${Math.floor(ago / DAY)}d ago`;
  return 'last seen a while ago';
}

/** One short line for a status (+ last seen when not here). */
export function presenceLabel(status: PresenceStatus, lastSeenAt: string | number | null | undefined, now = Date.now()): string {
  switch (status) {
    case 'online':
      return 'active now';
    case 'playing':
      return 'playing right now';
    case 'away':
      return 'stepped away';
    default:
      return formatLastSeen(lastSeenAt, now);
  }
}

/** Ranking used to merge several tabs of the same person: the "most present" wins. */
export const PRESENCE_RANK: Record<PresenceStatus, number> = { playing: 3, online: 2, away: 1, offline: 0 };

export function bestStatus(statuses: Array<string | undefined | null>): PresenceStatus {
  let best: PresenceStatus = 'offline';
  for (const s of statuses) {
    const v = (s === 'online' || s === 'playing' || s === 'away' ? s : null) as PresenceStatus | null;
    if (v && PRESENCE_RANK[v] > PRESENCE_RANK[best]) best = v;
  }
  return best;
}

export function isValidTimezone(tz: string | null | undefined): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Hour (0–23) and minute in a timezone. Falls back to UTC for unknown zones. */
export function partsIn(tz: string, now = Date.now()): { hour: number; minute: number } {
  const zone = isValidTimezone(tz) ? tz : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return { hour, minute };
}

/** "11:40pm" */
export function localTimeIn(tz: string, now = Date.now()): string {
  const { hour, minute } = partsIn(tz, now);
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`;
}

/** A gentle line about the time where your person is. */
export function timeLine(name: string, tz: string, now = Date.now()): string {
  const { hour } = partsIn(tz, now);
  const at = localTimeIn(tz, now);
  if (hour >= 23 || hour < 5) return `it's ${at} for ${name}. a sleepy hour 🌙`;
  if (hour < 9) return `it's ${at} for ${name}. coffee o'clock ☕`;
  if (hour < 12) return `it's ${at} for ${name}. good morning over there`;
  if (hour < 14) return `it's ${at} for ${name}. lunch-ish`;
  if (hour < 18) return `it's ${at} for ${name}. afternoon light`;
  return `it's ${at} for ${name}. evening, softly`;
}

/** Hours between two zones right now, e.g. +5.5 means theirs is ahead. */
export function hourDiff(myTz: string, theirTz: string, now = Date.now()): number {
  const off = (tz: string) => {
    const zone = isValidTimezone(tz) ? tz : 'UTC';
    const d = new Date(now);
    const local = new Date(d.toLocaleString('en-US', { timeZone: zone }));
    const utc = new Date(d.toLocaleString('en-US', { timeZone: 'UTC' }));
    return (local.getTime() - utc.getTime()) / HOUR;
  };
  return Math.round((off(theirTz) - off(myTz)) * 4) / 4;
}

/** Greeting for the portal header, from your own local hour. */
export function greeting(hour: number): string {
  if (hour < 5) return 'still up?';
  if (hour < 12) return 'good morning';
  if (hour < 18) return 'hey there';
  return 'good evening';
}

/** "0:48" · "1:05.3" style durations (tabular). */
export function formatDuration(ms: number | null | undefined, opts: { tenths?: boolean } = {}): string {
  if (ms == null || !Number.isFinite(ms)) return '–';
  const total = Math.max(0, ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const base = `${m}:${String(s).padStart(2, '0')}`;
  if (!opts.tenths) return base;
  return `${base}.${Math.floor((total % 1000) / 100)}`;
}

/** "today" · "yesterday" · "mon 3 nov" */
export function formatDay(iso: string, now = Date.now()): string {
  const d = new Date(iso);
  const today = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(today) - startOf(d)) / DAY);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  return d
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) })
    .toLowerCase()
    .replace(',', '');
}
