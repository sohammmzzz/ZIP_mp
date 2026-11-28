'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppBar } from '@/components/shell/AppBar';
import { Button, ButtonLink } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { SoloGame, type SoloResult } from '@/games/path/components/SoloGame';
import type { Level } from '@/games/path/engine';
import {
  addSeen,
  bucketKey,
  ensurePack,
  getLocalBests,
  getSeen,
  isOnline,
  recordLocalBest,
  removeFromPack,
  startOfflineSync,
  submitRun,
  takeFromPack,
} from '@/lib/offline-pack';
import { usePresenceActivity } from '@/lib/presence';
import { session } from '@/lib/storage';
import { setSoloChoice } from './soloPrefs';

export interface SoloScreenProps {
  viewer: { id: string } | null;
  size: 6 | 7;
  difficulty: 'easy' | 'medium' | 'hard';
  /** server-side best for this bucket (logged in) */
  serverBestMs: number | null;
}

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; level: Level; from: 'online' | 'pack' }
  | { kind: 'empty'; offline: boolean; message: string };

const currentKey = (size: number, d: string) => `tincan:path:solo:current:${size}-${d}`;

/** /games/path/solo: fetches a level (or uses the offline pack), plays it, saves the run. */
export function SoloScreen({ viewer, size, difficulty, serverBestMs }: SoloScreenProps) {
  usePresenceActivity('playing');
  const toast = useToast();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [bestMs, setBestMs] = useState<number | null>(serverBestMs);
  const recent = useRef<string[]>([]);
  const bucket = bucketKey(size, difficulty);

  useEffect(() => {
    setSoloChoice({ size: String(size) as '6' | '7', d: difficulty });
    const local = getLocalBests()[bucket];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- merge with the browser's own best
    setBestMs((b) => (local != null && (b == null || local < b) ? local : b));
  }, [bucket, size, difficulty]);

  useEffect(() => startOfflineSync({ loggedIn: !!viewer }), [viewer]);

  const load = useCallback(
    async (opts: { fresh?: boolean } = {}) => {
      setState({ kind: 'loading' });
      // restore the puzzle you were on (refresh mid-solve)
      if (!opts.fresh) {
        const saved = session.get<Level | null>(currentKey(size, difficulty), null);
        if (saved?.id && saved.solution?.length) {
          setState({ kind: 'ready', level: saved, from: 'online' });
          return;
        }
      }
      const exclude = recent.current.slice(-8);
      let level: Level | null = null;
      let from: 'online' | 'pack' = 'online';
      let serverMsg: string | null = null;

      if (isOnline()) {
        try {
          const qs = new URLSearchParams({ size: String(size), d: difficulty });
          if (exclude.length) qs.set('exclude', exclude.join(','));
          if (!viewer) {
            const seen = getSeen().slice(-120);
            if (seen.length) qs.set('seen', seen.join(','));
          }
          const res = await fetch(`/api/solo/level?${qs}`, { cache: 'no-store', credentials: 'same-origin' });
          if (res.ok) level = ((await res.json()) as { level: Level }).level;
          else if (res.status === 404) serverMsg = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? null;
        } catch {
          /* fall back to the pack */
        }
      }
      if (!level) {
        level = await takeFromPack(size, difficulty, exclude);
        from = 'pack';
      }
      if (!level) {
        const offline = !isOnline();
        setState({
          kind: 'empty',
          offline,
          message: offline
            ? "you're offline and there are no saved puzzles of this kind yet. once you're back online we'll tuck a few away for later."
            : (serverMsg ?? "we couldn't find a puzzle right now. try again in a moment?"),
        });
        return;
      }
      recent.current.push(level.id);
      session.set(currentKey(size, difficulty), level);
      setState({ kind: 'ready', level, from });
    },
    [size, difficulty, viewer],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    void load();
  }, [load]);

  const onComplete = (r: SoloResult) => {
    const level = state.kind === 'ready' ? state.level : null;
    if (!level) return;
    session.remove(currentKey(size, difficulty));
    setBestMs(recordLocalBest(size, difficulty, r.timeMs));
    addSeen(level.id);
    void removeFromPack(level.id).then(() => ensurePack());
    if (viewer) {
      void submitRun({ levelId: level.id, timeMs: r.timeMs, backtracks: r.backtracks, hintsUsed: r.hintsUsed, path: r.path, playedAt: Date.now() }).then((res) => {
        if (res === 'queued') toast.show({ id: 'solo-queued', title: 'saved on this device', description: "we'll sync it when you're back online", leading: '☁️' });
      });
    }
  };

  const header = (
    <AppBar
      back="/games/path"
      title={
        <span>
          Zip <span className="text-muted">· {size}×{size} {difficulty}</span>
        </span>
      }
      right={state.kind === 'ready' && state.from === 'pack' ? <span className="pr-3 text-[12px] text-muted">offline</span> : undefined}
    />
  );

  if (state.kind === 'ready') {
    return (
      <div className="flex h-screen-d flex-col overflow-hidden">
        <SoloGame
          level={state.level}
          bestMs={bestMs}
          onComplete={onComplete}
          onNext={() => void load({ fresh: true })}
          header={header}
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen-d flex-col">
      {header}
      {state.kind === 'loading' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6" role="status" aria-label="finding a puzzle">
          <div className="aspect-square w-full max-w-[360px] rounded-[22px] bg-surface-2" />
          <p className="text-[14px] text-muted">finding you a puzzle…</p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
          <span className="text-[40px]" aria-hidden>
            {state.offline ? '🌧️' : '🧵'}
          </span>
          <h1 className="mt-3 font-display font-soft text-[26px] leading-tight text-ink">{state.offline ? 'no signal, no puzzles (yet)' : 'nothing here just now'}</h1>
          <p className="mt-2 max-w-[32ch] text-[15px] text-muted">{state.message}</p>
          <div className="mt-8 flex w-full flex-col gap-3" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
            <Button size="lg" block onClick={() => void load({ fresh: true })}>
              try again
            </Button>
            <ButtonLink href="/games/path" size="lg" block variant="ghost">
              pick another size
            </ButtonLink>
            {!viewer && (
              <Link href="/signup" className="flex h-11 items-center justify-center text-[14px] text-muted tap">
                sign up to race your person
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
