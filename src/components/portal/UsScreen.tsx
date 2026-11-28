'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { cx } from '@/components/ui/cx';
import { InvitePanel } from './InvitePanel';
import { PartnerStatusText, type PartnerLite } from './PartnerCard';
import { StringsConnected } from './StringsConnected';
import { CountUp } from './bits/CountUp';
import { DanglingCan, PresencePair } from './bits/cans';
import { TugString } from './bits/TugString';
import { useNow } from './useNow';
import { formatDay, formatDuration, hourDiff } from './lib/time';
import type { PersonLite } from './lib/api';
import type { Outcome, Streak } from './lib/stats';

export interface UsFun {
  roundsWon: { me: number; them: number };
  myAvgMs: number | null;
  theirAvgMs: number | null;
  fastest: { who: 'me' | 'them'; ms: number } | null;
  streak: Streak;
}

export interface UsPostcard {
  id: string;
  createdAt: string;
  myScore: number;
  theirScore: number;
  outcome: Outcome;
  label: string;
  gridSize: number;
  difficulty: string;
}

export interface UsScreenProps {
  me: { id: string; displayName: string; emoji: string; timezone: string };
  partner: PartnerLite | null;
  pairedAt: string | null;
  invite: { code: string; expiresAt: string } | null;
  record: { me: number; them: number; ties: number; played: number } | null;
  soloSolved: number;
  fun?: UsFun | null;
  recent?: UsPostcard[];
}

const DAY = 86_400_000;
const TILT = [-2, 1.5, -1];

/** The "Us" tab: the relationship scoreboard. */
export function UsScreen({ me, partner, pairedAt, invite, record, soloSolved, fun = null, recent = [] }: UsScreenProps) {
  const router = useRouter();
  const now = useNow(60_000);
  const [joined, setJoined] = useState<PersonLite | null>(null);
  const diff = partner ? hourDiff(me.timezone, partner.timezone) : 0;
  const diffText = !partner || diff === 0 ? 'same time zone. lucky.' : `${partner.displayName} is ${Math.abs(diff)}h ${diff > 0 ? 'ahead of' : 'behind'} you`;
  const days = pairedAt && now ? Math.max(1, Math.floor((now - Date.parse(pairedAt)) / DAY) + 1) : null;

  let i = 0;
  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar large title="us" />
      <PageTransition className="flex flex-1 flex-col gap-4 px-4 pb-6">
        {partner ? (
          <>
            {/* hero: two cans + days connected */}
            <Reveal index={i++} kind="pop">
              <Card className="flex flex-col items-center gap-2 overflow-hidden pt-5 text-center">
                <PresencePair width={256} myEmoji={me.emoji} theirEmoji={partner.emoji} theirName={partner.displayName} />
                <PartnerStatusText fallbackSeen={partner.lastSeenAt} className="text-[13px]" />
                {pairedAt && (
                  <div className="mt-1 flex flex-col items-center">
                    <p className="font-display font-soft text-[44px] leading-none text-ink">
                      {days != null ? <CountUp value={days} duration={1.2} /> : <span className="opacity-0">0</span>}
                    </p>
                    <p className="mt-1 text-[15px] text-muted">{days === 1 ? 'day on one string' : 'days on one string'}</p>
                  </div>
                )}
                <p className="text-[13px] text-muted">
                  {diffText}
                  {pairedAt ? ` · since ${formatDay(pairedAt)}` : ''}
                </p>
              </Card>
            </Reveal>

            {/* tug-of-war record */}
            <Reveal index={i++} kind="unfurl">
              {record && record.played > 0 ? (
                <Card className="flex flex-col gap-2">
                  <h2 className="text-[13px] uppercase tracking-[0.16em] text-muted">the tug of war</h2>
                  <TugString me={record.me} them={record.them} ties={record.ties} myName={me.displayName} theirName={partner.displayName} />
                  <p className="text-center text-[13px] text-muted">
                    {record.played} {record.played === 1 ? 'race' : 'races'} so far ·{' '}
                    {record.me === record.them ? 'perfectly balanced' : record.me > record.them ? 'the knot leans your way' : `the knot leans ${partner.displayName}'s way`}
                  </p>
                </Card>
              ) : (
                <Card tone="quiet" className="text-center text-[15px] text-muted">
                  no races yet. the first one is always the funniest.
                </Card>
              )}
            </Reveal>

            {/* postcards */}
            {recent.length > 0 && (
              <Reveal index={i++} kind="unfurl">
                <section aria-labelledby="post-h">
                  <div className="flex items-baseline justify-between px-1">
                    <h2 id="post-h" className="text-[13px] uppercase tracking-[0.16em] text-muted">
                      postcards
                    </h2>
                    <Link href="/history" className="flex h-11 items-center text-[13px] text-them-ink tap">
                      all races →
                    </Link>
                  </div>
                  <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 pt-2 [scrollbar-width:none]">
                    {recent.map((pc, k) => (
                      <li key={pc.id} className="snap-start">
                        <Postcard pc={pc} theirName={partner.displayName} tilt={TILT[k % TILT.length]} />
                      </li>
                    ))}
                  </ul>
                </section>
              </Reveal>
            )}

            {/* fun stats */}
            {fun && record && record.played > 0 && (
              <Reveal index={i++} kind="unfurl">
                <dl className="grid grid-cols-2 gap-3">
                  <Stat label="rounds won">
                    <span className="text-you-ink">
                      <CountUp value={fun.roundsWon.me} />
                    </span>
                    <span className="text-faint">–</span>
                    <span className="text-them-ink">
                      <CountUp value={fun.roundsWon.them} />
                    </span>
                  </Stat>
                  <Stat label="fastest round ever" tone={fun.fastest?.who === 'me' ? 'you' : fun.fastest ? 'them' : undefined}>
                    {fun.fastest ? (
                      <CountUp value={fun.fastest.ms} format={(n) => formatDuration(n, { tenths: true })} className="font-mono text-[18px]" />
                    ) : (
                      '–'
                    )}
                    <span className="block text-[12px] font-sans text-muted">{fun.fastest ? (fun.fastest.who === 'me' ? 'you, obviously' : partner.displayName) : 'not yet'}</span>
                  </Stat>
                  <Stat label="your avg solve" tone="you">
                    {fun.myAvgMs != null ? <CountUp value={fun.myAvgMs} format={(n) => formatDuration(n)} className="font-mono text-[18px]" /> : '–'}
                  </Stat>
                  <Stat label={`${partner.displayName}'s avg`} tone="them">
                    {fun.theirAvgMs != null ? <CountUp value={fun.theirAvgMs} format={(n) => formatDuration(n)} className="font-mono text-[18px]" /> : '–'}
                  </Stat>
                </dl>
              </Reveal>
            )}
          </>
        ) : (
          <Reveal index={i++} kind="pop">
            <Card className="flex flex-col gap-1">
              <div className="mb-1 flex justify-center">
                <DanglingCan emoji={me.emoji} size={84} />
              </div>
              <h2 className="font-display font-soft text-[24px] text-ink">invite your person</h2>
              <p className="text-[15px] text-muted">once they pick up the other can, this is your little shared corner.</p>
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

        <Reveal index={i++} kind="unfurl">
          <nav aria-label="more" className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-surface shadow-soft">
            <NavRow href="/history" emoji="📜" label="history" hint="every race, round by round" />
            <NavRow href="/settings" emoji="⚙️" label="settings" hint="name, emoji, theme, sounds" />
            <NavRow href="/games/path" emoji="🧵" label="solo puzzles" hint={soloSolved ? `${soloSolved} solved so far` : 'warm up on your own'} last />
          </nav>
        </Reveal>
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
              yay
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

const STAMP: Record<Outcome, { text: string; cls: string }> = {
  win: { text: 'you won', cls: 'bg-you-soft text-you-ink' },
  loss: { text: 'they won', cls: 'bg-them-soft text-them-ink' },
  tie: { text: 'tied', cls: 'bg-butter/60 text-ink' },
  unfinished: { text: 'unsent', cls: 'bg-surface-2 text-muted' },
};

function Postcard({ pc, theirName, tilt }: { pc: UsPostcard; theirName: string; tilt: number }) {
  const stamp = STAMP[pc.outcome];
  return (
    <Link
      href={`/history/${pc.id}`}
      aria-label={`${formatDay(pc.createdAt)}: you ${pc.myScore}, ${theirName} ${pc.theirScore}. ${pc.label}`}
      className="portal-postcard portal-press flex h-[132px] w-[208px] flex-col justify-between p-3 pt-4"
      style={{ rotate: `${tilt}deg` }}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-wide text-muted">{formatDay(pc.createdAt)}</span>
        <span className={cx('portal-stamp px-2 py-1 text-[11px]', stamp.cls)}>{stamp.text}</span>
      </div>
      <p className="font-display font-soft text-[30px] leading-none tabular">
        <span className="text-you-ink">{pc.myScore}</span>
        <span className="px-1 text-faint">–</span>
        <span className="text-them-ink">{pc.theirScore}</span>
      </p>
      <p className="truncate text-[12px] text-muted">
        {pc.label} · {pc.gridSize}×{pc.gridSize} {pc.difficulty}
      </p>
    </Link>
  );
}

function Stat({ label, tone, children }: { label: string; tone?: 'you' | 'them'; children: ReactNode }) {
  return (
    <div className={cx('rounded-2xl px-3 py-3', tone === 'you' ? 'bg-you-soft/60' : tone === 'them' ? 'bg-them-soft/60' : 'bg-surface-2')}>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cx('mt-0.5 font-display font-soft text-[22px] leading-tight text-ink', tone === 'you' && 'text-you-ink', tone === 'them' && 'text-them-ink')}>
        {children}
      </dd>
    </div>
  );
}

function NavRow({ href, emoji, label, hint, last }: { href: string; emoji: ReactNode; label: string; hint: string; last?: boolean }) {
  return (
    <Link href={href} className={cx('flex min-h-[60px] items-center gap-3 px-4 py-3 tap transition-colors active:bg-surface-2', !last && 'border-b border-line/60')}>
      <span className="text-[22px]" aria-hidden>
        {emoji}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] text-ink">{label}</span>
        <span className="block truncate text-[13px] text-muted">{hint}</span>
      </span>
      <Icon name="arrow-right" size={16} className="text-muted" />
    </Link>
  );
}
