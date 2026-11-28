'use client';

import { AnimatePresence, m } from 'motion/react';
import { useEffect, useReducer } from 'react';
import { ThumbZone } from '@/components/shell/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { onClockSync, serverNow, syncClock } from '@/lib/clock';
import { usePresenceActivity } from '@/lib/presence';
import { deferUpdates } from '@/lib/pwa';
import { matchApi } from '@/games/path/match/api';
import { derivePhase, nextBoundary, type Phase } from '@/games/path/match/matchMachine';
import { useMatchStore } from '@/games/path/match/matchStore';
import { useMatchChannel } from '@/games/path/match/useMatchChannel';
import { dur, ease } from '@/styles/motion';
import { WaitingDots, PokeLayer } from './bits';
import { FinalView } from './FinalView';
import { ClosedView, InviteView, LobbyView } from './LobbyViews';
import { RaceView } from './RaceView';
import { RoundResultView } from './RoundResultView';

const PLAYING: Phase[] = ['countdown', 'playing', 'waiting'];

/**
 * /games/path/match/[id]: wires the store, realtime and clock, derives the phase
 * (matchMachine.derivePhase) and renders the view for it.
 */
export function MatchScreen({ matchId }: { matchId: string }) {
  const open = useMatchStore((s) => s.open);
  const snap = useMatchStore((s) => (s.matchId === matchId ? s.snap : null));
  const error = useMatchStore((s) => s.error);
  const [, tick] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    open(matchId);
  }, [open, matchId]);

  const meId = snap?.me.id ?? null;
  const channel = useMatchChannel(matchId, meId);

  // first load (the channel refetches again once subscribed)
  const { refetch } = channel;
  useEffect(() => {
    void refetch();
  }, [refetch]);

  // server clock offset (countdown + timers use serverNow)
  useEffect(() => {
    void syncClock();
    return onClockSync(() => tick());
  }, []);

  // no SW update prompts mid-race (PLAN §8.6)
  useEffect(() => {
    deferUpdates(true);
    return () => deferUpdates(false);
  }, []);

  const now = serverNow();
  const info = derivePhase(snap, now);
  usePresenceActivity(PLAYING.includes(info.phase) ? 'playing' : null);

  // re-derive at the next time boundary (countdown end, deadline, invite expiry)
  useEffect(() => {
    const at = nextBoundary(snap, serverNow());
    if (at == null) return;
    const t = setTimeout(tick, Math.max(0, at - serverNow()) + 20);
    return () => clearTimeout(t);
  }, [snap]);

  // the server resolves an overdue round on snapshot fetch: ask once the deadline passes
  const roundId = info.round?.id;
  const overdue = info.phase === 'playing' && info.timeUp;
  const waitingPastDeadline = info.phase === 'waiting' && info.round && now > info.round.deadlineAt;
  useEffect(() => {
    if (!overdue && !waitingPastDeadline) return;
    const t = setTimeout(() => void refetch(), 600);
    return () => clearTimeout(t);
  }, [overdue, waitingPastDeadline, refetch, roundId]);

  // fetch the puzzle at starts_at − 300ms (snapshot only carries it once released)
  const needPuzzle = !!info.round && info.round.status !== 'resolved' && !info.hasPuzzle && PLAYING.includes(info.phase);
  const startsAt = info.round?.startsAt ?? 0;
  useEffect(() => {
    if (!needPuzzle || !roundId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let tries = 0;
    const attempt = async () => {
      const res = await matchApi.puzzle(roundId);
      if (cancelled) return;
      if (res.ok) {
        useMatchStore.getState().dispatch({
          type: 'puzzle',
          current: { roundId: res.data.roundId, levelCode: res.data.levelCode, puzzle: res.data.puzzle },
        });
        return;
      }
      if (++tries < 40 && (res.status === 425 || res.status === 0 || res.status >= 500)) {
        timer = setTimeout(attempt, res.status === 425 ? 120 : 600);
      }
    };
    timer = setTimeout(attempt, Math.max(0, startsAt - 280 - serverNow()));
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [needPuzzle, roundId, startsAt]);

  let view: React.ReactNode;
  if (!snap) {
    view = error ? (
      <div className="flex min-h-screen-d flex-col">
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <div className="text-[40px]" aria-hidden>
            🥫
          </div>
          <h1 className="font-display font-soft text-[24px] text-ink">{error.status === 404 ? 'race not found' : 'couldn’t load the race'}</h1>
          <p className="text-[15px] text-muted">{error.status === 404 ? 'it may have ended, or the link isn’t yours.' : error.message}</p>
        </div>
        <ThumbZone>
          {error.status !== 404 && (
            <Button size="lg" block onClick={() => void channel.refetch()}>
              try again
            </Button>
          )}
          <ButtonLink href="/games/path" size="lg" block variant="ghost">
            back to zip
          </ButtonLink>
        </ThumbZone>
      </div>
    ) : (
      <div className="flex min-h-screen-d items-center justify-center text-[15px] text-muted">
        <span>
          opening the race <WaitingDots />
        </span>
      </div>
    );
  } else {
    const props = { snap, info, channel };
    switch (info.phase) {
      case 'invited':
        view = <InviteView {...props} />;
        break;
      case 'lobby':
        view = <LobbyView {...props} />;
        break;
      case 'countdown':
      case 'playing':
      case 'waiting':
        view = <RaceView key={info.round!.id} {...props} />;
        break;
      case 'round_result':
        view = <RoundResultView key={`r${info.round!.id}`} {...props} />;
        break;
      case 'final':
        view = <FinalView snap={snap} />;
        break;
      default:
        view = <ClosedView {...props} />;
    }
  }

  // RaceView persists across countdown → playing → waiting (same key), so transitions only fade
  // between distinct screens.
  const screenKey = !snap ? 'loading' : PLAYING.includes(info.phase) ? `race-${info.round?.id}` : `${info.phase}-${info.round?.id ?? ''}`;

  return (
    <>
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={screenKey}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, transition: { duration: dur.quick, ease: ease.exit } }}
          transition={{ duration: dur.base, ease: ease.standard }}
        >
          {view}
        </m.div>
      </AnimatePresence>
      <PokeLayer />
    </>
  );
}
