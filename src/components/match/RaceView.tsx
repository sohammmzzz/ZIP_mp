'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ThumbZone } from '@/components/shell/Screen';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { Board, Controls, Countdown, Timer, useBoardState, type BoardController } from '@/games/path/components';
import type { Puzzle } from '@/games/path/engine';
import { serverNow } from '@/lib/clock';
import { haptic } from '@/lib/haptics';
import { matchApi } from '@/games/path/match/api';
import { shortTime } from '@/games/path/match/format';
import type { PhaseInfo } from '@/games/path/match/matchMachine';
import { matchKeys, useMatchStore } from '@/games/path/match/matchStore';
import type { MatchChannelApi } from '@/games/path/match/useMatchChannel';
import type { MatchSnapshot, RoundView } from '@/games/path/match/types';
import { KNOT_PATH } from '@/components/brand/Can';
import { dur, ease, spring } from '@/styles/motion';
import { FootTapCan, PartnerProgress, PokeBar, WaitingDots } from './bits';
import { MatchHeader, roundTitle } from './MatchHeader';

interface Props {
  snap: MatchSnapshot;
  info: PhaseInfo;
  channel: MatchChannelApi;
}

const BOARD_CLS = 'mx-auto w-full max-w-[min(100%,calc(100dvh-330px))]';
const PROGRESS_EVERY_MS = 250; // ~4/s

/** countdown · playing · waiting for one round. Remounts per round (key = round id). */
export function RaceView({ snap, info, channel }: Props) {
  const round = info.round!;
  const puzzle = snap.current?.roundId === round.id ? snap.current.puzzle : null;
  const partnerProgress = useMatchStore((s) => (s.partnerProgress?.roundId === round.id ? s.partnerProgress.pct : 0));

  return (
    <div className="flex h-screen-d flex-col overflow-hidden">
      <MatchHeader snap={snap} title={roundTitle(snap, round.number, round.difficulty)} />
      {puzzle ? (
        <RaceBoard snap={snap} info={info} channel={channel} round={round} puzzle={puzzle} partnerPct={partnerProgress} />
      ) : (
        <PendingBoard snap={snap} round={round} />
      )}
    </div>
  );
}

/** Before the puzzle is released (starts_at − 300ms): an empty board under the countdown. */
function PendingBoard({ snap, round }: { snap: MatchSnapshot; round: RoundView }) {
  return (
    <>
      <div className="flex justify-center pb-2 pt-1">
        <Timer startedAt={null} className="text-[30px] leading-none" />
      </div>
      <div className="flex flex-1 items-center justify-center px-2">
        <div className={cx(BOARD_CLS, 'relative aspect-square')}>
          <div className="board-surface absolute inset-0 rounded-[26px]" />
          {serverNow() < round.startsAt ? (
            <Countdown goAt={round.startsAt} now={serverNow} />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-[15px] text-muted">
              unwrapping the puzzle <WaitingDots className="ml-1" />
            </div>
          )}
        </div>
      </div>
      <div className="h-[140px]" aria-hidden>
        <PartnerProgress emoji={snap.partner.emoji} name={snap.partner.displayName} pct={0} />
      </div>
    </>
  );
}

function RaceBoard({ snap, info, channel, round, puzzle, partnerPct }: Props & { round: RoundView; puzzle: Puzzle; partnerPct: number }) {
  const toast = useToast();
  const dispatch = useMatchStore((s) => s.dispatch);
  const [go, setGo] = useState(() => serverNow() >= round.startsAt);
  const [showCountdown] = useState(() => serverNow() < round.startsAt);
  const [submitting, setSubmitting] = useState(false);
  const [pendingPath, setPendingPath] = useState<number[] | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [giveUpOpen, setGiveUpOpen] = useState(false);
  const [givingUp, setGivingUp] = useState(false);
  const [stopAt, setStopAt] = useState<number | null>(null);

  const me = round.me;
  const partner = round.partner;
  const myStatus = me?.status ?? 'solving';
  const solving = myStatus === 'solving';
  const penaltyPerHint = snap.config.hintPenaltySeconds * 1000;
  const hintsUsed = me?.hintsUsed ?? 0;
  const locked = !go || !solving || submitting || info.timeUp || givingUp;
  const pendingStats = useRef(0);
  const boardRef = useRef<BoardController | null>(null);

  const submit = useCallback(
    async (path: number[], backtracks: number) => {
      setSubmitting(true);
      setPendingPath(null);
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await matchApi.finish(round.id, path, backtracks);
        if (res.ok) {
          dispatch({
            type: 'my_result',
            roundId: round.id,
            patch: { status: res.data.status, timeMs: res.data.timeMs, rawTimeMs: res.data.rawTimeMs, hintsUsed: res.data.hintsUsed, backtracks },
          });
          channel.sendProgress(round.id, 1);
          setSubmitting(false);
          if (res.data.roundResolved || res.data.status !== 'finished') void channel.refetch();
          return;
        }
        if (res.status === 422) {
          setSubmitting(false);
          toast.show({ id: 'invalid-path', title: res.error, tone: 'you' });
          boardRef.current?.setPath(path.slice(0, -1));
          return;
        }
        if (res.status === 0 || res.status >= 500) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        // 409 etc: the round moved on (deadline, resolved) → resync
        setSubmitting(false);
        toast.show({ id: 'finish-err', title: res.error });
        void channel.refetch();
        return;
      }
      setSubmitting(false);
      pendingStats.current = backtracks;
      setPendingPath(path);
    },
    [channel, dispatch, round.id, toast],
  );

  const board = useBoardState({
    puzzle,
    persistKey: matchKeys.board(snap.match.id),
    locked,
    onComplete: (path, stats) => {
      haptic('success');
      void submit(path, stats.backtracks);
    },
  });
  useEffect(() => {
    boardRef.current = board;
  });

  // Restored a completed board after a refresh but the server never got it: resend.
  const resent = useRef(false);
  useEffect(() => {
    if (resent.current || !go || !solving || !board.completed || submitting) return;
    resent.current = true;
    void submit(board.path.slice(), board.backtracks);
  }, [go, solving, board.completed, board.path, board.backtracks, submitting, submit]);

  // progress broadcast, throttled to ~4/s with a trailing send
  const lastSent = useRef(0);
  const trailing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pct = board.progress;
  useEffect(() => {
    if (!go || !solving) return;
    const send = () => {
      lastSent.current = Date.now();
      channel.sendProgress(round.id, pct);
    };
    const wait = PROGRESS_EVERY_MS - (Date.now() - lastSent.current);
    if (trailing.current) clearTimeout(trailing.current);
    if (wait <= 0) send();
    else trailing.current = setTimeout(send, wait);
    return () => {
      if (trailing.current) clearTimeout(trailing.current);
    };
  }, [pct, go, solving, channel, round.id]);

  const onHint = async () => {
    if (hintBusy || locked) return;
    setHintBusy(true);
    const res = await matchApi.hint(round.id, board.getPath().slice());
    setHintBusy(false);
    if (!res.ok) {
      toast.show({ id: 'hint-err', title: res.error });
      return;
    }
    if (res.data.next >= 0 || res.data.truncateTo < board.path.length) board.applyHint({ truncateTo: res.data.truncateTo, next: res.data.next });
    dispatch({ type: 'my_result', roundId: round.id, patch: { hintsUsed: res.data.hintsUsed } });
    haptic('checkpoint');
  };

  const giveUp = async () => {
    setGivingUp(true);
    const res = await matchApi.giveUp(round.id);
    setGiveUpOpen(false);
    if (!res.ok) {
      setGivingUp(false);
      toast.show({ id: 'giveup-err', title: res.error });
      return;
    }
    setStopAt(serverNow());
    dispatch({ type: 'my_result', roundId: round.id, patch: { status: 'gave_up', timeMs: null, score: 0 } });
    setGivingUp(false);
    if (res.data.roundResolved) void channel.refetch();
  };

  // timer
  const stoppedAt =
    myStatus === 'finished' && me?.rawTimeMs != null
      ? round.startsAt + me.rawTimeMs
      : myStatus !== 'solving'
        ? (stopAt ?? Math.min(serverNow(), round.deadlineAt))
        : info.timeUp
          ? round.deadlineAt
          : null;

  const partnerDone = partner?.status === 'finished';
  const partnerTime = partnerDone ? shortTime(partner?.timeMs) : null;
  const gaveUp = myStatus === 'gave_up' || myStatus === 'timeout';

  return (
    <>
      <div className="relative flex justify-center pb-2 pt-1">
        <Timer
          startedAt={round.startsAt}
          stoppedAt={stoppedAt}
          penaltyMs={hintsUsed * penaltyPerHint}
          now={serverNow}
          className="text-[30px] leading-none"
        />
        <AnimatePresence>
          {hintsUsed > 0 && solving && (
            <m.span
              className="absolute right-5 top-2 text-[12px] text-muted tabular"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              +{(hintsUsed * snap.config.hintPenaltySeconds) | 0}s
            </m.span>
          )}
        </AnimatePresence>
      </div>

      <div className="flex flex-1 items-center justify-center px-2">
        <div className={cx(BOARD_CLS, 'relative')}>
          <Board
            puzzle={puzzle}
            controller={board}
            who="you"
            disabled={locked}
            faded={gaveUp}
            label={`race board, round ${round.number}`}
          />
          {showCountdown && <Countdown goAt={round.startsAt} now={serverNow} onGo={() => setGo(true)} />}
        </div>
      </div>

      {/*
        Partner strip. A fixed-height slot: when your person finishes, the progress row turns into a
        card in place, so nothing covers the board and the board never moves under a finger mid-drag.
      */}
      <div className="relative flex h-[60px] items-center pt-2">
        <AnimatePresence initial={false} mode="popLayout">
          {partnerDone && solving ? (
            <PartnerDoneCard
              key="done"
              emoji={snap.partner.emoji}
              name={snap.partner.displayName}
              time={partnerTime}
              canGiveUp={info.canGiveUp}
            />
          ) : (
            <m.div key="bar" className="w-full" exit={{ opacity: 0 }} transition={{ duration: dur.quick }}>
              <PartnerProgress
                emoji={snap.partner.emoji}
                name={snap.partner.displayName}
                pct={partnerPct}
                done={partnerDone}
                label={partnerDone ? `✓ ${partnerTime}` : partner?.status === 'gave_up' || partner?.status === 'timeout' ? 'out' : undefined}
              />
            </m.div>
          )}
        </AnimatePresence>
      </div>

      {solving && !info.timeUp ? (
        <div className="flex flex-col items-center gap-2 px-4 pt-3" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
          {pendingPath ? (
            <Button size="lg" block onClick={() => submit(pendingPath, pendingStats.current)} loading={submitting}>
              send my line again
            </Button>
          ) : (
            <Controls
              onUndo={board.undo}
              onReset={board.reset}
              onHint={onHint}
              hintBadge={`+${snap.config.hintPenaltySeconds}s`}
              hintDisabled={hintBusy}
              canUndo={board.canUndo}
              pathLength={board.path.length}
              disabled={locked}
              extra={
                <div className="h-11">
                  <AnimatePresence>
                    {info.canGiveUp && (
                      <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.6, duration: dur.base }}>
                        <Button variant="quiet" size="sm" onClick={() => setGiveUpOpen(true)}>
                          give up (no judgment)
                        </Button>
                      </m.div>
                    )}
                  </AnimatePresence>
                </div>
              }
            />
          )}
        </div>
      ) : (
        <WaitingPanel snap={snap} round={round} info={info} channel={channel} />
      )}

      <Sheet
        open={giveUpOpen}
        onClose={() => setGiveUpOpen(false)}
        dismissible={!givingUp}
        title="let this one go?"
        description={`no judgment. ${snap.partner.displayName} takes the round, and the next one starts fresh.`}
      >
        <div className="mt-4 flex flex-col gap-2">
          <Button size="lg" block onClick={giveUp} loading={givingUp}>
            give up this round
          </Button>
          <Button size="lg" block variant="ghost" onClick={() => setGiveUpOpen(false)} disabled={givingUp}>
            keep going
          </Button>
        </div>
      </Sheet>
    </>
  );
}

/**
 * Shown in the partner strip once your person has finished and you're still solving: who, their
 * time, and that finishing still scores (score = 1000 × fastest / yours). It slides up in place,
 * the can hops once, and the phone gives one soft buzz where vibration exists.
 */
function PartnerDoneCard({ emoji, name, time, canGiveUp }: { emoji: string; name: string; time: string | null; canGiveUp: boolean }) {
  const reduce = useReducedMotion();
  useEffect(() => {
    haptic('checkpoint');
  }, []);
  return (
    <m.div
      className="mx-3 flex w-full items-center gap-3 rounded-2xl bg-them-soft px-3.5 py-2 ring-1 ring-them/40"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0 }}
      transition={reduce ? { duration: dur.quick } : spring.soft}
      role="status"
      aria-live="polite"
    >
      <m.span
        className="grid size-9 shrink-0 place-items-center rounded-full bg-surface text-[20px] leading-none shadow-soft"
        aria-hidden
        initial={false}
        animate={reduce ? undefined : { y: [0, -6, 0, -2, 0] }}
        transition={{ duration: 0.6, delay: 0.15, ease: ease.standard }}
      >
        {emoji}
      </m.span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate text-[14px] text-ink">
          <span className="font-medium">{name}</span> tied off in <span className="tabular font-medium text-them-ink">{time}</span>
        </span>
        <span className="block truncate text-[12px] text-muted">
          {canGiveUp ? 'keep going, a finish still scores. or let it go below.' : 'keep going, a finish still scores.'}
        </span>
      </span>
      <svg viewBox="-6 -7 12 11" className="size-4 shrink-0 overflow-visible" aria-hidden>
        <path d={KNOT_PATH} fill="var(--them)" stroke="var(--them)" strokeWidth={1.2} />
      </svg>
    </m.div>
  );
}

/** You're done (finished / gave up / time up): your time, a gentle wait, pokes. */
function WaitingPanel({ snap, round, info, channel }: { snap: MatchSnapshot; round: RoundView; info: PhaseInfo; channel: MatchChannelApi }) {
  const reduce = useReducedMotion();
  const me = round.me;
  const name = snap.partner.displayName;
  let line: string;
  if (info.timeUp && me?.status === 'solving') line = "time's up, wrapping up the round";
  else if (me?.status === 'finished') line = `done in ${shortTime(me.timeMs)} ✓`;
  else if (me?.status === 'gave_up') line = 'you let this one go. no judgment.';
  else line = 'out of time on this one.';

  return (
    <ThumbZone className="items-center">
      <m.div
        className="flex items-center gap-3"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduce ? { duration: dur.base } : spring.soft}
      >
        <FootTapCan size={52} mood={me?.status === 'finished' ? 'happy' : me?.status === 'gave_up' ? 'love' : 'sad'} />
        <div className="flex flex-col gap-0.5 text-left">
          <p className={cx('text-[18px] leading-snug', me?.status === 'finished' ? 'text-you-ink' : 'text-ink')}>{line}</p>
          <p className="text-[14px] text-muted">
            waiting for {name} <WaitingDots /> <span className="text-faint">(no pressure)</span>
          </p>
        </div>
      </m.div>
      <PokeBar onPoke={channel.sendPoke} />
    </ThumbZone>
  );
}
