'use client';

import { AnimatePresence, m } from 'motion/react';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Card } from '@/components/ui/Card';
import { cx } from '@/components/ui/cx';
import type { PresenceStatus as DotStatus } from '@/components/ui/PresenceDot';
import { usePartnerPresence } from '@/lib/presence';
import { t } from '@/styles/motion';
import { presenceLabel, timeLine, type PresenceStatus } from './lib/time';
import { useNow } from './useNow';

export function dotStatus(s: PresenceStatus): DotStatus {
  return s === 'away' ? 'offline' : s;
}

export interface PartnerLite {
  id: string;
  displayName: string;
  emoji: string;
  timezone: string;
  lastSeenAt?: string | null;
}

/** "active now" / "last seen 12m ago", live. */
export function PartnerStatusText({ fallbackSeen, className }: { fallbackSeen?: string | null; className?: string }) {
  const p = usePartnerPresence();
  const now = useNow(30_000);
  const seen = p.lastSeenAt ?? fallbackSeen ?? null;
  const label = now ? presenceLabel(p.status, seen, now) : ' ';
  return (
    <span className={cx('relative inline-flex min-h-[1.25em] overflow-hidden', className)} aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span
          key={label}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={t.base}
          className={cx(p.status === 'online' || p.status === 'playing' ? 'text-ok' : 'text-muted')}
        >
          {label}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/** Your person: emoji avatar with presence dot, name, status, and their local time line. */
export function PartnerCard({ partner, className, children, compact }: { partner: PartnerLite; className?: string; children?: ReactNode; compact?: boolean }) {
  const p = usePartnerPresence();
  const now = useNow(30_000);
  return (
    <Card className={cx('flex flex-col gap-3', className)}>
      <div className="flex items-center gap-3">
        <Avatar emoji={partner.emoji} name={partner.displayName} who="them" size={compact ? 'md' : 'lg'} status={dotStatus(p.status)} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display font-soft text-[21px] leading-tight text-ink">{partner.displayName}</p>
          <PartnerStatusText fallbackSeen={partner.lastSeenAt} className="text-[14px]" />
        </div>
      </div>
      {!compact && (
        <p className="min-h-[1.4em] text-[14px] text-muted" suppressHydrationWarning>
          {now ? timeLine(partner.displayName, partner.timezone, now) : ' '}
        </p>
      )}
      {children}
    </Card>
  );
}
