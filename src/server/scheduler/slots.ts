/**
 * Slot due-time maths (PLAN §6.2 step 4, §6.3). Pure: no DB, no Next. Times are wall-clock in the
 * slot's IANA timezone; `run_date` is the slot's *local* calendar date, which together with
 * slot_id is the idempotency key in job_runs (unique (slot_id, run_date)).
 */

export interface SlotLike {
  id: string;
  local_time: string; // "HH:MM" or "HH:MM:SS"
  timezone: string;
  enabled?: boolean;
}

export interface ZonedParts {
  date: string; // YYYY-MM-DD
  /** seconds since local midnight */
  seconds: number;
}

const fmtCache = new Map<string, Intl.DateTimeFormat>();

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function formatter(tz: string): Intl.DateTimeFormat {
  const key = isValidTimeZone(tz) ? tz : 'UTC';
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: key,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    fmtCache.set(key, f);
  }
  return f;
}

/** Local calendar date + seconds-of-day of `at` in `tz` (invalid tz → UTC). */
export function zonedParts(at: Date, tz: string): ZonedParts {
  const parts = Object.fromEntries(formatter(tz).formatToParts(at).map((p) => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    seconds: hour * 3600 + Number(parts.minute) * 60 + Number(parts.second),
  };
}

/** "HH:MM[:SS]" → seconds since midnight. */
export function parseLocalTime(t: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t.trim());
  if (!m) throw new Error(`invalid local_time "${t}"`);
  const h = Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3] ?? 0);
  if (h > 23 || min > 59 || s > 59) throw new Error(`invalid local_time "${t}"`);
  return h * 3600 + min * 60 + s;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** UTC offset of `tz` at instant `at`, in ms (local − UTC). */
function offsetMs(at: Date, tz: string): number {
  const p = zonedParts(at, tz);
  const localAsUtc = Date.parse(`${p.date}T00:00:00Z`) + p.seconds * 1000;
  return localAsUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * The instant at which wall time `date` + `seconds` occurs in `tz`. For a DST gap the result is
 * shifted forward by the gap; for an overlap the earlier instant is returned.
 */
export function zonedTimeToUtc(date: string, seconds: number, tz: string): Date {
  const guess = Date.parse(`${date}T00:00:00Z`) + seconds * 1000;
  const o1 = offsetMs(new Date(guess), tz);
  const o2 = offsetMs(new Date(guess - o1), tz);
  const candidates = [...new Set([guess - o1, guess - o2, guess - o1 - 3600_000, guess - o2 - 3600_000])].sort((a, b) => a - b);
  const matches = (t: number) => {
    const p = zonedParts(new Date(t), tz);
    return p.date === date && p.seconds === seconds;
  };
  const exact = candidates.find(matches); // earliest instant with that wall time (overlap → first)
  if (exact !== undefined) return new Date(exact);
  // DST gap: the wall time doesn't exist; use the instant just after the jump
  return new Date(Math.max(guess - o1, guess - o2));
}

export interface SlotDue {
  /** Local date in the slot's timezone at `now`: the run_date for today's occurrence. */
  runDate: string;
  /** Whether today's occurrence time has passed. */
  due: boolean;
  /** Instant of today's occurrence. */
  dueAt: Date;
}

/** Is the slot's occurrence for its local "today" due at `now`? */
export function slotDue(slot: SlotLike, now: Date): SlotDue {
  const tz = isValidTimeZone(slot.timezone) ? slot.timezone : 'UTC';
  const p = zonedParts(now, tz);
  const secs = parseLocalTime(slot.local_time);
  return { runDate: p.date, due: p.seconds >= secs, dueAt: zonedTimeToUtc(p.date, secs, tz) };
}

/**
 * Slots that need a new job: enabled, due today (local), and with no job_run for
 * (slot_id, runDate). `existing` is a set of `${slot_id}|${run_date}` keys.
 */
export function findDueSlots<S extends SlotLike>(slots: S[], now: Date, existing: Set<string>): Array<{ slot: S; runDate: string; dueAt: Date }> {
  const out: Array<{ slot: S; runDate: string; dueAt: Date }> = [];
  for (const slot of slots) {
    if (slot.enabled === false) continue;
    let d: SlotDue;
    try {
      d = slotDue(slot, now);
    } catch {
      continue;
    }
    if (!d.due) continue;
    if (existing.has(jobKey(slot.id, d.runDate))) continue;
    out.push({ slot, runDate: d.runDate, dueAt: d.dueAt });
  }
  return out.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}

export const jobKey = (slotId: string, runDate: string) => `${slotId}|${runDate}`;

/**
 * Next occurrence of a slot that has not run yet: today's if not due or due but without a job,
 * otherwise tomorrow's (local).
 */
export function nextRunAt(slot: SlotLike, now: Date, existing: Set<string>): { runDate: string; at: Date; overdue: boolean } {
  const tz = isValidTimeZone(slot.timezone) ? slot.timezone : 'UTC';
  const d = slotDue(slot, now);
  if (!existing.has(jobKey(slot.id, d.runDate))) return { runDate: d.runDate, at: d.dueAt, overdue: d.due };
  const tomorrow = addDays(d.runDate, 1);
  return { runDate: tomorrow, at: zonedTimeToUtc(tomorrow, parseLocalTime(slot.local_time), tz), overdue: false };
}

/** Candidate run dates (local, per slot timezone) for `now`: used to query existing job_runs. */
export function candidateRunDates(slots: SlotLike[], now: Date): string[] {
  const s = new Set<string>();
  for (const slot of slots) s.add(zonedParts(now, slot.timezone).date);
  return [...s];
}
