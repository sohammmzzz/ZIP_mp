'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';
import { ChallengeButton } from '@/components/match/ChallengeButton';
import { InstallCard } from '@/components/pwa/InstallCard';
import { AmbientBackground } from '@/components/shell/AmbientBackground';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { cx } from '@/components/ui/cx';
import { haptic } from '@/lib/haptics';
import { usePartnerPresence } from '@/lib/presence';
import { games } from '@/games/registry';
import { t } from '@/styles/motion';
import { InvitePanel } from '../InvitePanel';
import { PartnerStatusText, type PartnerLite } from '../PartnerCard';
import { StringsConnected } from '../StringsConnected';
import { ZipThumb } from '../ZipThumb';
import { DanglingCan, PresencePair } from '../bits/cans';
import { ClockChip, partnerLine } from '../bits/sky';
import { TugString } from '../bits/TugString';
import { useNow } from '../useNow';
import { greeting, partsIn } from '../lib/time';
import type { PersonLite } from '../lib/api';
import type { Outcome, Streak } from '../lib/stats';

export interface LastRace {
  id: string;
  myScore: number;
  theirScore: number;
  outcome: Outcome;
  label: string;
  theirName: string;
}

/** Your record with your current person (completed matches only). */
export interface HomeRecord {
  me: number;
  them: number;
  ties: number;
  played: number;
  streak: Streak;
}

export interface HomeScreenProps {
  me: { id: string; displayName: string; emoji: string; timezone: string };
  partner: PartnerLite | null;
  invite: { code: string; expiresAt: string } | null;
  lastRace: LastRace | null;
  record?: HomeRecord | null;
}

/** Portal home (PLAN §2.4): two cans on one string, two clocks, the games, and the score. */
export function HomeScreen({ me, partner, invite, lastRace, record = null }: HomeScreenProps) {
  const router = useRouter();
  const now = useNow(60_000);
  const [joined, setJoined] = useState<PersonLite | null>(null);
  const [replay, setReplay] = useState(0);

  const hello = now ? greeting(partsIn(me.timezone || 'UTC', now).hour) : 'hey there';
  const live = games.filter((g) => g.status === 'live');
  const soon = games.filter((g) => g.status === 'soon');

  return (
    <div className="relative isolate flex min-h-screen-d flex-col pt-safe">
      <AmbientBackground variant="paper" intensity={0.8} />
      <PageTransition className="relative flex flex-1 flex-col px-4">
        {/* header */}
        <Reveal index={0}>
          <header className="flex items-center gap-3 pb-1 pt-4">
            <div className="min-w-0 flex-1">
              <p className="text-[14px] text-muted" suppressHydrationWarning>
                {hello},
              </p>
              <h1 className="truncate font-display font-soft text-[27px] leading-tight text-ink">
                {partner ? (
                  <>
                    {me.displayName} <span className="text-latte">&</span> {partner.displayName}
                  </>
                ) : (
                  me.displayName
                )}
              </h1>
            </div>
            <Link href="/settings" aria-label="settings" className="flex size-11 items-center justify-center rounded-full portal-press">
              <Avatar emoji={me.emoji} name={me.displayName} size="sm" who="you" />
            </Link>
          </header>
        </Reveal>

        {/* hero: the two cans */}
        <section className="mt-3" aria-label="your person">
          {partner ? (
            <Reveal index={1} kind="pop">
              <Card className="flex flex-col items-center gap-3 overflow-hidden pt-5">
                <PresencePair width={276} myEmoji={me.emoji} theirEmoji={partner.emoji} theirName={partner.displayName} />
                <HeroVoice partner={partner} now={now} />
                <div className="flex w-full items-center gap-2" aria-label="your two clocks">
                  <ClockChip who="you" name="you" tz={me.timezone || 'UTC'} now={now} />
                  <svg width={22} height={10} viewBox="0 0 22 10" aria-hidden className="shrink-0">
                    <path d="M1 3 Q11 9 21 3" fill="none" stroke="var(--latte)" strokeWidth={1.6} strokeLinecap="round" strokeDasharray="2 2.5" />
                  </svg>
                  <ClockChip who="them" name={partner.displayName} tz={partner.timezone || 'UTC'} now={now} />
                </div>
              </Card>
            </Reveal>
          ) : (
            <Reveal index={1} kind="pop">
              <Card className="flex flex-col gap-1 border-dashed">
                <div className="-mt-1 mb-1 flex justify-center">
                  <DanglingCan emoji={me.emoji} size={84} />
                </div>
                <p className="text-[13px] uppercase tracking-[0.16em] text-muted">just you, for now</p>
                <h2 className="font-display font-soft text-[24px] leading-tight text-ink">invite your person</h2>
                <p className="text-[15px] text-muted">your can&apos;s holding out a string. tincan is for exactly two: send your code, or enter theirs.</p>
                <InvitePanel
                  className="mt-4"
                  userId={me.id}
                  myName={me.displayName}
                  initialInvite={invite}
                  onPaired={(p) => setJoined(p ?? { id: '', username: '', displayName: 'your person', emoji: '🌷', timezone: 'UTC' })}
                />
              </Card>
            </Reveal>
          )}
        </section>

        {/* the scoreboard strip */}
        {partner && (
          <Reveal index={2} kind="unfurl" className="mt-3">
            <ScoreStrip record={record} lastRace={lastRace} theirName={partner.displayName} />
          </Reveal>
        )}

        {/* games */}
        <Reveal index={3} className="mt-6">
          <section aria-labelledby="games-h">
            <h2 id="games-h" className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">
              games
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {live.map((g) => (
                <Link
                  key={g.slug}
                  href={g.href}
                  onPointerDown={() => {
                    haptic('press');
                    setReplay((r) => r + 1);
                  }}
                  className="group rounded-[var(--radius-card)] portal-press focus-visible:outline-2 focus-visible:outline-you"
                >
                  <Card interactive className="flex h-full flex-col gap-3">
                    <ZipThumb width={96} replay={replay} />
                    <div>
                      <p className="flex items-center gap-1 font-display font-soft text-[20px] leading-tight text-ink">
                        {g.displayName}
                        <Icon name="arrow-right" size={16} className="text-muted transition-transform duration-200 group-active:translate-x-0.5" />
                      </p>
                      <p className="mt-0.5 text-[13px] leading-snug text-muted">{g.tagline}</p>
                    </div>
                  </Card>
                </Link>
              ))}
              {(soon.length ? soon : [null]).map((g, i) => (
                <Card
                  key={g?.slug ?? `soon-${i}`}
                  tone="dashed"
                  className="portal-shimmer flex h-full flex-col items-center justify-center gap-2 text-center"
                  aria-label="more games coming soon"
                >
                  <span className="text-[30px] opacity-80 grayscale-[30%]" aria-hidden>
                    {g?.emoji ?? '🎲'}
                  </span>
                  <p className="font-display font-soft text-[18px] leading-tight text-ink">{g?.displayName ?? 'coming soon'}</p>
                  <p className="text-[13px] leading-snug text-muted">more little games are being strung together</p>
                </Card>
              ))}
            </div>
          </section>
        </Reveal>

        {/* last race (unpaired: maybe with an old partner) */}
        {!partner && lastRace && (
          <Reveal index={4} className="mt-4">
            <LastRaceRow race={lastRace} />
          </Reveal>
        )}

        <Reveal index={5}>
          <InstallCard className="mt-4" />
        </Reveal>

        {/* thumb zone */}
        <div className="mt-auto flex flex-col gap-2 pt-6" style={{ paddingBottom: 16 }}>
          {partner ? (
            <ChallengeButton partnerName={partner.displayName} />
          ) : (
            <Link
              href="/games/path"
              className={cx(
                'flex h-[54px] items-center justify-center rounded-[18px] border border-line bg-surface text-[17px] font-medium text-ink shadow-soft portal-press',
              )}
            >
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
              className="h-[54px] w-full rounded-[18px] bg-ink text-[17px] font-medium text-bg portal-press"
            >
              yay. take me home
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** Presence status + one line in the brand voice, crossfading when it changes. */
function HeroVoice({ partner, now }: { partner: PartnerLite; now: number }) {
  const p = usePartnerPresence();
  const line = now ? partnerLine(partner.displayName, p.status, partner.timezone || 'UTC', now) : ' ';
  return (
    <div className="flex min-h-[3.2em] flex-col items-center px-2 text-center">
      <PartnerStatusText fallbackSeen={partner.lastSeenAt} className="text-[13px]" />
      <span className="relative mt-0.5 block w-full" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          <m.span
            key={line}
            initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -6 }}
            transition={t.enter}
            className="block font-display font-soft text-[17px] leading-snug text-ink"
            suppressHydrationWarning
          >
            {line}
          </m.span>
        </AnimatePresence>
      </span>
    </div>
  );
}

function streakText(s: Streak, theirName: string): string {
  if (s.count >= 2) return s.who === 'me' ? `${s.count} in a row · you` : `${s.count} in a row · ${theirName}`;
  if (s.count === 1) return s.who === 'me' ? 'you took the last one' : `${theirName} took the last one`;
  return 'all square. for now.';
}

/** Streak · tug-of-war · last race. */
function ScoreStrip({ record, lastRace, theirName }: { record: HomeRecord | null; lastRace: LastRace | null; theirName: string }) {
  if (!record || record.played === 0) {
    return (
      <Card tone="quiet" className="flex items-center gap-3 text-[15px] text-muted">
        <span className="font-display text-[22px] text-latte" aria-hidden>
          ∿
        </span>
        <span>no races yet. the first one is always the funniest.</span>
      </Card>
    );
  }
  return (
    <Card className="flex flex-col gap-3">
      <TugString me={record.me} them={record.them} ties={record.ties} theirName={theirName} compact />
      <div className="flex flex-wrap gap-2">
        <span
          className={cx(
            'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px]',
            record.streak.count >= 2 ? 'bg-butter/70 text-ink' : 'bg-surface-2 text-muted',
          )}
        >
          <svg width={12} height={12} viewBox="0 0 12 12" aria-hidden>
            <circle cx={6} cy={6} r={4} fill="var(--butter)" stroke="var(--latte)" strokeWidth={1.4} />
          </svg>
          {streakText(record.streak, theirName)}
        </span>
        <span className="inline-flex min-h-9 items-center rounded-full bg-surface-2 px-3 text-[13px] text-muted">
          {record.played} {record.played === 1 ? 'race' : 'races'} on this string
        </span>
      </div>
      {lastRace && <LastRaceRow race={lastRace} />}
    </Card>
  );
}

function LastRaceRow({ race }: { race: LastRace }) {
  return (
    <Link
      href={`/history/${race.id}`}
      className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-3 text-[15px] portal-press active:bg-line/60"
    >
      <span className="min-w-0 truncate text-muted">
        last race: <span className="tabular text-you-ink">you {race.myScore}</span>
        <span className="text-faint"> – </span>
        <span className="tabular text-them-ink">
          {race.theirScore} {race.theirName}
        </span>
        <span className="text-faint"> · {race.label}</span>
      </span>
      <Icon name="arrow-right" size={16} className="shrink-0 text-muted" />
    </Link>
  );
}
