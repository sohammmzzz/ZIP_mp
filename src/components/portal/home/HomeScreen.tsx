'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { ChallengeButton } from '@/components/match/ChallengeButton';
import { LogoMark } from '@/components/brand/Logo';
import { InstallCard } from '@/components/pwa/InstallCard';
import { PageTransition } from '@/components/shell/PageTransition';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { cx } from '@/components/ui/cx';
import { games } from '@/games/registry';
import { InvitePanel } from '../InvitePanel';
import { PartnerCard, type PartnerLite } from '../PartnerCard';
import { StringsConnected } from '../StringsConnected';
import { ZipThumb } from '../ZipThumb';
import { useCalmMotion } from '../MotionPrefs';
import { useNow } from '../useNow';
import { greeting, partsIn } from '../lib/time';
import type { PersonLite } from '../lib/api';
import type { Outcome } from '../lib/stats';

export interface LastRace {
  id: string;
  myScore: number;
  theirScore: number;
  outcome: Outcome;
  label: string;
  theirName: string;
}

export interface HomeScreenProps {
  me: { id: string; displayName: string; emoji: string; timezone: string };
  partner: PartnerLite | null;
  invite: { code: string; expiresAt: string } | null;
  lastRace: LastRace | null;
}

const IDLE_MS = 20_000;

/** Portal home (PLAN §2.4). */
export function HomeScreen({ me, partner, invite, lastRace }: HomeScreenProps) {
  const router = useRouter();
  const now = useNow(60_000);
  const calm = useCalmMotion();
  const [joined, setJoined] = useState<PersonLite | null>(null);
  const [sway, setSway] = useState(0);

  // §3.3 #16: after 20s idle the logo string sways once (never loops)
  useEffect(() => {
    if (calm) return;
    let timer: ReturnType<typeof setTimeout>;
    let swayed = false;
    const arm = () => {
      clearTimeout(timer);
      if (swayed) return;
      timer = setTimeout(() => {
        swayed = true;
        setSway((s) => s + 1);
      }, IDLE_MS);
    };
    arm();
    const evs = ['pointerdown', 'keydown', 'scroll'] as const;
    evs.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    return () => {
      clearTimeout(timer);
      evs.forEach((e) => window.removeEventListener(e, arm));
    };
  }, [calm]);

  const hello = now ? greeting(partsIn(me.timezone || 'UTC', now).hour) : 'hey there';
  const live = games.filter((g) => g.status === 'live');
  const soon = games.filter((g) => g.status === 'soon');

  return (
    <div className="flex min-h-screen-d flex-col pt-safe">
      <PageTransition className="flex flex-1 flex-col px-4">
        {/* header */}
        <header className="flex items-center gap-3 pb-1 pt-4">
          <m.div
            key={sway}
            animate={sway ? { rotate: [0, -4, 3, -1.5, 0] } : undefined}
            transition={{ duration: 1.2, ease: 'easeInOut' }}
            style={{ transformOrigin: '50% 30%' }}
            className="shrink-0"
          >
            <LogoMark width={46} face={false} />
          </m.div>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] text-muted" suppressHydrationWarning>
              {hello},
            </p>
            <h1 className="truncate font-display font-soft text-[26px] leading-tight text-ink">
              {partner ? (
                <>
                  {me.displayName} <span className="text-muted">&</span> {partner.displayName}
                </>
              ) : (
                me.displayName
              )}
            </h1>
          </div>
          <Link href="/settings" aria-label="settings" className="flex size-11 items-center justify-center rounded-full tap">
            <Avatar emoji={me.emoji} name={me.displayName} size="sm" who="you" />
          </Link>
        </header>

        {/* partner / invite */}
        <section className="mt-4" aria-label="your person">
          {partner ? (
            <PartnerCard partner={partner} />
          ) : (
            <Card className="flex flex-col gap-1 border-dashed">
              <p className="text-[13px] uppercase tracking-[0.16em] text-muted">just you, for now</p>
              <h2 className="font-display font-soft text-[24px] leading-tight text-ink">invite your person</h2>
              <p className="text-[15px] text-muted">tincan is for exactly two. send your code, or enter theirs.</p>
              <InvitePanel
                className="mt-4"
                userId={me.id}
                myName={me.displayName}
                initialInvite={invite}
                onPaired={(p) => setJoined(p ?? { id: '', username: '', displayName: 'your person', emoji: '🌷', timezone: 'UTC' })}
              />
            </Card>
          )}
        </section>

        {/* games */}
        <section className="mt-7" aria-labelledby="games-h">
          <h2 id="games-h" className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">
            games
          </h2>
          <div className="mt-2 grid grid-cols-2 gap-3">
            {live.map((g) => (
              <Link key={g.slug} href={g.href} className="group rounded-[var(--radius-card)] focus-visible:outline-2 focus-visible:outline-you">
                <Card interactive className="flex h-full flex-col gap-3 transition-transform active:scale-[0.98]">
                  <ZipThumb width={96} />
                  <div>
                    <p className="flex items-center gap-1 font-display font-soft text-[20px] leading-tight text-ink">
                      {g.displayName}
                      <Icon name="arrow-right" size={16} className="text-muted transition-transform duration-200 group-hover:translate-x-0.5" />
                    </p>
                    <p className="mt-0.5 text-[13px] leading-snug text-muted">{g.tagline}</p>
                  </div>
                </Card>
              </Link>
            ))}
            {(soon.length ? soon : [null]).map((g, i) => (
              <Card key={g?.slug ?? `soon-${i}`} tone="dashed" className="flex h-full flex-col items-center justify-center gap-2 text-center opacity-75" aria-label="more games coming soon">
                <span className="text-[30px] grayscale-[30%]" aria-hidden>
                  {g?.emoji ?? '🎲'}
                </span>
                <p className="font-display font-soft text-[18px] leading-tight text-ink">{g?.displayName ?? 'coming soon'}</p>
                <p className="text-[13px] leading-snug text-muted">more little games are on the way ✨</p>
              </Card>
            ))}
          </div>
        </section>

        {/* last race */}
        {lastRace && (
          <Link
            href={`/history/${lastRace.id}`}
            className="mt-4 flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-[15px] tap transition-colors active:bg-line/60"
          >
            <span className="min-w-0 truncate text-muted">
              last race: <span className="text-you-ink tabular">you {lastRace.myScore}</span>
              <span className="text-faint"> – </span>
              <span className="text-them-ink tabular">
                {lastRace.theirScore} {lastRace.theirName}
              </span>
              <span className="text-faint"> · {lastRace.label}</span>
            </span>
            <Icon name="arrow-right" size={16} className="shrink-0 text-muted" />
          </Link>
        )}

        <InstallCard className="mt-4" />

        {/* thumb zone */}
        <div className="mt-auto flex flex-col gap-2 pt-6" style={{ paddingBottom: 16 }}>
          {partner ? (
            <ChallengeButton partnerName={partner.displayName} />
          ) : (
            <Link href="/games/path" className={cx('flex h-[54px] items-center justify-center rounded-[18px] bg-surface text-[17px] font-medium text-ink shadow-soft tap border border-line transition-transform active:scale-[0.97]')}>
              play a solo puzzle
            </Link>
          )}
        </div>
      </PageTransition>

      <Sheet
        open={!!joined}
        onClose={() => {
          setJoined(null);
          router.refresh();
        }}
      >
        {joined && (
          <div className="flex flex-col gap-6 pb-2 pt-2">
            <StringsConnected myEmoji={me.emoji} theirEmoji={joined.emoji} theirName={joined.displayName} />
            <button
              type="button"
              onClick={() => {
                setJoined(null);
                router.refresh();
              }}
              className="h-[54px] w-full rounded-[18px] bg-ink text-[17px] font-medium text-bg tap transition-transform active:scale-[0.97]"
            >
              yay. take me home
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
