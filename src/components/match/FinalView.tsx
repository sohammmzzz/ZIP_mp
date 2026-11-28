'use client';

import { m, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';
import { CanPair } from '@/components/brand/CanBuddy';
import { AmbientBackground } from '@/components/shell/AmbientBackground';
import { ThumbZone } from '@/components/shell/Screen';
import { ButtonLink } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';
import { deferUpdates, markInstallEligible } from '@/lib/pwa';
import { settingsLine, shortTime } from '@/games/path/match/format';
import { clearMatchStorage } from '@/games/path/match/matchStore';
import { finalHeadline, matchTotals, roundOutcome, winnerSide } from '@/games/path/match/scoring';
import type { MatchSnapshot } from '@/games/path/match/types';
import { CountUp } from './bits';
import { MatchHeader } from './MatchHeader';

/** Final summary (PLAN §2.7): winner / "perfectly matched", totals, rounds, times, rematch. */
export function FinalView({ snap }: { snap: MatchSnapshot }) {
  const reduce = useReducedMotion();
  const m0 = snap.match;
  const name = snap.partner.displayName;
  const totals = matchTotals(snap.rounds, snap.me.id);
  const outcome = winnerSide(m0.winnerId, snap.me.id);
  const played = snap.rounds.filter((r) => r.status === 'resolved');
  const maxMs = Math.max(
    1,
    ...played.flatMap((r) => [r.me?.status === 'finished' ? (r.me.timeMs ?? 0) : 0, r.partner?.status === 'finished' ? (r.partner.timeMs ?? 0) : 0]),
  );

  useEffect(() => {
    clearMatchStorage(m0.id);
    deferUpdates(false);
    markInstallEligible();
    if (outcome !== 'partner') haptic('success');
  }, [m0.id, outcome]);

  const rematch = `/games/path/new?grid=${m0.gridSize}&d=${m0.difficulty}&rounds=${m0.totalRounds}`;

  return (
    <div className="relative flex min-h-screen-d flex-col overflow-hidden">
      <AmbientBackground variant="thread" />
      <MatchHeader snap={snap} title={settingsLine(m0)} scores={false} />
      <div className="relative flex flex-1 flex-col gap-5 overflow-y-auto px-5 pb-4">
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          <m.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, ease: [0.32, 0.72, 0, 1] }}
          >
            <CanPair
              width={260}
              tension={1}
              knot
              moodYou={outcome === 'me' ? 'cheer' : 'love'}
              moodThem={outcome === 'partner' ? 'cheer' : 'love'}
              label={outcome === 'tie' ? 'both cans, perfectly matched' : outcome === 'me' ? 'your can cheering' : name + ' can cheering'}
            />
          </m.div>
          <h1 className="font-display font-soft text-[30px] leading-tight text-ink">{outcome === 'tie' ? 'tied. perfectly matched.' : finalHeadline(outcome, name)}</h1>
          <p className="text-[15px]">
            <span className="text-you-ink">
              you <CountUp value={m0.score.me} className="font-medium" />
            </span>
            <span className="text-faint"> · </span>
            <span className="text-them-ink">
              {name} <CountUp value={m0.score.partner} className="font-medium" />
            </span>
          </p>
          <p className="text-[13px] text-muted">
            rounds won {totals.roundsWon.me} – {totals.roundsWon.partner}
          </p>
        </div>

        <div className="rounded-[var(--radius-card)] border border-line/70 bg-surface p-3 shadow-soft">
          <div className="grid grid-cols-[2rem_1fr_1fr] gap-x-3 px-1 pb-1 text-[12px] text-faint">
            <span>#</span>
            <span>you</span>
            <span>{name}</span>
          </div>
          {played.map((r) => {
            const o = roundOutcome(r, snap.me.id);
            const cell = (res: typeof r.me, side: 'me' | 'partner') => {
              const fin = res?.status === 'finished';
              const w = fin ? Math.max(4, Math.round(((res?.timeMs ?? 0) / maxMs) * 100)) : 0;
              return (
                <div className="flex flex-col gap-1">
                  <span className={cx('text-[14px] tabular', o === side ? 'font-medium text-ink' : 'text-muted')}>
                    {fin ? shortTime(res?.timeMs) : res?.status === 'gave_up' ? 'let go' : 'time'} · {res?.score ?? 0}
                  </span>
                  <span className="h-1.5 rounded-full bg-surface-2">
                    <span
                      className={cx('block h-full rounded-full', side === 'me' ? 'bg-you' : 'bg-them')}
                      style={{ width: `${w}%`, opacity: fin ? 0.85 : 0 }}
                    />
                  </span>
                </div>
              );
            };
            return (
              <div key={r.id} className="grid grid-cols-[2rem_1fr_1fr] items-center gap-x-3 border-t border-line/60 px-1 py-2">
                <span className="text-[13px] text-faint tabular">
                  {r.number}
                  {o === 'tie' ? '♡' : ''}
                </span>
                {cell(r.me, 'me')}
                {cell(r.partner, 'partner')}
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="rounded-2xl bg-surface-2 p-3">
            <p className="text-[12px] text-muted">your fastest</p>
            <p className="font-mono text-[18px] text-you-ink tabular">{shortTime(totals.bestMs.me)}</p>
            {totals.bestRound.me && <p className="text-[12px] text-faint">round {totals.bestRound.me}</p>}
          </div>
          <div className="rounded-2xl bg-surface-2 p-3">
            <p className="text-[12px] text-muted">{name}&apos;s fastest</p>
            <p className="font-mono text-[18px] text-them-ink tabular">{shortTime(totals.bestMs.partner)}</p>
            {totals.bestRound.partner && <p className="text-[12px] text-faint">round {totals.bestRound.partner}</p>}
          </div>
        </div>
      </div>

      <ThumbZone className="relative">
        <ButtonLink href={rematch} size="lg" block>
          rematch 💌
        </ButtonLink>
        <div className="grid grid-cols-2 gap-2">
          <ButtonLink href="/home" variant="secondary" size="md">
            home
          </ButtonLink>
          <ButtonLink href="/history" variant="secondary" size="md">
            history
          </ButtonLink>
        </div>
      </ThumbZone>
    </div>
  );
}
