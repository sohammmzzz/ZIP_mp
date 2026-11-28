'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';
import { CanBuddy, type CanMood } from '@/components/brand/CanBuddy';
import { ChallengeButton } from '@/components/match/ChallengeButton';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cx } from '@/components/ui/cx';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { Trophy } from '@/games/path/components/Trophy';
import { getGame } from '@/games/registry';
import { getLocalBests, packCounts, startOfflineSync, bucketKey } from '@/lib/offline-pack';
import { t } from '@/styles/motion';
import { dotStatus, PartnerStatusText, type PartnerLite } from '../PartnerCard';
import { formatDuration } from '../lib/time';
import { usePartnerPresence } from '@/lib/presence';
import { getSoloChoice, setSoloChoice, soloHref, type DiffOpt, type SizeOpt } from './soloPrefs';
import { LivingBoard } from './LivingBoard';

export interface ZipHomeProps {
  viewer: { id: string; displayName: string } | null;
  partner: PartnerLite | null;
  /** server-side personal bests ("6-easy" → ms) */
  bests: Record<string, number>;
  quick?: boolean;
  /** true while the session is still streaming in */
  pending?: boolean;
}

const DIFFS: DiffOpt[] = ['easy', 'medium', 'hard'];

const DIFF_LINE: Record<DiffOpt, string> = {
  easy: 'a gentle warm-up, lots of numbers to lean on.',
  medium: 'fewer numbers, a wall or two. think a step ahead.',
  hard: 'sparse numbers, sneaky walls. take your time.',
};

/** Zip home (PLAN §2.5): race your person + solo setup. Works logged out (solo only). */
export function ZipHome({ viewer, partner, bests: serverBests, quick, pending }: ZipHomeProps) {
  const router = useRouter();
  const game = getGame('path');
  const [size, setSize] = useState<SizeOpt>('6');
  const [d, setD] = useState<DiffOpt>('easy');
  const [bests, setBests] = useState<Record<string, number>>(serverBests);
  const [offline, setOffline] = useState<number | null>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const c = getSoloChoice();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore last choice from localStorage
    setSize(c.size);
    setD(c.d);
    if (quick) router.replace(soloHref(c.size, c.d));
  }, [quick, router]);

  useEffect(() => {
    const local = getLocalBests();
    const merged = { ...serverBests };
    for (const [k, v] of Object.entries(local)) if (merged[k] == null || v < merged[k]) merged[k] = v;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- merge with localStorage bests
    setBests(merged);
  }, [serverBests]);

  useEffect(() => {
    if (pending) return;
    const stop = startOfflineSync({ loggedIn: !!viewer });
    let alive = true;
    const refresh = () =>
      void packCounts().then((c) => {
        if (alive) setOffline(Object.values(c).reduce((a, b) => a + b, 0));
      });
    refresh();
    const id = setInterval(refresh, 4000);
    return () => {
      alive = false;
      stop();
      clearInterval(id);
    };
  }, [viewer, pending]);

  const choose = (s: SizeOpt, dd: DiffOpt) => {
    setSize(s);
    setD(dd);
    setSoloChoice({ size: s, d: dd });
  };

  const best = bests[bucketKey(Number(size), d)];

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar
        back={viewer ? '/home' : '/'}
        title={game?.displayName ?? 'Zip'}
        right={
          <button type="button" onClick={() => setHelp(true)} aria-label="how to play" className="flex size-11 items-center justify-center rounded-full font-display text-[19px] text-muted tap">
            ?
          </button>
        }
      />
      <PageTransition className="flex flex-1 flex-col px-4">
        {/* hero: a living board that draws itself, slowly, on a loop */}
        <Reveal index={0} kind="pop">
          <section className="flex items-center gap-4 pt-2">
            <button type="button" onClick={() => setHelp(true)} aria-label="how to play" className="shrink-0 -rotate-2 rounded-[14px] tap">
              <LivingBoard width={112} />
            </button>
            <div className="min-w-0">
              <h1 className="font-display font-soft text-[32px] leading-tight text-ink">{game?.displayName ?? 'Zip'}</h1>
              <p className="text-[15px] leading-snug text-muted">{game?.tagline}</p>
              <p className="mt-1 text-[13px] leading-snug text-faint">one string, every square, in order.</p>
            </div>
          </section>
        </Reveal>

        {/* race */}
        <Reveal index={1}>
          <section className="mt-6" aria-labelledby="race-h">
            <h2 id="race-h" className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">
              race your person
            </h2>
            <div className="mt-2">
              {pending ? (
                <div className="h-[148px] rounded-[var(--radius-card)] bg-surface-2" aria-hidden />
              ) : partner ? (
                <RaceCard partner={partner} />
              ) : viewer ? (
                <Card className="flex items-center justify-between gap-3">
                  <CanBuddy who="them" size={44} mood="sleepy" interactive={false} />
                  <p className="flex-1 text-[15px] text-muted">races are for two, and the other can is still empty.</p>
                  <Link href="/home" className="zip-key shrink-0 rounded-full bg-surface px-4 py-2.5 text-[15px] font-medium text-ink tap">
                    invite
                  </Link>
                </Card>
              ) : (
                <Card className="flex items-center justify-between gap-3">
                  <CanBuddy who="them" size={44} mood="thinking" interactive={false} />
                  <p className="flex-1 text-[15px] text-muted">make an account to race someone far away.</p>
                  <Link href="/signup?next=%2Fgames%2Fpath" className="zip-key shrink-0 rounded-full bg-surface px-4 py-2.5 text-[15px] font-medium text-ink tap">
                    sign up
                  </Link>
                </Card>
              )}
            </div>
          </section>
        </Reveal>

        {/* solo */}
        <Reveal index={2}>
          <section className="mt-7 flex flex-col gap-3" aria-labelledby="solo-h">
            <h2 id="solo-h" className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">
              play solo
            </h2>
            <div className="flex items-center gap-3">
              <span className="w-12 shrink-0 px-1 text-[14px] text-muted">grid</span>
              <Segmented
                className="zip-seg flex-1"
                size="lg"
                label="grid size"
                value={size}
                onChange={(v) => choose(v, d)}
                options={[
                  { value: '6', label: '6×6' },
                  { value: '7', label: '7×7' },
                ]}
              />
            </div>
            <div className="flex items-center gap-3">
              <span className="w-12 shrink-0 px-1 text-[14px] text-muted">level</span>
              <Segmented className="zip-seg flex-1" size="lg" label="difficulty" value={d} onChange={(v) => choose(size, v)} options={DIFFS.map((x) => ({ value: x, label: x }))} />
            </div>
            <div className="flex min-h-[44px] flex-col justify-center gap-0.5 px-1 text-[14px]">
              <AnimatePresence mode="wait" initial={false}>
                <m.p key={`${size}-${d}-${best ?? 'none'}`} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={t.quick} className="text-ink">
                  <span className="text-muted">{DIFF_LINE[d]}</span>{' '}
                  {best != null ? (
                    <>
                      your best · <span className="font-mono tabular">{formatDuration(best)}</span>
                    </>
                  ) : (
                    <span className="text-faint">no best yet. first one sets it.</span>
                  )}
                </m.p>
              </AnimatePresence>
              {offline != null && offline > 0 && (
                <p className="flex items-center gap-1.5 text-[13px] text-muted">
                  <span className="inline-block size-2.5 rounded-full border-[1.5px] border-faint" aria-hidden /> {offline} levels saved offline
                </p>
              )}
            </div>
            <PersonalBests bests={bests} active={bucketKey(Number(size), d)} />
          </section>
        </Reveal>

        <div className="mt-auto flex flex-col gap-2 pt-6" style={{ paddingBottom: viewer ? 16 : 'max(16px, env(safe-area-inset-bottom))' }}>
          <Button size="lg" block className="zip-key" iconRight="arrow-right" onClick={() => router.push(soloHref(size, d))}>
            start solo · {size}×{size} {d}
          </Button>
          {!viewer && !pending && (
            <Link href="/login?next=%2Fgames%2Fpath" className="flex h-11 items-center justify-center text-[14px] text-muted tap">
              have an account? log in to keep your bests
            </Link>
          )}
        </div>
      </PageTransition>

      <Sheet open={help} onClose={() => setHelp(false)} title="how to play" description="one line, every square.">
        {/* animated demo: the same living board, bigger */}
        <div className="flex justify-center pb-4 pt-1">{help && <LivingBoard width={168} />}</div>
        <ol className="flex flex-col gap-3 pb-2 text-[16px] text-ink">
          <li className="flex gap-3">
            <span className="font-display text-them-ink">1</span> start on <b>1</b> and drag through the numbers in order.
          </li>
          <li className="flex gap-3">
            <span className="font-display text-them-ink">2</span> fill <b>every</b> square exactly once. walls can&apos;t be crossed.
          </li>
          <li className="flex gap-3">
            <span className="font-display text-them-ink">3</span> drag back over your line to undo. stuck? a hint shows the next step.
          </li>
          <li className="flex gap-3">
            <span className="font-display text-them-ink">4</span> in a race you both get the same puzzle. fastest wins the round.
          </li>
        </ol>
        <Button size="lg" block className="mt-4" onClick={() => setHelp(false)}>
          got it
        </Button>
      </Sheet>
    </div>
  );
}

const PRESENCE_MOOD: Record<'online' | 'playing' | 'offline', CanMood> = {
  online: 'happy',
  playing: 'thinking',
  offline: 'sleepy',
};

function RaceCard({ partner }: { partner: PartnerLite }) {
  const p = usePartnerPresence();
  const status = dotStatus(p.status);
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <CanBuddy who="them" size={56} mood={PRESENCE_MOOD[status]} facing="left" label={`${partner.displayName}'s can`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-medium text-ink">
            {partner.displayName} <span aria-hidden>{partner.emoji}</span>
          </p>
          <PartnerStatusText fallbackSeen={partner.lastSeenAt} className="text-[14px]" />
          <p className="mt-0.5 text-[13px] leading-snug text-faint">
            {status === 'offline' ? 'their can is quiet. send one anyway, it rings when they’re back.' : 'same puzzle, same moment. fastest string wins.'}
          </p>
        </div>
      </div>
      <ChallengeButton partnerName={partner.displayName} label={`race ${partner.displayName} 💌`} className="zip-key" />
    </Card>
  );
}

/** Personal bests as a little shelf of butter trophies (faint cups where there's no best yet). */
function PersonalBests({ bests, active }: { bests: Record<string, number>; active: string }) {
  const rows = [6, 7].flatMap((s) => DIFFS.map((dd) => ({ k: bucketKey(s, dd), s, dd, ms: bests[bucketKey(s, dd)] })));
  const any = rows.some((r) => r.ms != null);
  return (
    <div className="rounded-2xl bg-surface-2 px-3 pb-3 pt-2.5">
      <p className="px-1 pb-2 text-[13px] text-muted">{any ? 'your trophy shelf' : 'your trophy shelf is empty. for now.'}</p>
      <div className="grid grid-cols-3 gap-1.5">
        {rows.map((r) => (
          <div
            key={r.k}
            className={cx('flex items-center gap-1.5 rounded-xl px-1.5 py-2 transition-colors duration-300', r.k === active ? 'bg-surface shadow-soft' : 'bg-transparent')}
          >
            <Trophy size={24} empty={r.ms == null} />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[11px] text-muted">
                {r.s}×{r.s} {r.dd === 'medium' ? 'med' : r.dd}
              </span>
              <span className={cx('font-mono text-[13px] tabular', r.ms != null ? 'text-ink' : 'text-faint')}>{r.ms != null ? formatDuration(r.ms) : '–'}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
