'use client';

import Link from 'next/link';
import { m } from 'motion/react';
import { ChallengeButton } from '@/components/match/ChallengeButton';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { ButtonLink } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { cx } from '@/components/ui/cx';
import { useCalmMotion } from '../MotionPrefs';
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
  win: { text: 'you won', cls: 'bg-you/12 text-you-ink' },
  loss: { text: 'they won', cls: 'bg-them/14 text-them-ink' },
  tie: { text: 'tie', cls: 'bg-surface-2 text-ink' },
  unfinished: { text: 'unfinished', cls: 'bg-surface-2 text-muted' },
};

export const settingsText = (m: Pick<MatchLite, 'gridSize' | 'difficulty' | 'totalRounds'>) => `${m.gridSize}×${m.gridSize} · ${m.difficulty} · best of ${m.totalRounds}`;

/** /history: head-to-head, small charts and the list of past races (PLAN §2.8). */
export function HistoryScreen({ meId, myName, partner, people, matches, stats }: HistoryScreenProps) {
  const calm = useCalmMotion();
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
          <Card className="mt-6 flex flex-col items-center gap-3 py-8 text-center">
            <span className="text-[38px]" aria-hidden>
              🧵
            </span>
            <h1 className="font-display font-soft text-[24px] text-ink">no races yet</h1>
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
        ) : (
          <>
            <Card className="flex flex-col gap-4">
              <HeadToHeadBar me={stats.myWins} them={stats.theirWins} ties={stats.ties} myName={myName} theirName={theirName} />
              <p className="text-center text-[14px] text-muted">{streak}</p>
              <dl className="grid grid-cols-2 gap-3">
                <Tile label="races" value={String(stats.played)} />
                <Tile label="rounds won" value={`${stats.roundsWon.me}–${stats.roundsWon.them}`} />
                <Tile label="your avg solve" value={formatDuration(stats.myAvgMs)} mono tone="you" />
                <Tile label={`${theirName}'s avg`} value={formatDuration(stats.theirAvgMs)} mono tone="them" />
                <Tile
                  className="col-span-2"
                  label="fastest round ever"
                  value={stats.fastest ? `${formatDuration(stats.fastest.ms, { tenths: true })} · ${stats.fastest.who === 'me' ? 'you' : theirName}` : '–'}
                  mono
                  tone={stats.fastest?.who === 'me' ? 'you' : stats.fastest ? 'them' : undefined}
                />
              </dl>
            </Card>

            <Card className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[15px] font-medium text-ink">wins per week</h2>
                <Legend theirName={theirName} />
              </div>
              <WeeklyChart weeks={stats.weekly} />
            </Card>

            {stats.byBucket.length > 0 && (
              <Card className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-[15px] font-medium text-ink">average solve time</h2>
                  <Legend theirName={theirName} />
                </div>
                <BucketBars rows={stats.byBucket} theirName={theirName} />
              </Card>
            )}

            <section aria-labelledby="list-h" className="flex flex-col gap-2">
              <h2 id="list-h" className="px-1 pt-2 text-[13px] uppercase tracking-[0.16em] text-muted">
                every race
              </h2>
              <ul className="flex flex-col gap-2">
                {matches.map((mt, i) => {
                  const v = viewMatch(mt, meId);
                  const opp = people[v.opponentId];
                  const chip = OUTCOME_CHIP[v.outcome];
                  return (
                    <m.li
                      key={mt.id}
                      initial={calm ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: Math.min(i, 8) * 0.03 }}
                    >
                      <Link
                        href={`/history/${mt.id}`}
                        className="flex min-h-[64px] items-center gap-3 rounded-2xl border border-line/70 bg-surface px-4 py-3 tap transition-colors active:bg-surface-2"
                      >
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
                    </m.li>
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

function Tile({ label, value, mono, tone, className }: { label: string; value: string; mono?: boolean; tone?: 'you' | 'them'; className?: string }) {
  return (
    <div className={cx('rounded-2xl bg-surface-2 px-3 py-2.5', className)}>
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd className={cx('mt-0.5 text-[19px] text-ink', mono ? 'font-mono tabular' : 'font-display font-soft', tone === 'you' && 'text-you-ink', tone === 'them' && 'text-them-ink')}>
        {value}
      </dd>
    </div>
  );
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
