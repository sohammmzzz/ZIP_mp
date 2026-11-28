'use client';

import { useCallback, useEffect, useState } from 'react';
import { createRng, generateLevel, type Difficulty, type Level } from '@/games/path/engine';
import { SoloGame, type SoloResult } from '@/games/path/components/SoloGame';
import { Countdown } from '@/games/path/components/Countdown';
import { AppBar } from '@/components/shell/AppBar';
import { Segmented } from '@/components/ui/Segmented';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Stepper } from '@/components/ui/Stepper';
import { Avatar } from '@/components/ui/Avatar';
import { PresenceDot } from '@/components/ui/PresenceDot';
import { useToast } from '@/components/ui/Toast';
import { IosInstallSheet } from '@/components/pwa/IosInstallSheet';
import { KEYS, local } from '@/lib/storage';

type Size = '6' | '7';

function makeLevel(size: number, d: Difficulty, seed: string): Level {
  const g = generateLevel(size, d, createRng(seed));
  return {
    id: `dev-${seed}`,
    code: `${d[0].toUpperCase()}${size}-${seed.slice(-4).toUpperCase()}`,
    size,
    difficulty: g.metrics.band ?? d,
    puzzle: g.puzzle,
    solution: g.solution,
    metrics: g.metrics,
  };
}

export function Playground() {
  const toast = useToast();
  const [size, setSize] = useState<Size>('6');
  const [diff, setDiff] = useState<Difficulty>('easy');
  const [level, setLevel] = useState<Level | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bests, setBests] = useState<Record<string, number>>(() => local.get<Record<string, number>>(KEYS.soloBests, {}));
  const [tools, setTools] = useState(false);
  const [ios, setIos] = useState(false);
  const [rounds, setRounds] = useState(5);
  const [countdownAt, setCountdownAt] = useState<number | null>(null);

  const next = useCallback(() => {
    // Generate after paint so the UI stays responsive.
    setTimeout(() => {
      setError(null);
      try {
        const seed = Math.random().toString(36).slice(2, 10);
        const t0 = performance.now();
        const lv = makeLevel(Number(size), diff, seed);
        console.info(`[dev/board] generated ${lv.code} in ${Math.round(performance.now() - t0)}ms`, lv.metrics);
        setLevel(lv);
      } catch (e) {
        setError((e as Error).message);
      }
    }, 0);
  }, [size, diff]);

  useEffect(() => {
    next();
  }, [next]);

  const bestKey = `${size}-${diff}`;
  const onComplete = (r: SoloResult) => {
    const prev = bests[bestKey];
    if (prev == null || r.timeMs < prev) {
      const nb = { ...bests, [bestKey]: r.timeMs };
      setBests(nb);
      local.set(KEYS.soloBests, nb);
    }
  };

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar
        title="board playground"
        back="/"
        right={
          <Button size="sm" variant="ghost" onClick={() => setTools(true)}>
            ui kit
          </Button>
        }
      />
      <div className="flex flex-col gap-2 px-4 pb-2">
        <Segmented<Size>
          label="grid size"
          value={size}
          onChange={setSize}
          options={[
            { value: '6', label: '6×6' },
            { value: '7', label: '7×7' },
          ]}
        />
        <Segmented<Difficulty>
          label="difficulty"
          value={diff}
          onChange={setDiff}
          options={[
            { value: 'easy', label: 'easy' },
            { value: 'medium', label: 'medium' },
            { value: 'hard', label: 'hard' },
          ]}
        />
      </div>
      {error && <p className="px-4 text-[14px] text-you-ink">generator error: {error}</p>}
      {level ? (
        <div className="relative flex flex-1 flex-col">
          <SoloGame key={level.id} level={level} onNext={next} onComplete={onComplete} bestMs={bests[bestKey] ?? null} persist={false} />
          {countdownAt && (
            <div className="pointer-events-none absolute inset-x-2 top-14 aspect-square">
              <Countdown goAt={countdownAt} onDone={() => setCountdownAt(null)} />
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-muted">threading a puzzle…</div>
      )}

      <Sheet open={tools} onClose={() => setTools(false)} title="ui kit" description="quick checks for primitives.">
        <div className="flex flex-col gap-4 pb-2">
          <div className="flex items-center gap-4">
            <Avatar emoji="🍓" name="Arya" who="them" status="online" />
            <Avatar emoji="🦦" name="you" who="you" status="playing" size="lg" />
            <Avatar name="sam" status="offline" />
            <PresenceDot status="online" />
          </div>
          <Stepper label="rounds" value={rounds} onChange={setRounds} min={3} max={99} unit={(n) => (n === 1 ? 'round' : 'rounds')} />
          <Button
            block
            variant="secondary"
            onClick={() =>
              toast.show({ title: 'Arya wants a race', description: '7×7 · best of 5', leading: '💌', action: { label: 'join', onClick: () => {} } })
            }
          >
            race invite toast
          </Button>
          <Button block variant="secondary" onClick={() => toast.show({ title: 'a new version of tincan is ready', action: { label: 'refresh', onClick: () => {} } })}>
            update toast
          </Button>
          <Button
            block
            variant="secondary"
            onClick={() => {
              setTools(false);
              setCountdownAt(Date.now() + 3000);
            }}
          >
            countdown 3·2·1
          </Button>
          <Button
            block
            variant="soft"
            onClick={() => {
              setTools(false);
              setIos(true);
            }}
          >
            iOS install guide
          </Button>
          <Button
            block
            variant="quiet"
            onClick={() => {
              local.remove(KEYS.launchLast);
              local.remove(KEYS.launchSeen);
              toast.show({ title: 'launch flags cleared. open / to see the full animation.' });
            }}
          >
            reset launch animation flags
          </Button>
        </div>
      </Sheet>
      <IosInstallSheet open={ios} onClose={() => setIos(false)} />
    </div>
  );
}
