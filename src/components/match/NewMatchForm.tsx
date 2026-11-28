'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppBar } from '@/components/shell/AppBar';
import { ThumbZone } from '@/components/shell/Screen';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { Stepper } from '@/components/ui/Stepper';
import { PresenceDot } from '@/components/ui/PresenceDot';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';
import { usePartnerPresence } from '@/lib/presence';
import type { MatchDifficulty } from '@/lib/db/types';
import { matchApi } from '@/games/path/match/api';
import { CUSTOM_MAX, CUSTOM_MIN, ROUND_PRESETS, validateRounds } from '@/games/path/match/format';
import { realtimeClient } from '@/games/path/match/realtime';
import { dur, ease } from '@/styles/motion';
import { useOnline } from './useOnline';

const BEAD_MAX = 12;

/** best-of as beads on a string: one bead per round, popping in from the left (stagger by distance). */
function RoundBeads({ n }: { n: number }) {
  const reduce = useReducedMotion();
  const shown = Math.min(n, BEAD_MAX);
  const gap = 200 / (BEAD_MAX + 1);
  return (
    <div className="flex items-center gap-2" aria-hidden>
      <svg viewBox="0 0 200 20" className="h-6 flex-1 overflow-visible">
        <path d="M0 8 Q100 16 200 8" fill="none" stroke="var(--latte)" strokeWidth={1.5} strokeLinecap="round" />
        {Array.from({ length: shown }, (_, i) => {
          const x = gap * (i + 1);
          const y = 8 + 8 * (1 - Math.pow((x - 100) / 100, 2)) * 0.95;
          return (
            <m.circle
              key={i}
              className="zip-bead"
              cx={x}
              cy={y}
              r={5}
              fill={i % 2 ? 'var(--them)' : 'var(--you)'}
              stroke="var(--surface)"
              strokeWidth={1.5}
              initial={reduce ? false : { scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 18, delay: i * 0.04 }}
            />
          );
        })}
      </svg>
      {n > BEAD_MAX && <span className="text-[13px] tabular text-muted">+{n - BEAD_MAX}</span>}
    </div>
  );
}

interface Me {
  user: { id: string; displayName: string } | null;
  partner: { id: string; displayName: string; emoji: string } | null;
}

const DIFFS: { value: MatchDifficulty; label: string }[] = [
  { value: 'easy', label: 'easy' },
  { value: 'medium', label: 'medium' },
  { value: 'hard', label: 'hard' },
  { value: 'mix', label: '🎲 mix' },
];

function initialRounds(raw: string | null): { rounds: number; custom: boolean } {
  const n = raw ? Number.parseInt(raw, 10) : NaN;
  if (!Number.isFinite(n)) return { rounds: 5, custom: false };
  if ((ROUND_PRESETS as readonly number[]).includes(n)) return { rounds: n, custom: false };
  return { rounds: Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, n)), custom: true };
}

/**
 * Match setup (PLAN §2.6): grid, difficulty (mix = a fresh random difficulty each round), rounds
 * (presets 2·3·5·7·10 or custom 3–99) and a bottom-thumb "send invite 💌". Prefills from
 * ?grid=&d=&rounds= (rematch).
 */
export function NewMatchForm() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const online = useOnline();
  const reduce = useReducedMotion();
  const presence = usePartnerPresence();

  const [me, setMe] = useState<Me | null>(null);
  const [grid, setGrid] = useState<'6' | '7'>(() => (params.get('grid') === '7' ? '7' : '6'));
  const [diff, setDiff] = useState<MatchDifficulty>(() => {
    const d = params.get('d');
    return d === 'easy' || d === 'hard' || d === 'mix' ? d : 'medium';
  });
  const init = initialRounds(params.get('rounds'));
  const [rounds, setRounds] = useState(init.rounds);
  const [custom, setCustom] = useState(init.custom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [liveMatchId, setLiveMatchId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j: Me) => alive && setMe(j))
      .catch(() => alive && setMe({ user: null, partner: null }));
    return () => {
      alive = false;
    };
  }, []);

  const roundsError = validateRounds(rounds, custom);
  const partnerName = me?.partner?.displayName ?? 'your person';
  const canSend = online && !!me?.partner && !roundsError && !busy;

  const findLiveMatch = async () => {
    try {
      const sb = await realtimeClient();
      const { data } = await sb
        .from('matches')
        .select('id')
        .in('status', ['invited', 'lobby', 'active'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setLiveMatchId((data as { id: string } | null)?.id ?? null);
    } catch {
      /* ignore */
    }
  };

  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    setError(null);
    haptic('press');
    const res = await matchApi.create({ gridSize: grid === '7' ? 7 : 6, difficulty: diff, totalRounds: rounds });
    if (!res.ok) {
      setBusy(false);
      setError(res.error);
      if (res.code === 'match_in_progress') void findLiveMatch();
      return;
    }
    if (res.data.notice) toast.show({ title: 'heads up', description: res.data.notice, duration: 5000 });
    router.replace(`/games/path/match/${res.data.matchId}`);
  };

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar back="/games/path" title={me?.partner ? `new race with ${partnerName}` : 'new race'} />

      <div className="flex flex-col gap-6 px-4 pt-2">
        {me && !me.partner && (
          <div className="rounded-2xl bg-surface-2 p-4 text-[15px] text-ink">
            races need two. pair up with your person first.{' '}
            <Link href="/home" className="text-you-ink underline underline-offset-4">
              go pair up
            </Link>
          </div>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-medium uppercase tracking-wide text-muted">grid</h2>
          <Segmented
            className="zip-seg"
            label="grid size"
            size="lg"
            value={grid}
            onChange={setGrid}
            options={[
              { value: '6', label: '6×6' },
              { value: '7', label: '7×7' },
            ]}
          />
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-medium uppercase tracking-wide text-muted">difficulty</h2>
          <Segmented className="zip-seg" label="difficulty" size="lg" value={diff} onChange={setDiff} options={DIFFS} />
          <p className="h-4 text-[13px] text-muted">
            {diff === 'mix' ? 'mix = a fresh random difficulty each round' : ' '}
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="text-[13px] font-medium uppercase tracking-wide text-muted">rounds</h2>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="radiogroup" aria-label="rounds">
            {ROUND_PRESETS.map((n) => {
              const on = !custom && rounds === n;
              return (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    haptic('tick');
                    setCustom(false);
                    setRounds(n);
                  }}
                  className={cx(
                    'zip-key flex h-12 min-w-12 shrink-0 items-center justify-center rounded-full px-4 text-[16px] tabular tap transition-colors duration-150 active:scale-95',
                    on ? 'bg-ink text-bg' : 'bg-surface-2 text-ink',
                  )}
                >
                  {n}
                </button>
              );
            })}
            <button
              type="button"
              role="radio"
              aria-checked={custom}
              onClick={() => {
                if (!custom) setRounds((r) => Math.min(CUSTOM_MAX, Math.max(CUSTOM_MIN, r)));
                setCustom(true);
              }}
              className={cx(
                'zip-key flex h-12 shrink-0 items-center justify-center rounded-full px-4 text-[16px] tap transition-colors duration-150 active:scale-95',
                custom ? 'bg-ink text-bg' : 'bg-surface-2 text-ink',
              )}
            >
              custom…
            </button>
          </div>
          <AnimatePresence initial={false}>
            {custom && (
              <m.div
                key="custom"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: dur.base, ease: ease.enter }}
              >
                <Stepper
                  label="rounds"
                  value={rounds}
                  min={CUSTOM_MIN}
                  max={CUSTOM_MAX}
                  onChange={setRounds}
                  unit={(n) => (n === 1 ? 'round' : 'rounds')}
                />
              </m.div>
            )}
          </AnimatePresence>
          <RoundBeads n={rounds} />
          <p className={cx('text-[13px]', roundsError ? 'text-you-ink' : 'text-muted')}>
            {roundsError ?? `best of ${rounds}. every round is played; most points wins.`}
          </p>
        </section>

        {me?.partner && (
          <div className="flex items-center gap-2 text-[14px] text-muted">
            <PresenceDot status={presence.status === 'away' ? 'offline' : presence.status} size={8} />
            <span>
              in-app invite to {partnerName} {me.partner.emoji}
              {presence.status === 'online' || presence.status === 'playing' ? ` · ${partnerName} is online` : ''}. a link to share
              comes next.
            </span>
          </div>
        )}
      </div>

      <ThumbZone>
        {error && (
          <p className="text-center text-[14px] text-you-ink" role="alert">
            {error}
            {liveMatchId && (
              <>
                {' · '}
                <Link href={`/games/path/match/${liveMatchId}`} className="underline underline-offset-4">
                  open it
                </Link>
              </>
            )}
          </p>
        )}
        {!online && <p className="text-center text-[13px] text-muted">you’re offline, races need a connection</p>}
        <Button size="lg" block onClick={send} disabled={!canSend} loading={busy}>
          send invite 💌
        </Button>
      </ThumbZone>
    </div>
  );
}
