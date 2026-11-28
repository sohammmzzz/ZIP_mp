'use client';

import Link from 'next/link';
import { ChallengeButton } from '@/components/match/ChallengeButton';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import { CanBuddy } from '@/components/brand/CanBuddy';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/cx';
import type { ReactNode } from 'react';
import { CountUp } from '../bits/CountUp';
import { formatDay, formatDuration } from '../lib/time';
import { viewMatch, type HistoryStats, type MatchLite, type Outcome } from '../lib/stats';
import { BucketBars, HeadToHeadBar, WeeklyChart } from './Charts';

export interface HistoryScreenProps {
  meId: string;
  myName: string;
  partner: { id: string; displayName: string; emoji: string } | null;
  people: Record<string, { displayName: string; emoji: string }>;
  matches: MatchLite[];
  stats: HistoryStats;
}

export const OUTCOME_CHIP: Record<Outcome, { text: string; cls: string }> = {
  win: { text: 'you won', cls: 'bg-you-soft text-you-ink' },
  loss: { text: 'they won', cls: 'bg-them-soft text-them-ink' },
  tie: { text: 'tie', cls: 'bg-butter/60 text-ink' },
  unfinished: { text: 'unfinished', cls: 'bg-surface-2 text-muted' },
};

export const settingsText = (m: Pick<MatchLite, 'gridSize' | 'difficulty' | 'totalRounds'>) => `${m.gridSize}×${m.gridSize} · ${m.difficulty} · best of ${m.totalRounds}`;

/** /history: head-to-head, small charts and the list of past races (PLAN §2.8). */
export function HistoryScreen({ meId, myName, partner, people, matches, stats }: HistoryScreenProps) {
  const theirName = partner?.displayName ?? 'them';
  const streak =
    stats.streak.count >= 2
      ? stats.streak.who === 'me'
        ? `you're on a ${stats.streak.count}-race streak`
        : `${theirName} is on a ${stats.streak.count}-race streak`
      : stats.streak.count === 1
        ? stats.streak.who === 'me'
          ? 'you took the last one'
          : `${theirName} took the last one`
        : 'no streak right now';

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar back="/us" title="history" />
      <PageTransition className="flex flex-1 flex-col gap-4 px-4 pb-6">
        {matches.length === 0 ? (
          <Reveal index={0} kind="pop">
            <Card className="mt-6 flex flex-col items-center gap-3 py-8 text-center">
              <div className="relative flex items-end" aria-hidden>
                <CanBuddy who="you" size={96} mood="thinking" facing="right" />
                <svg width={70} height={60} viewBox="0 0 70 60" className="-ml-1 mb-4 overflow-visible">
                  <g className="portal-dangle" style={{ transformOrigin: '2px 20px' }}>
                    <path d="M2 20 C 24 18, 36 26, 40 44 S 42 54, 44 58" fill="none" stroke="var(--latte)" strokeWidth={2.2} strokeLinecap="round" />
                  </g>
                </svg>
              </div>
              <h1 className="font-display font-soft text-[24px] text-ink">no matches yet — the string&apos;s still new.</h1>
              <p className="max-w-[28ch] text-[15px] text-muted">
                {partner ? `your story with ${theirName} starts with the first race.` : 'races happen between you and your person. invite them first.'}
              </p>
              <div className="mt-2 w-full">
                {partner ? (
                  <ChallengeButton partnerName={partner.displayName} />
                ) : (
                  <ButtonLink href="/home" size="lg" block>
                    invite your person
                  </ButtonLink>
                )}
              </div>
            </Card>
          </Reveal>
        ) : (
          <>
            <Reveal index={0} kind="pop">
              <Card className="flex flex-col gap-4">
                <HeadToHeadBar me={stats.myWins} them={stats.theirWins} ties={stats.ties} myName={myName} theirName={theirName} />
                <p className="text-center text-[14px] text-muted">{streak}</p>
                <dl className="grid grid-cols-2 gap-3">
                  <Tile label="races">
                    <CountUp value={stats.played} />
                  </Tile>
                  <Tile label="rounds won">
                    <span className="text-you-ink">
                      <CountUp value={stats.roundsWon.me} delay={0.05} />
                    </span>
                    <span className="text-faint">–</span>
                    <span className="text-them-ink">
                      <CountUp value={stats.roundsWon.them} delay={0.1} />
                    </span>
                  </Tile>
                  <Tile label="your avg solve" mono tone="you">
                    <TimeUp ms={stats.myAvgMs} />
                  </Tile>
                  <Tile label={`${theirName}'s avg`} mono tone="them">
                    <TimeUp ms={stats.theirAvgMs} />
                  </Tile>
                  <Tile className="col-span-2" label="fastest round ever" mono tone={stats.fastest?.who === 'me' ? 'you' : stats.fastest ? 'them' : undefined}>
                    {stats.fastest ? (
                      <>
                        <TimeUp ms={stats.fastest.ms} tenths /> · {stats.fastest.who === 'me' ? 'you' : theirName}
                      </>
                    ) : (
                      '–'
                    )}
                  </Tile>
                </dl>
              </Card>
            </Reveal>

            <Reveal index={1} kind="unfurl">
              <Card className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-medium text-ink">wins per week</h2>
                  <Legend theirName={theirName} />
                </div>
                <WeeklyChart weeks={stats.weekly} />
              </Card>
            </Reveal>

            {stats.byBucket.length > 0 && (
              <Reveal index={2} kind="unfurl">
                <Card className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[15px] font-medium text-ink">average solve time</h2>
                    <Legend theirName={theirName} />
                  </div>
                  <BucketBars rows={stats.byBucket} theirName={theirName} />
                </Card>
              </Reveal>
            )}

            <section aria-labelledby="list-h" className="flex flex-col gap-2">
              <Reveal index={3}>
                <h2 id="list-h" className="px-1 pt-2 text-[13px] uppercase tracking-[0.16em] text-muted">
                  every race
                </h2>
              </Reveal>
              <ul className="flex flex-col gap-2">
                {matches.map((mt, i) => {
                  const v = viewMatch(mt, meId);
                  const opp = people[v.opponentId];
                  const chip = OUTCOME_CHIP[v.outcome];
                  return (
                    <li key={mt.id}>
                      <Reveal index={4 + Math.min(i, 8)} kind="unfurl">
                        <Link
                          href={`/history/${mt.id}`}
                          className="relative flex min-h-[64px] items-center gap-3 overflow-hidden rounded-2xl border border-line/70 bg-surface py-3 pl-5 pr-4 portal-press active:bg-surface-2"
                        >
                          <span
                            aria-hidden
                            className={cx(
                              'absolute inset-y-3 left-0 w-1 rounded-r-full',
                              v.outcome === 'win' ? 'bg-you' : v.outcome === 'loss' ? 'bg-them' : v.outcome === 'tie' ? 'bg-butter' : 'bg-line',
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-2 text-[15px] text-ink">
                              <span className="font-display font-soft text-[20px] tabular">
                                <span className="text-you-ink">{v.myScore}</span>
                                <span className="text-faint">–</span>
                                <span className="text-them-ink">{v.theirScore}</span>
                              </span>
                              <span className={cx('rounded-full px-2 py-0.5 text-[12px]', chip.cls)}>{chip.text}</span>
                            </p>
                            <p className="mt-0.5 truncate text-[13px] text-muted">
                              {formatDay(mt.createdAt)} · {settingsText(mt)}
                              {opp && partner && opp.displayName !== partner.displayName ? ` · with ${opp.displayName}` : ''}
                            </p>
                            <p className="truncate text-[13px] text-faint">{v.label}</p>
                          </div>
                          <Icon name="arrow-right" size={16} className="shrink-0 text-muted" />
                        </Link>
                      </Reveal>
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </PageTransition>
    </div>
  );
}

function Tile({ label, children, mono, tone, className }: { label: string; children: ReactNode; mono?: boolean; tone?: 'you' | 'them'; className?: string }) {
  return (
    <div className={cx('rounded-2xl px-3 py-2.5', tone === 'you' ? 'bg-you-soft/60' : tone === 'them' ? 'bg-them-soft/60' : 'bg-surface-2', className)}>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cx('mt-0.5 text-[19px] text-ink', mono ? 'font-mono tabular' : 'font-display font-soft', tone === 'you' && 'text-you-ink', tone === 'them' && 'text-them-ink')}>
        {children}
      </dd>
    </div>
  );
}

function TimeUp({ ms, tenths }: { ms: number | null; tenths?: boolean }) {
  if (ms == null) return <>{formatDuration(ms)}</>;
  return <CountUp value={ms} format={(n) => formatDuration(n, { tenths })} duration={1} />;
}

function Legend({ theirName }: { theirName: string }) {
  return (
    <span className="flex items-center gap-3 text-[12px] text-muted" aria-hidden>
      <span className="flex items-center gap-1">
        <span className="size-2 rounded-full bg-you" /> you
      </span>
      <span className="flex items-center gap-1">
        <span className="size-2 rounded-full bg-them" /> {theirName}
      </span>
    </span>
  );
}
