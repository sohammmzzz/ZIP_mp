'use client';

import { m, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ThumbZone } from '@/components/shell/Screen';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';
import { matchApi } from '@/games/path/match/api';
import { shortTime } from '@/games/path/match/format';
import type { PhaseInfo } from '@/games/path/match/matchMachine';
import { useMatchStore } from '@/games/path/match/matchStore';
import { isFlawless, kindLine, roundHeadline, roundOutcome, resultLabel } from '@/games/path/match/scoring';
import type { MatchChannelApi } from '@/games/path/match/useMatchChannel';
import type { MatchSnapshot, ResultView } from '@/games/path/match/types';
import { dur, ease, spring } from '@/styles/motion';
import { CountUp, PokeBar, TugOfWar, WaitingDots } from './bits';
import { MatchHeader, roundTitle } from './MatchHeader';

export const AUTO_READY_MS = 8000;

function Row({ name, r, who, winner, delay }: { name: string; r: ResultView | null; who: 'you' | 'them'; winner: boolean; delay: number }) {
  const reduce = useReducedMotion();
  const finished = r?.status === 'finished';
  return (
    <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-4 py-2">
      <span className="relative w-fit text-[17px] text-ink">
        {name}
        {winner && (
          <svg viewBox="0 0 100 6" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-1.5 w-full overflow-visible" aria-hidden>
            <m.path
              d="M1 3 C 30 1, 70 5, 99 3"
              fill="none"
              stroke={who === 'you' ? 'var(--you)' : 'var(--them)'}
              strokeWidth={2.5}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: reduce ? 1 : 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: dur.slow, delay: delay + 0.3, ease: ease.standard }}
            />
          </svg>
        )}
      </span>
      <span className="font-mono text-[16px] tabular text-muted">{finished ? shortTime(r?.timeMs) : resultLabel(r)}</span>
      <span className={cx('min-w-16 text-right text-[17px] font-medium', who === 'you' ? 'text-you-ink' : 'text-them-ink')}>
        <CountUp value={r?.score ?? 0} prefix="+" delay={delay} />
      </span>
      <span className="col-span-3 h-4 text-[12px] text-faint">
        {isFlawless(r) ? '✓ flawless' : finished && (r?.hintsUsed ?? 0) > 0 ? `${r?.hintsUsed} hint${r?.hintsUsed === 1 ? '' : 's'} · ${r?.backtracks} back` : finished ? `${r?.backtracks} back` : ''}
      </span>
    </div>
  );
}

/** Round result (§3.3 #11): who took it, both rows count up, running totals, then Ready / auto in 8s. */
export function RoundResultView({ snap, info, channel }: { snap: MatchSnapshot; info: PhaseInfo; channel: MatchChannelApi }) {
  const reduce = useReducedMotion();
  const round = info.round!;
  const m0 = snap.match;
  const outcome = roundOutcome(round, snap.me.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(Math.ceil(AUTO_READY_MS / 1000));
  const fired = useRef(false);
  const tallying = info.isLastRound; // match row "completed" is on its way
  const prevMe = m0.score.me - (round.me?.score ?? 0);
  const prevPartner = m0.score.partner - (round.partner?.score ?? 0);

  const ready = useCallback(async () => {
    if (fired.current) return;
    fired.current = true;
    setBusy(true);
    setError(null);
    channel.sendReady(m0.currentRound);
    const res = await matchApi.ready(m0.id);
    setBusy(false);
    if (!res.ok) {
      fired.current = false;
      if (res.code === 'round_in_progress' || res.code === 'match_over' || res.code === 'wrong_round') {
        void channel.refetch();
        return;
      }
      setError(res.error);
      return;
    }
    useMatchStore.getState().dispatch({ type: 'my_ready', round: m0.currentRound });
    void channel.refetch();
  }, [channel, m0.currentRound, m0.id]);

  useEffect(() => {
    if (outcome === 'me') haptic('success');
  }, [outcome]);

  // auto-ready after ~8s (both clients do this, so the next round starts on its own)
  useEffect(() => {
    if (tallying || m0.ready.me) return;
    const started = Date.now();
    const id = setInterval(() => {
      const ms = AUTO_READY_MS - (Date.now() - started);
      setLeft(Math.max(0, Math.ceil(ms / 1000)));
      if (ms <= 0) {
        clearInterval(id);
        void ready();
      }
    }, 250);
    return () => clearInterval(id);
  }, [tallying, m0.ready.me, ready]);

  const name = snap.partner.displayName;
  return (
    <div className="flex min-h-screen-d flex-col">
      <MatchHeader snap={snap} title={roundTitle(snap, round.number, round.difficulty)} scores={false} />
      <div className="flex flex-1 flex-col justify-center gap-6 px-6">
        <m.h1
          className="text-center font-display font-soft text-[30px] leading-tight text-ink"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduce ? { duration: dur.base } : spring.soft}
        >
          {roundHeadline(outcome, round.number, name)}
        </m.h1>

        <TugOfWar
          lean={outcome === 'me' ? -1 : outcome === 'partner' ? 1 : 0}
          delay={0.35}
          moodYou={outcome === 'me' ? 'cheer' : outcome === 'tie' ? 'love' : outcome === 'partner' ? 'sad' : 'thinking'}
          moodThem={outcome === 'partner' ? 'cheer' : outcome === 'tie' ? 'love' : outcome === 'me' ? 'sad' : 'thinking'}
        />

        <m.div
          className="rounded-[var(--radius-card)] border border-line/70 bg-surface px-4 py-2 shadow-soft"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.32, 0.72, 0, 1], delay: 0.1 }}
        >
          <Row name="you" r={round.me} who="you" winner={outcome === 'me' || outcome === 'tie'} delay={0.15} />
          <Row name={name} r={round.partner} who="them" winner={outcome === 'partner' || outcome === 'tie'} delay={0.3} />
          <div className="my-1 h-px bg-line" />
          <div className="flex items-baseline justify-between py-2 text-[15px]">
            <span className="text-muted">total</span>
            <span>
              <span className="text-you-ink">
                you <CountUp value={m0.score.me} from={Math.max(0, prevMe)} delay={0.5} className="font-medium" />
              </span>
              <span className="text-faint"> · </span>
              <span className="text-them-ink">
                {name} <CountUp value={m0.score.partner} from={Math.max(0, prevPartner)} delay={0.5} className="font-medium" />
              </span>
            </span>
          </div>
        </m.div>

        <m.p
          className="text-center text-[15px] text-muted"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.9, duration: dur.base }}
        >
          {kindLine(outcome, name, round.number)}
        </m.p>
        <PokeBar onPoke={channel.sendPoke} />
      </div>

      <ThumbZone>
        {error && <p className="text-center text-[14px] text-you-ink">{error}</p>}
        {tallying ? (
          <p className="text-center text-[15px] text-muted">
            tallying up <WaitingDots />
          </p>
        ) : (
          <>
            <p className="text-center text-[14px] text-muted">
              {m0.ready.me && m0.ready.partner
                ? 'here we go'
                : m0.ready.me
                  ? `waiting for ${name}…`
                  : m0.ready.partner
                    ? `${name} is ready · next round in ${left}`
                    : `next round in ${left}`}
            </p>
            <Button size="lg" block onClick={ready} loading={busy} disabled={m0.ready.me}>
              {m0.ready.me ? '✓ ready' : 'ready'}
            </Button>
          </>
        )}
      </ThumbZone>
    </div>
  );
}
