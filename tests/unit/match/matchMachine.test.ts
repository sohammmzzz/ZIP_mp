import { describe, expect, it } from 'vitest';
import { derivePhase, isUnknownRound, nextBoundary, reduceMatch } from '@/games/path/match/matchMachine';
import { ME, PARTNER, T0, iso, matchRow, resultRow, roundRow, snapshot } from './fixtures';

describe('derivePhase', () => {
  it('loading without a snapshot', () => {
    expect(derivePhase(null, T0).phase).toBe('loading');
  });

  it('invited: inviter vs invitee, and lapsed invites read as closed/expired', () => {
    const row = matchRow({ status: 'invited' });
    expect(derivePhase(snapshot(row), T0)).toMatchObject({ phase: 'invited', role: 'inviter' });
    expect(derivePhase(snapshot(row, [], [], PARTNER), T0)).toMatchObject({ phase: 'invited', role: 'invitee' });
    expect(derivePhase(snapshot(row), T0 + 16 * 60_000)).toMatchObject({ phase: 'closed', closedReason: 'expired' });
  });

  it.each(['declined', 'expired', 'cancelled', 'abandoned'] as const)('%s → closed', (status) => {
    expect(derivePhase(snapshot(matchRow({ status })), T0)).toMatchObject({ phase: 'closed', closedReason: status });
  });

  it('lobby, then countdown before starts_at, then playing', () => {
    expect(derivePhase(snapshot(matchRow({ status: 'lobby' })), T0).phase).toBe('lobby');
    const r = roundRow(1);
    const s = snapshot(matchRow({ status: 'active', current_round: 1 }), [r], [resultRow(r.id, ME), resultRow(r.id, PARTNER)]);
    const starts = Date.parse(r.starts_at);
    expect(derivePhase(s, starts - 1000).phase).toBe('countdown');
    const p = derivePhase(s, starts + 10);
    expect(p).toMatchObject({ phase: 'playing', canGiveUp: false, partnerFinished: false, isLastRound: false, timeUp: false });
  });

  it('partner finishes → give up allowed; I finish → waiting; resolved → round_result', () => {
    const r = roundRow(1, { first_finished_at: iso(T0 + 140_000) });
    const m = matchRow({ status: 'active', current_round: 1 });
    const starts = Date.parse(r.starts_at);
    const partnerDone = snapshot(m, [r], [resultRow(r.id, ME), resultRow(r.id, PARTNER, { status: 'finished', time_ms: 40_000 })]);
    expect(derivePhase(partnerDone, starts + 50_000)).toMatchObject({ phase: 'playing', partnerFinished: true, canGiveUp: true });

    const meDone = snapshot(m, [r], [resultRow(r.id, ME, { status: 'finished', time_ms: 30_000 }), resultRow(r.id, PARTNER)]);
    expect(derivePhase(meDone, starts + 50_000).phase).toBe('waiting');

    const gaveUp = snapshot(m, [r], [resultRow(r.id, ME, { status: 'gave_up' }), resultRow(r.id, PARTNER, { status: 'finished' })]);
    expect(derivePhase(gaveUp, starts + 50_000).phase).toBe('waiting');

    const resolved = snapshot(m, [{ ...r, status: 'resolved', winner_id: PARTNER }]);
    expect(derivePhase(resolved, starts + 60_000).phase).toBe('round_result');
  });

  it('past the deadline while solving → playing with timeUp + give up allowed', () => {
    const r = roundRow(1);
    const s = snapshot(matchRow({ status: 'active', current_round: 1 }), [r], [resultRow(r.id, ME), resultRow(r.id, PARTNER)]);
    expect(derivePhase(s, Date.parse(r.deadline_at) + 1)).toMatchObject({ phase: 'playing', timeUp: true, canGiveUp: true });
  });

  it('completed → final; last round flagged', () => {
    expect(derivePhase(snapshot(matchRow({ status: 'completed', current_round: 2 })), T0).phase).toBe('final');
    const r2 = roundRow(2, { status: 'resolved' });
    expect(derivePhase(snapshot(matchRow({ status: 'active', current_round: 2 }), [r2]), T0 + 999_999)).toMatchObject({
      phase: 'round_result',
      isLastRound: true,
    });
  });
});

describe('reduceMatch transitions', () => {
  const r1 = roundRow(1);
  const starts = Date.parse(r1.starts_at);

  it('lobby → (round row insert) → countdown → playing', () => {
    let s = snapshot(matchRow({ status: 'lobby', ready: [ME] }));
    expect(derivePhase(s, starts - 2000).phase).toBe('lobby');
    s = reduceMatch(s, { type: 'round_row', row: r1 })!;
    expect(s.match.currentRound).toBe(1);
    expect(s.match.status).toBe('active');
    expect(s.match.ready).toEqual({ me: false, partner: false });
    expect(derivePhase(s, starts - 2000).phase).toBe('countdown');
    expect(derivePhase(s, starts + 1).phase).toBe('playing');
  });

  it('result rows move playing → waiting → round_result', () => {
    let s = snapshot(matchRow({ status: 'active', current_round: 1 }), [r1], [resultRow(r1.id, ME), resultRow(r1.id, PARTNER)]);
    s = reduceMatch(s, { type: 'my_result', roundId: r1.id, patch: { status: 'finished', timeMs: 30_000, rawTimeMs: 30_000 } })!;
    expect(derivePhase(s, starts + 31_000).phase).toBe('waiting');
    s = reduceMatch(s, { type: 'result_row', row: resultRow(r1.id, PARTNER, { status: 'finished', time_ms: 45_000, score: 667 }) })!;
    expect(s.rounds[0].partner?.score).toBe(667);
    s = reduceMatch(s, { type: 'round_row', row: { ...r1, status: 'resolved', winner_id: ME } })!;
    // known round → results kept
    expect(s.rounds[0].me?.timeMs).toBe(30_000);
    expect(derivePhase(s, starts + 46_000).phase).toBe('round_result');
  });

  it('ready flags: optimistic mine, broadcast partner, ignores other rounds', () => {
    let s = snapshot(matchRow({ status: 'active', current_round: 1 }), [{ ...r1, status: 'resolved' }]);
    s = reduceMatch(s, { type: 'my_ready', round: 1 })!;
    expect(s.match.ready.me).toBe(true);
    const same = reduceMatch(s, { type: 'partner_ready', round: 7 });
    expect(same).toBe(s);
    s = reduceMatch(s, { type: 'partner_ready', round: 1 })!;
    expect(s.match.ready.partner).toBe(true);
  });

  it('match row: completes the match; stale rows are ignored', () => {
    const s = snapshot(matchRow({ status: 'active', current_round: 2, updated_at: iso(T0 + 5000) }));
    const stale = reduceMatch(s, { type: 'match_row', row: matchRow({ status: 'lobby', updated_at: iso(T0) }) });
    expect(stale).toBe(s);
    const done = reduceMatch(s, { type: 'match_row', row: matchRow({ status: 'completed', winner_id: ME, current_round: 2, updated_at: iso(T0 + 9000) }) })!;
    expect(derivePhase(done, T0).phase).toBe('final');
    expect(done.match.winnerId).toBe(ME);
  });

  it('ignores rows for other matches and unknown users', () => {
    const s = snapshot(matchRow({ status: 'active', current_round: 1 }), [r1]);
    expect(reduceMatch(s, { type: 'match_row', row: matchRow({ id: 'other' }) })).toBe(s);
    expect(reduceMatch(s, { type: 'round_row', row: { ...r1, match_id: 'other' } })).toBe(s);
    expect(reduceMatch(s, { type: 'result_row', row: resultRow(r1.id, 'stranger') })).toBe(s);
    expect(isUnknownRound(s, 'nope')).toBe(true);
    expect(isUnknownRound(s, r1.id)).toBe(false);
  });

  it('a snapshot without the puzzle keeps a separately fetched puzzle for the same round', () => {
    let s = snapshot(matchRow({ status: 'active', current_round: 1 }), [r1]);
    const current = { roundId: r1.id, levelCode: 'M6-1', puzzle: { size: 6, checkpoints: [0, 35], walls: [] } };
    s = reduceMatch(s, { type: 'puzzle', current })!;
    const fresh = snapshot(matchRow({ status: 'active', current_round: 1 }), [r1]);
    expect(reduceMatch(s, { type: 'snapshot', snapshot: fresh })!.current).toEqual(current);
  });

  it('nextBoundary: countdown end then deadline', () => {
    const s = snapshot(matchRow({ status: 'active', current_round: 1 }), [r1]);
    expect(nextBoundary(s, starts - 3000)).toBe(starts);
    expect(nextBoundary(s, starts + 1)).toBe(Date.parse(r1.deadline_at) + 250);
    expect(nextBoundary(snapshot(matchRow({ status: 'lobby' })), T0)).toBeNull();
  });
});
