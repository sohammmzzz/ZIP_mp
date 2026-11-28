'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Card } from '@/components/ui/Card';
import { Icon } from '@/components/ui/Icon';
import { Sheet } from '@/components/ui/Sheet';
import { HeadToHeadBar } from './history/Charts';
import { InvitePanel } from './InvitePanel';
import { PartnerCard, type PartnerLite } from './PartnerCard';
import { StringsConnected } from './StringsConnected';
import { formatDay, hourDiff } from './lib/time';
import type { PersonLite } from './lib/api';

export interface UsScreenProps {
  me: { id: string; displayName: string; emoji: string; timezone: string };
  partner: PartnerLite | null;
  pairedAt: string | null;
  invite: { code: string; expiresAt: string } | null;
  record: { me: number; them: number; ties: number; played: number } | null;
  soloSolved: number;
}

/** The "Us" tab: your person, your record together, and the way to history + settings. */
export function UsScreen({ me, partner, pairedAt, invite, record, soloSolved }: UsScreenProps) {
  const router = useRouter();
  const [joined, setJoined] = useState<PersonLite | null>(null);
  const diff = partner ? hourDiff(me.timezone, partner.timezone) : 0;
  const diffText =
    !partner || diff === 0
      ? 'same time zone'
      : `${Math.abs(diff)}h ${diff > 0 ? 'ahead of' : 'behind'} you`;

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar large title="us" />
      <PageTransition className="flex flex-1 flex-col gap-4 px-4 pb-6">
        {partner ? (
          <>
            <PartnerCard partner={partner}>
              <p className="text-[13px] text-muted">
                {diffText}
                {pairedAt ? ` · together on tincan since ${formatDay(pairedAt)}` : ''}
              </p>
            </PartnerCard>
            {record && record.played > 0 ? (
              <Card>
                <HeadToHeadBar me={record.me} them={record.them} ties={record.ties} myName={me.displayName} theirName={partner.displayName} />
                <p className="mt-2 text-center text-[13px] text-muted">
                  {record.played} {record.played === 1 ? 'race' : 'races'} so far
                </p>
              </Card>
            ) : (
              <Card tone="quiet" className="text-center text-[15px] text-muted">
                no races yet. the first one is always the funniest.
              </Card>
            )}
          </>
        ) : (
          <Card className="flex flex-col gap-1">
            <h2 className="font-display font-soft text-[24px] text-ink">invite your person</h2>
            <p className="text-[15px] text-muted">once they join, this is your little shared corner.</p>
            <InvitePanel
              className="mt-4"
              userId={me.id}
              myName={me.displayName}
              initialInvite={invite}
              onPaired={(p) => setJoined(p ?? { id: '', username: '', displayName: 'your person', emoji: '🌷', timezone: 'UTC' })}
            />
          </Card>
        )}

        <nav aria-label="more" className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line/70 bg-surface shadow-soft">
          <NavRow href="/history" emoji="📜" label="history" hint="every race, round by round" />
          <NavRow href="/settings" emoji="⚙️" label="settings" hint="name, emoji, theme, sounds" />
          <NavRow href="/games/path" emoji="🧵" label="solo puzzles" hint={soloSolved ? `${soloSolved} solved so far` : 'warm up on your own'} last />
        </nav>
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
              yay
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function NavRow({ href, emoji, label, hint, last }: { href: string; emoji: ReactNode; label: string; hint: string; last?: boolean }) {
  return (
    <Link href={href} className={`flex min-h-[60px] items-center gap-3 px-4 py-3 tap transition-colors active:bg-surface-2 ${last ? '' : 'border-b border-line/60'}`}>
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
