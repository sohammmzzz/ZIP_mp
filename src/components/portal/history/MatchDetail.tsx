'use client';

import { ChallengeButton } from '@/components/match/ChallengeButton';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import type { CanMood } from '@/components/brand/CanBuddy';
import { Card } from '@/components/ui/Card';
import { cx } from '@/components/ui/cx';
import { formatDay, formatDuration } from '../lib/time';
import { viewMatch, type MatchLite, type RoundLite } from '../lib/stats';
import { OUTCOME_CHIP, settingsText } from './HistoryScreen';
import { WearingCan } from '../bits/cans';
import { TugString } from '../bits/TugString';

const MOODS: Record<string, [CanMood, CanMood]> = {
  win: ['cheer', 'happy'],
  loss: ['happy', 'cheer'],
  tie: ['love', 'love'],
  unfinished: ['thinking', 'thinking'],
};

export interface MatchDetailProps {
  meId: string;
  me: { displayName: string; emoji: string };
  them: { displayName: string; emoji: string };
  match: MatchLite;
  rounds: RoundLite[];
  /** current partner is this match's opponent (offer a rematch) */
  canRematch: boolean;
}

function cell(r: RoundLite, userId: string) {
  const res = r.results.find((x) => x.userId === userId);
  if (!res) return { text: '–', sub: '' };
  if (res.status === 'finished') return { text: formatDuration(res.timeMs, { tenths: true }), sub: res.hintsUsed ? `${res.hintsUsed} hint${res.hintsUsed > 1 ? 's' : ''}` : '' };
  if (res.status === 'gave_up') return { text: 'gave up', sub: 'no judgment' };
  if (res.status === 'timeout') return { text: 'time', sub: '' };
  return { text: '…', sub: '' };
}

/** /history/[matchId]: the scoreline and a per-round table. */
export function MatchDetail({ meId, me, them, match, rounds, canRematch }: MatchDetailProps) {
  const v = viewMatch(match, meId);
  const chip = OUTCOME_CHIP[v.outcome];
  const theirId = v.opponentId;
  const played = rounds.filter((r) => r.status === 'resolved');
  const [moodMe, moodThem] = MOODS[v.outcome] ?? MOODS.unfinished;
  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar back="/history" title={formatDay(match.createdAt)} />
      <PageTransition className="flex flex-1 flex-col gap-4 px-4 pb-6">
        <Reveal index={0} kind="pop">
          <Card className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="flex w-full items-end justify-between gap-2 px-1">
              <div className="flex flex-col items-center gap-1">
                <WearingCan emoji={me.emoji} who="you" size={72} mood={moodMe} facing="right" label="you" />
                <span className="text-[13px] text-muted">you</span>
              </div>
              <p className="pb-6 font-display font-soft text-[44px] leading-none tabular">
                <span className="text-you-ink">{v.myScore}</span>
                <span className="px-1 text-faint">–</span>
                <span className="text-them-ink">{v.theirScore}</span>
              </p>
              <div className="flex flex-col items-center gap-1">
                <WearingCan emoji={them.emoji} who="them" size={72} mood={moodThem} facing="left" label={them.displayName} />
                <span className="max-w-[80px] truncate text-[13px] text-muted">{them.displayName}</span>
              </div>
            </div>
            <span className={cx('rounded-full px-3 py-1 text-[13px]', chip.cls)}>{chip.text}</span>
            <p className="font-display font-soft text-[19px] text-ink">{v.label}</p>
            <p className="text-[13px] text-muted">{settingsText(match)}</p>
            {v.myRounds + v.theirRounds > 0 && (
              <div className="mt-1 w-full px-1 text-left">
                <p className="mb-1 text-center text-[12px] uppercase tracking-[0.14em] text-muted">rounds</p>
                <TugString me={v.myRounds} them={v.theirRounds} theirName={them.displayName} myName={me.displayName} compact />
              </div>
            )}
          </Card>
        </Reveal>

        <Reveal index={1} kind="unfurl">
          <Card padded={false} className="overflow-hidden">
            {played.length === 0 ? (
              <p className="p-5 text-center text-[15px] text-muted">no rounds were finished in this one.</p>
            ) : (
              <table className="w-full text-left text-[14px]">
                <caption className="sr-only">rounds</caption>
                <thead>
                  <tr className="border-b border-line/70 text-[12px] text-muted">
                    <th scope="col" className="py-2.5 pl-4 font-normal">
                      #
                    </th>
                    <th scope="col" className="py-2.5 font-normal">
                      level
                    </th>
                    <th scope="col" className="py-2.5 text-right font-normal">
                      you
                    </th>
                    <th scope="col" className="py-2.5 pr-4 text-right font-normal">
                      {them.displayName}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {played.map((r) => {
                    const mine = cell(r, meId);
                    const theirs = cell(r, theirId);
                    const iWon = r.winnerId === meId;
                    const theyWon = r.winnerId === theirId;
                    return (
                      <tr key={r.id} className="border-b border-line/50 last:border-0">
                        <td className="py-3 pl-4 font-display text-muted tabular">{r.roundNumber}</td>
                        <td className="py-3 text-muted">{r.difficulty}</td>
                        <td className={cx('py-3 text-right font-mono tabular', iWon ? 'text-you-ink' : 'text-ink')}>
                          {iWon && <span aria-label="won round">● </span>}
                          {mine.text}
                          {mine.sub && <span className="block font-sans text-[11px] text-muted">{mine.sub}</span>}
                        </td>
                        <td className={cx('py-3 pr-4 text-right font-mono tabular', theyWon ? 'text-them-ink' : 'text-ink')}>
                          {theyWon && <span aria-label="won round">● </span>}
                          {theirs.text}
                          {theirs.sub && <span className="block font-sans text-[11px] text-muted">{theirs.sub}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>
        </Reveal>

        {(v.myBestMs != null || v.theirBestMs != null) && (
          <p className="px-1 text-center text-[13px] text-muted">
            best rounds · you <span className="font-mono tabular text-you-ink">{formatDuration(v.myBestMs, { tenths: true })}</span> · {them.displayName}{' '}
            <span className="font-mono tabular text-them-ink">{formatDuration(v.theirBestMs, { tenths: true })}</span>
          </p>
        )}

        {canRematch && (
          <div className="mt-auto pt-4">
            <ChallengeButton
              partnerName={them.displayName}
              label="rematch, same settings"
              variant="secondary"
              query={{ grid: match.gridSize, d: match.difficulty, rounds: match.totalRounds }}
            />
          </div>
        )}
      </PageTransition>
    </div>
  );
}
