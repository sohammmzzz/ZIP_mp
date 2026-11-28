import { describe, expect, it } from 'vitest';
import { addDays, findDueSlots, jobKey, nextRunAt, parseLocalTime, slotDue, zonedParts, zonedTimeToUtc } from '@/server/scheduler/slots';
import { backoffSeconds, groqBudgetLimit, tokensToday } from '@/server/scheduler/config';
import { orderJobs } from '@/server/scheduler/tick';

const slot = (id: string, local_time: string, timezone = 'UTC', enabled = true) => ({ id, local_time, timezone, enabled });

describe('parseLocalTime', () => {
  it('parses HH:MM and HH:MM:SS', () => {
    expect(parseLocalTime('00:20')).toBe(1200);
    expect(parseLocalTime('23:59:59')).toBe(86399);
    expect(() => parseLocalTime('24:00')).toThrow();
    expect(() => parseLocalTime('nope')).toThrow();
  });
});

describe('zonedParts / zonedTimeToUtc', () => {
  it('gives the local date in the slot timezone', () => {
    const at = new Date('2026-11-28T20:30:00Z');
    expect(zonedParts(at, 'UTC')).toEqual({ date: '2026-11-28', seconds: 20 * 3600 + 30 * 60 });
    // India is UTC+5:30 → already the 29th
    expect(zonedParts(at, 'Asia/Kolkata')).toEqual({ date: '2026-11-29', seconds: 2 * 3600 });
    // Los Angeles is UTC-8 in November
    expect(zonedParts(at, 'America/Los_Angeles').date).toBe('2026-11-28');
  });

  it('round-trips wall time to UTC, including DST days', () => {
    expect(zonedTimeToUtc('2026-11-29', 9 * 3600, 'Asia/Kolkata').toISOString()).toBe('2026-11-29T03:30:00.000Z');
    expect(zonedTimeToUtc('2026-07-01', 9 * 3600, 'Europe/London').toISOString()).toBe('2026-07-01T08:00:00.000Z');
    expect(zonedTimeToUtc('2026-01-01', 9 * 3600, 'Europe/London').toISOString()).toBe('2026-01-01T09:00:00.000Z');
    // US spring-forward 2026-03-08: 02:30 doesn't exist → shifted to 03:30 EDT (07:30Z)
    expect(zonedTimeToUtc('2026-03-08', 2.5 * 3600, 'America/New_York').toISOString()).toBe('2026-03-08T07:30:00.000Z');
    // fall-back 2026-11-01: 01:30 happens twice → the earlier (EDT, 05:30Z)
    expect(zonedTimeToUtc('2026-11-01', 1.5 * 3600, 'America/New_York').toISOString()).toBe('2026-11-01T05:30:00.000Z');
  });

  it('addDays crosses month/year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });
});

describe('slotDue', () => {
  it('is due once the local time has passed, with run_date = local date', () => {
    const now = new Date('2026-11-28T10:00:00Z');
    expect(slotDue(slot('a', '09:59'), now)).toMatchObject({ due: true, runDate: '2026-11-28' });
    expect(slotDue(slot('a', '10:00'), now)).toMatchObject({ due: true });
    expect(slotDue(slot('a', '10:01'), now)).toMatchObject({ due: false, runDate: '2026-11-28' });
  });

  it('uses the slot timezone for both the time and the run_date', () => {
    // 20:30Z = 02:00 on the 29th in Kolkata
    const now = new Date('2026-11-28T20:30:00Z');
    const s = slot('k', '01:00', 'Asia/Kolkata');
    expect(slotDue(s, now)).toMatchObject({ due: true, runDate: '2026-11-29' });
    expect(slotDue(s, now).dueAt.toISOString()).toBe('2026-11-28T19:30:00.000Z');
    // same instant, a 23:00 slot in Los Angeles (12:30 local) is not due yet
    expect(slotDue(slot('la', '23:00', 'America/Los_Angeles'), now)).toMatchObject({ due: false, runDate: '2026-11-28' });
  });

  it('falls back to UTC for an invalid timezone', () => {
    const now = new Date('2026-11-28T10:00:00Z');
    expect(slotDue(slot('x', '09:00', 'Mars/Olympus'), now)).toMatchObject({ due: true, runDate: '2026-11-28' });
  });
});

describe('findDueSlots (idempotency on (slot_id, run_date))', () => {
  const slots = [slot('a', '00:20'), slot('b', '01:56'), slot('c', '23:00'), slot('d', '00:10', 'UTC', false)];

  it('returns due, enabled slots without a job today, oldest first', () => {
    const now = new Date('2026-11-28T02:00:00Z');
    const due = findDueSlots(slots, now, new Set());
    expect(due.map((d) => d.slot.id)).toEqual(['a', 'b']);
    expect(due.every((d) => d.runDate === '2026-11-28')).toBe(true);
  });

  it('skips slots that already have a job for today, and re-creates them the next day', () => {
    const now = new Date('2026-11-28T02:00:00Z');
    const existing = new Set([jobKey('a', '2026-11-28'), jobKey('b', '2026-11-28')]);
    expect(findDueSlots(slots, now, existing)).toEqual([]);
    // running the same tick again changes nothing
    expect(findDueSlots(slots, now, existing)).toEqual([]);
    // next day: yesterday's keys don't block
    const tomorrow = new Date('2026-11-29T02:00:00Z');
    expect(findDueSlots(slots, tomorrow, existing).map((d) => d.slot.id)).toEqual(['a', 'b']);
  });

  it('nextRunAt: today if not yet run, otherwise tomorrow', () => {
    const now = new Date('2026-11-28T02:00:00Z');
    expect(nextRunAt(slot('c', '23:00'), now, new Set())).toMatchObject({ runDate: '2026-11-28', overdue: false });
    expect(nextRunAt(slot('a', '00:20'), now, new Set())).toMatchObject({ runDate: '2026-11-28', overdue: true });
    const r = nextRunAt(slot('a', '00:20'), now, new Set([jobKey('a', '2026-11-28')]));
    expect(r.runDate).toBe('2026-11-29');
    expect(r.at.toISOString()).toBe('2026-11-29T00:20:00.000Z');
  });
});

describe('job ordering and provider budget helpers', () => {
  it('puts manual jobs first and skips seed jobs the seed script is running', () => {
    const jobs = [
      { id: 's1', kind: 'scheduled' as const, created_at: '2026-11-28T00:00:00Z', status: 'pending' as const, progress: {} },
      { id: 'm1', kind: 'manual' as const, created_at: '2026-11-28T05:00:00Z', status: 'pending' as const, progress: {} },
      { id: 'seedScript', kind: 'seed' as const, created_at: '2026-11-27T00:00:00Z', status: 'running' as const, progress: {} },
      { id: 'seedQueued', kind: 'seed' as const, created_at: '2026-11-27T00:00:00Z', status: 'pending' as const, progress: {} },
      { id: 'done', kind: 'manual' as const, created_at: '2026-11-27T00:00:00Z', status: 'succeeded' as const, progress: {} },
    ];
    expect(orderJobs(jobs).map((j) => j.id)).toEqual(['m1', 's1', 'seedQueued']);
  });

  it('groq stop limit and day rollover', () => {
    expect(groqBudgetLimit({ groq_daily_token_budget: 200000, budget_stop_ratio: 0.85 })).toBe(170000);
    const s = { provider: 'groq' as const, day: '2026-11-27', requests_today: 5, tokens_today: 9000, cooldown_until: null, consecutive_errors: 0, updated_at: '' };
    expect(tokensToday(s, new Date('2026-11-27T23:00:00Z'))).toBe(9000);
    expect(tokensToday(s, new Date('2026-11-28T00:01:00Z'))).toBe(0);
  });

  it('backoff grows exponentially, respects retry-after and caps at 15 min', () => {
    const mid = () => 0.5;
    expect(backoffSeconds(0, 0, mid)).toBe(30);
    expect(backoffSeconds(1, 0, mid)).toBe(60);
    expect(backoffSeconds(2, 0, mid)).toBe(120);
    expect(backoffSeconds(10, 0, mid)).toBe(900);
    expect(backoffSeconds(0, 200, mid)).toBe(200);
  });
});
