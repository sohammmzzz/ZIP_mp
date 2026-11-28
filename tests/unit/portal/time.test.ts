import { describe, expect, it } from 'vitest';
import { bestStatus, formatDuration, formatLastSeen, hourDiff, isValidTimezone, localTimeIn, presenceLabel, timeLine } from '@/components/portal/lib/time';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('formatLastSeen', () => {
  it('says active now within 2 minutes', () => {
    expect(formatLastSeen(ago(30_000), NOW)).toBe('active now');
  });
  it('uses minutes, hours, yesterday, days', () => {
    expect(formatLastSeen(ago(12 * 60_000), NOW)).toBe('last seen 12m ago');
    expect(formatLastSeen(ago(3 * 3600_000), NOW)).toBe('last seen 3h ago');
    expect(formatLastSeen(ago(30 * 3600_000), NOW)).toBe('last seen yesterday');
    expect(formatLastSeen(ago(4 * 86400_000), NOW)).toBe('last seen 4d ago');
    expect(formatLastSeen(ago(90 * 86400_000), NOW)).toBe('last seen a while ago');
  });
  it('handles missing / bad input', () => {
    expect(formatLastSeen(null, NOW)).toBe('not here yet');
    expect(formatLastSeen('nope', NOW)).toBe('not here yet');
  });
});

describe('presence', () => {
  it('labels statuses', () => {
    expect(presenceLabel('online', null, NOW)).toBe('active now');
    expect(presenceLabel('playing', null, NOW)).toBe('playing right now');
    expect(presenceLabel('away', null, NOW)).toBe('stepped away');
    expect(presenceLabel('offline', ago(5 * 60_000), NOW)).toBe('last seen 5m ago');
  });
  it('merges tabs: most present wins', () => {
    expect(bestStatus([])).toBe('offline');
    expect(bestStatus(['away', 'online'])).toBe('online');
    expect(bestStatus(['online', 'playing', 'away'])).toBe('playing');
    expect(bestStatus(['bogus', undefined, null])).toBe('offline');
  });
});

describe('time zones', () => {
  it('validates zones', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidTimezone('Mars/Olympus')).toBe(false);
    expect(isValidTimezone('')).toBe(false);
  });
  it('formats local time', () => {
    expect(localTimeIn('UTC', NOW)).toBe('12:00pm');
    expect(localTimeIn('Asia/Kolkata', NOW)).toBe('5:30pm');
    expect(localTimeIn('America/New_York', Date.parse('2026-11-29T04:40:00Z'))).toBe('11:40pm');
  });
  it('writes a cute line', () => {
    expect(timeLine('Arya', 'America/New_York', Date.parse('2026-11-29T04:40:00Z'))).toMatch(/^it's 11:40pm for Arya/);
  });
  it('computes hour differences', () => {
    expect(hourDiff('UTC', 'Asia/Kolkata', NOW)).toBe(5.5);
    expect(hourDiff('Asia/Kolkata', 'UTC', NOW)).toBe(-5.5);
  });
});

describe('formatDuration', () => {
  it('formats m:ss and tenths', () => {
    expect(formatDuration(48_000)).toBe('0:48');
    expect(formatDuration(65_300, { tenths: true })).toBe('1:05.3');
    expect(formatDuration(null)).toBe('–');
  });
});
