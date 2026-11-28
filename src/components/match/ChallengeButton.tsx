'use client';

import { ButtonLink, buttonClasses, type ButtonSize, type ButtonVariant } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useOnline } from './useOnline';

export interface ChallengeButtonProps {
  /** Partner's display name: "race Arya 💌". Omit for a generic label. */
  partnerName?: string | null;
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  /** Prefill the setup page (e.g. rematch). */
  query?: { grid?: number; d?: string; rounds?: number };
  className?: string;
}

/**
 * "Race your person" CTA → /games/path/new. Disabled (with a quiet note) while offline, since a
 * race needs the server. Used on the portal home and the Zip home (S2-portal).
 */
export function ChallengeButton({
  partnerName,
  label,
  variant = 'primary',
  size = 'lg',
  block = true,
  query,
  className,
}: ChallengeButtonProps) {
  const online = useOnline();
  const text = label ?? (partnerName ? `race ${partnerName} 💌` : 'start a race 💌');
  const qs = query
    ? '?' +
      new URLSearchParams(
        Object.entries(query)
          .filter(([, v]) => v != null)
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';

  if (!online) {
    return (
      <div className={cx('flex flex-col items-center gap-1', block && 'w-full', className)}>
        <span aria-disabled className={buttonClasses({ variant, size, block, className: 'opacity-45 pointer-events-none' })}>
          {text}
        </span>
        <span className="text-[12px] text-muted">you’re offline, races need a connection</span>
      </div>
    );
  }

  return (
    <ButtonLink href={`/games/path/new${qs}`} variant={variant} size={size} block={block} className={className}>
      {text}
    </ButtonLink>
  );
}
