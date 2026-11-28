'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { Icon } from '@/components/ui/Icon';
import { haptic } from '@/lib/haptics';

export interface AppBarProps {
  title?: ReactNode;
  /** `true` = router.back() (falls back to `/home`), string = link target. */
  back?: boolean | string;
  /** Use a ✕ instead of ← (e.g. leaving a match). */
  closeIcon?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  /** Big left-aligned title (portal home style) instead of the centred compact one. */
  large?: boolean;
  /** Transparent, no hairline. */
  bare?: boolean;
  className?: string;
}

/**
 * Top app bar with safe-area padding. Back arrow on sub-pages (PLAN §2.0). Paper-toned and frosted;
 * the back button is a 44px round chip with press feedback + haptic.
 */
export function AppBar({ title, back, closeIcon, onBack, right, large, bare = true, className }: AppBarProps) {
  const router = useRouter();
  const icon = closeIcon ? 'close' : 'back';
  const backBtnCls =
    'press flex size-11 items-center justify-center rounded-full text-ink tap no-select ' +
    'bg-surface/60 ring-1 ring-line/70 active:bg-surface-2';

  const backEl =
    back === undefined || back === false ? null : typeof back === 'string' && !onBack ? (
      <Link href={back} className={backBtnCls} aria-label={closeIcon ? 'close' : 'back'} onPointerDown={() => haptic('press')}>
        <Icon name={icon} />
      </Link>
    ) : (
      <button
        type="button"
        className={backBtnCls}
        aria-label={closeIcon ? 'close' : 'back'}
        onClick={() => {
          haptic('press');
          if (onBack) return onBack();
          if (window.history.length > 1) router.back();
          else router.push('/home');
        }}
      >
        <Icon name={icon} />
      </button>
    );

  return (
    <header
      className={cx(
        'sticky top-0 z-30 pt-safe backdrop-blur-md backdrop-saturate-150',
        // paper that fades out at the bottom edge, so content slides under it softly
        'bg-[linear-gradient(to_bottom,var(--bg)_55%,color-mix(in_oklab,var(--bg)_80%,transparent))]',
        !bare && 'border-b border-line/70',
        className,
      )}
    >
      <div className={cx('flex min-h-14 items-center gap-1 px-2', large && 'px-4 pt-2')}>
        {large ? (
          <>
            {backEl}
            <div className="min-w-0 flex-1 text-[30px] font-display font-soft leading-[1.1] tracking-[-0.015em] text-ink">{title}</div>
            {right}
          </>
        ) : (
          <>
            <div className="flex w-12 justify-start">{backEl}</div>
            <div className="min-w-0 flex-1 truncate text-center font-display font-soft text-[19px] leading-tight text-ink">{title}</div>
            <div className="flex min-w-12 justify-end">{right}</div>
          </>
        )}
      </div>
    </header>
  );
}
