import { describe, expect, it } from 'vitest';
import { parseDifficulty, parseIdList, parseSize, pickLevelId, pickMany } from '@/app/api/solo/_lib/pick';

const ids = ['a', 'b', 'c', 'd'];
const at = (d: number) => new Date(Date.UTC(2026, 10, d)).toISOString();

describe('pickLevelId', () => {
  it('returns null without candidates', () => {
    expect(pickLevelId([], [])).toBeNull();
  });
  it('picks an unseen level first', () => {
    const plays = [
      { levelId: 'a', playedAt: at(1) },
      { levelId: 'b', playedAt: at(2) },
      { levelId: 'c', playedAt: at(3) },
    ];
    expect(pickLevelId(ids, plays)).toEqual({ id: 'd', reason: 'unseen' });
  });
  it('falls back to the least recently played', () => {
    const plays = [
      { levelId: 'a', playedAt: at(5) },
      { levelId: 'b', playedAt: at(2) },
      { levelId: 'c', playedAt: at(9) },
      { levelId: 'd', playedAt: at(7) },
    ];
    expect(pickLevelId(ids, plays)).toEqual({ id: 'b', reason: 'least_recent' });
  });
  it('respects exclude, but never returns nothing when everything is excluded', () => {
    const plays = ids.map((id, i) => ({ levelId: id, playedAt: at(i + 1) }));
    expect(pickLevelId(ids, plays, ['a'])?.id).toBe('b');
    expect(pickLevelId(['a'], [], ['a'])?.id).toBe('a');
  });
  it('is random among unseen', () => {
    expect(pickLevelId(ids, [], [], () => 0)?.id).toBe('a');
    expect(pickLevelId(ids, [], [], () => 0.99)?.id).toBe('d');
  });
});

describe('pickMany', () => {
  it('prefers unseen, then oldest, capped at n', () => {
    const plays = [
      { levelId: 'a', playedAt: at(9) },
      { levelId: 'b', playedAt: at(1) },
    ];
    const out = pickMany(ids, plays, 3, () => 0);
    expect(out).toHaveLength(3);
    expect(new Set(out.slice(0, 2))).toEqual(new Set(['c', 'd']));
    expect(out[2]).toBe('b');
  });
});

describe('parsers', () => {
  it('parses query params defensively', () => {
    expect(parseSize('7')).toBe(7);
    expect(parseSize('9')).toBe(6);
    expect(parseDifficulty('hard')).toBe('hard');
    expect(parseDifficulty('extreme')).toBe('easy');
    const u = '123e4567-e89b-12d3-a456-426614174000';
    expect(parseIdList(`${u},nope, ${u}`)).toEqual([u, u]);
    expect(parseIdList(null)).toEqual([]);
  });
});
