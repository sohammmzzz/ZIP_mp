import { describe, expect, it } from 'vitest';
import { selectRetention, summarize, type RetentionLevel, type RetentionPolicy } from '@/server/scheduler/retention';

const now = new Date('2026-11-28T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

let seq = 0;
function lvl(p: Partial<RetentionLevel> & { age: number }): RetentionLevel {
  seq++;
  return {
    id: p.id ?? `id-${seq}`,
    code: p.code ?? `L${seq}`,
    size: p.size ?? 6,
    difficulty: p.difficulty ?? 'easy',
    status: p.status ?? 'active',
    created_at: daysAgo(p.age),
    retired_at: p.retired_at ?? null,
  };
}

const policy = (p: Partial<RetentionPolicy>): RetentionPolicy => ({
  mode: 'none',
  keep_n_per_bucket: 200,
  max_age_days: 90,
  action: 'retire',
  purge_retired_after_days: null,
  ...p,
});

describe('selectRetention', () => {
  it('mode none selects nothing', () => {
    const levels = [lvl({ age: 1000 }), lvl({ age: 1 })];
    const plan = selectRetention(levels, policy({ mode: 'none' }), now, new Set());
    expect(plan.retire).toEqual([]);
    expect(plan.delete).toEqual([]);
  });

  it('keep_newest_n keeps the N newest active levels per size×difficulty bucket', () => {
    const e6 = [lvl({ id: 'e6a', age: 1 }), lvl({ id: 'e6b', age: 2 }), lvl({ id: 'e6c', age: 3 }), lvl({ id: 'e6d', age: 4 })];
    const h7 = [lvl({ id: 'h7a', age: 10, size: 7, difficulty: 'hard' }), lvl({ id: 'h7b', age: 20, size: 7, difficulty: 'hard' })];
    const retired = lvl({ id: 'old', age: 500, status: 'retired', retired_at: daysAgo(400) });
    const plan = selectRetention([...e6, ...h7, retired], policy({ mode: 'keep_newest_n', keep_n_per_bucket: 2 }), now, new Set());
    expect(plan.retire.map((l) => l.id).sort()).toEqual(['e6c', 'e6d']);
    expect(plan.delete).toEqual([]);
  });

  it('retire_older_than_days selects active levels older than max_age_days', () => {
    const levels = [lvl({ id: 'young', age: 10 }), lvl({ id: 'edge', age: 89.9 }), lvl({ id: 'old', age: 91 }), lvl({ id: 'r', age: 200, status: 'retired' })];
    const plan = selectRetention(levels, policy({ mode: 'retire_older_than_days', max_age_days: 90 }), now, new Set());
    expect(plan.retire.map((l) => l.id)).toEqual(['old']);
  });

  it('action delete never deletes a level referenced by match_rounds: it is retired instead', () => {
    const levels = [lvl({ id: 'used', age: 100 }), lvl({ id: 'unused', age: 100 }), lvl({ id: 'new', age: 1 })];
    const plan = selectRetention(levels, policy({ mode: 'retire_older_than_days', max_age_days: 30, action: 'delete' }), now, new Set(['used']));
    expect(plan.delete.map((l) => l.id)).toEqual(['unused']);
    expect(plan.retire.map((l) => l.id)).toEqual(['used']);
    expect(plan.protectedFromDelete.map((l) => l.id)).toEqual(['used']);
    const s = summarize(plan, policy({ mode: 'retire_older_than_days', action: 'delete' }));
    expect(s).toMatchObject({ retire: 1, delete: 1, protectedFromDelete: 1 });
  });

  it('purge_retired_after_days deletes long-retired, unreferenced levels only', () => {
    const levels = [
      lvl({ id: 'r-old', age: 300, status: 'retired', retired_at: daysAgo(100) }),
      lvl({ id: 'r-old-used', age: 300, status: 'retired', retired_at: daysAgo(100) }),
      lvl({ id: 'r-recent', age: 300, status: 'retired', retired_at: daysAgo(5) }),
      lvl({ id: 'active', age: 300 }),
    ];
    const plan = selectRetention(levels, policy({ mode: 'none', purge_retired_after_days: 30 }), now, new Set(['r-old-used']));
    expect(plan.purge.map((l) => l.id)).toEqual(['r-old']);
    expect(plan.delete.map((l) => l.id)).toEqual(['r-old']);
    expect(plan.retire).toEqual([]);
  });
});
