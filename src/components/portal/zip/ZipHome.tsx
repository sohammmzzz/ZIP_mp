'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState } from 'react';
import { ChallengeButton } from '@/components/match/ChallengeButton';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { getGame } from '@/games/registry';
import { getLocalBests, packCounts, startOfflineSync, bucketKey } from '@/lib/offline-pack';
import { t } from '@/styles/motion';
import { dotStatus, PartnerStatusText, type PartnerLite } from '../PartnerCard';
import { ZipThumb } from '../ZipThumb';
import { formatDuration } from '../lib/time';
import { usePartnerPresence } from '@/lib/presence';
import { getSoloChoice, setSoloChoice, soloHref, type DiffOpt, type SizeOpt } from './soloPrefs';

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
        {/* hero */}
        <section className="flex items-center gap-4 pt-2">
          <ZipThumb width={88} className="shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display font-soft text-[30px] leading-tight text-ink">{game?.displayName ?? 'Zip'}</h1>
            <p className="text-[15px] leading-snug text-muted">{game?.tagline}</p>
          </div>
        </section>

        {/* race */}
        <section className="mt-6" aria-labelledby="race-h">
          <h2 id="race-h" className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">
            race your person
          </h2>
          <div className="mt-2">
            {pending ? (
              <div className="h-[132px] rounded-[var(--radius-card)] bg-surface-2" aria-hidden />
            ) : partner ? (
              <RaceCard partner={partner} />
            ) : viewer ? (
              <Card className="flex items-center justify-between gap-3">
                <p className="text-[15px] text-muted">races are for two. invite your person first.</p>
                <Link href="/home" className="shrink-0 rounded-full bg-surface-2 px-4 py-2.5 text-[15px] font-medium text-ink tap">
                  invite
                </Link>
              </Card>
            ) : (
              <Card className="flex items-center justify-between gap-3">
                <p className="text-[15px] text-muted">make an account to race someone far away.</p>
                <Link href="/signup?next=%2Fgames%2Fpath" className="shrink-0 rounded-full bg-surface-2 px-4 py-2.5 text-[15px] font-medium text-ink tap">
                  sign up
                </Link>
              </Card>
            )}
          </div>
        </section>

        {/* solo */}
        <section className="mt-7 flex flex-col gap-3" aria-labelledby="solo-h">
          <h2 id="solo-h" className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">
            play solo
          </h2>
          <div className="flex items-center gap-3">
            <span className="w-12 shrink-0 px-1 text-[14px] text-muted">grid</span>
            <Segmented
              className="flex-1"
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
            <Segmented className="flex-1" label="difficulty" value={d} onChange={(v) => choose(size, v)} options={DIFFS.map((x) => ({ value: x, label: x }))} />
          </div>
          <div className="flex min-h-[44px] flex-col justify-center gap-0.5 px-1 text-[14px]">
            <AnimatePresence mode="wait" initial={false}>
              <m.p key={`${size}-${d}-${best ?? 'none'}`} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={t.quick} className="text-ink">
                {best != null ? (
                  <>
                    best · {size}×{size} {d} · <span className="font-mono tabular">{formatDuration(best)}</span>
                  </>
                ) : (
                  <span className="text-muted">no best yet for {size}×{size} {d}. first one sets it.</span>
                )}
              </m.p>
            </AnimatePresence>
            {offline != null && offline > 0 && (
              <p className="flex items-center gap-1.5 text-[13px] text-muted">
                <span className="inline-block size-2.5 rounded-full border-[1.5px] border-faint" aria-hidden /> {offline} levels saved offline
              </p>
            )}
          </div>
          <PersonalBests bests={bests} />
        </section>

        <div className="mt-auto flex flex-col gap-2 pt-6" style={{ paddingBottom: viewer ? 16 : 'max(16px, env(safe-area-inset-bottom))' }}>
          <Button size="lg" block onClick={() => router.push(soloHref(size, d))}>
            start solo
          </Button>
          {!viewer && !pending && (
            <Link href="/login?next=%2Fgames%2Fpath" className="flex h-11 items-center justify-center text-[14px] text-muted tap">
              have an account? log in to keep your bests
            </Link>
          )}
        </div>
      </PageTransition>

      <Sheet open={help} onClose={() => setHelp(false)} title="how to play" description="one line, every square.">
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

function RaceCard({ partner }: { partner: PartnerLite }) {
  const p = usePartnerPresence();
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar emoji={partner.emoji} name={partner.displayName} who="them" status={dotStatus(p.status)} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-medium text-ink">{partner.displayName}</p>
          <PartnerStatusText fallbackSeen={partner.lastSeenAt} className="text-[14px]" />
        </div>
      </div>
      <ChallengeButton partnerName={partner.displayName} label={`challenge ${partner.displayName}`} />
    </Card>
  );
}

function PersonalBests({ bests }: { bests: Record<string, number> }) {
  const rows = [6, 7].flatMap((s) => DIFFS.map((dd) => ({ k: bucketKey(s, dd), s, dd, ms: bests[bucketKey(s, dd)] })));
  if (!rows.some((r) => r.ms != null)) return null;
  return (
    <details className="group rounded-2xl bg-surface-2 px-4 py-1 text-[14px]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-muted">
        personal bests <span className="transition-transform duration-200 group-open:rotate-180" aria-hidden>▾</span>
      </summary>
      <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 pb-3">
        {rows.map((r) => (
          <div key={r.k} className="flex flex-col">
            <span className="text-[12px] text-muted">
              {r.s}×{r.s} {r.dd}
            </span>
            <span className="font-mono tabular text-ink">{r.ms != null ? formatDuration(r.ms) : '–'}</span>
          </div>
        ))}
      </div>
    </details>
  );
}
