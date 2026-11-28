'use client';

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { matchApi } from '@/games/path/match/api';
import { clearMatchStorage } from '@/games/path/match/matchStore';
import type { MatchSnapshot } from '@/games/path/match/types';
import { CountUp } from './bits';

/** ✕ (leave, with a confirm sheet) · "round 2/5 · 7×7 · med" · scores row. */
export function MatchHeader({ snap, title, scores = true, right }: { snap: MatchSnapshot; title?: ReactNode; scores?: boolean; right?: ReactNode }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const m = snap.match;
  const live = m.status === 'invited' || m.status === 'lobby' || m.status === 'active';

  const leave = async () => {
    setBusy(true);
    await matchApi.cancel(m.id);
    clearMatchStorage(m.id);
    setBusy(false);
    setConfirm(false);
    router.push('/games/path');
  };

  return (
    <header className="pt-safe">
      <div className="flex min-h-14 items-center gap-1 px-2">
        <div className="flex w-12 justify-start">
          <button
            type="button"
            aria-label={live ? 'leave the race' : 'close'}
            onClick={() => (live ? setConfirm(true) : router.push('/games/path'))}
            className="flex size-11 items-center justify-center rounded-full text-ink tap transition-colors active:bg-surface-2"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="min-w-0 flex-1 truncate text-center text-[15px] text-muted">{title}</div>
        <div className="flex min-w-12 justify-end">{right}</div>
      </div>
      {scores && (
        <div className="flex items-center justify-between px-5 pb-1 text-[15px]">
          <span className="text-you-ink">
            you <CountUp value={m.score.me} from={m.score.me} className="font-medium" />
          </span>
          <span className="text-them-ink">
            {snap.partner.displayName} <CountUp value={m.score.partner} from={m.score.partner} className="font-medium" />
          </span>
        </div>
      )}
      <Sheet
        open={confirm}
        onClose={() => setConfirm(false)}
        dismissible={!busy}
        title="leave the race?"
        description={
          m.status === 'active'
            ? `the race ends here for both of you. ${snap.partner.displayName} will see you left.`
            : 'the invite is called off.'
        }
      >
        <div className="mt-4 flex flex-col gap-2">
          <Button size="lg" block onClick={leave} loading={busy}>
            leave
          </Button>
          <Button size="lg" block variant="ghost" onClick={() => setConfirm(false)} disabled={busy}>
            stay
          </Button>
        </div>
      </Sheet>
    </header>
  );
}

export function roundTitle(snap: MatchSnapshot, n: number, difficulty?: string): string {
  const m = snap.match;
  const d = difficulty ?? (m.difficulty === 'mix' ? 'mix' : m.difficulty);
  const short = d === 'medium' ? 'med' : d;
  return `round ${n}/${m.totalRounds} · ${m.gridSize}×${m.gridSize} · ${short}`;
}
