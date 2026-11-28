'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { Icon } from '@/components/ui/Icon';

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

/** Top app bar with safe-area padding. Back arrow on sub-pages (PLAN §2.0). */
export function AppBar({ title, back, closeIcon, onBack, right, large, bare = true, className }: AppBarProps) {
  const router = useRouter();
  const icon = closeIcon ? 'close' : 'back';
  const backBtnCls = 'flex size-11 items-center justify-center rounded-full text-ink tap active:bg-surface-2 transition-colors';

  const backEl =
    back === undefined || back === false ? null : typeof back === 'string' && !onBack ? (
      <Link href={back} className={backBtnCls} aria-label={closeIcon ? 'close' : 'back'}>
        <Icon name={icon} />
      </Link>
    ) : (
      <button
        type="button"
        className={backBtnCls}
        aria-label={closeIcon ? 'close' : 'back'}
        onClick={() => {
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
      className={cx('sticky top-0 z-30 bg-bg/90 backdrop-blur-md pt-safe', !bare && 'border-b border-line/70', className)}
    >
      <div className={cx('flex min-h-14 items-center gap-1 px-2', large && 'px-4 pt-2')}>
        {large ? (
          <>
            {backEl}
            <div className="min-w-0 flex-1 text-[28px] font-display font-soft leading-tight text-ink">{title}</div>
            {right}
          </>
        ) : (
          <>
            <div className="flex w-12 justify-start">{backEl}</div>
            <div className="min-w-0 flex-1 truncate text-center text-[17px] font-medium text-ink">{title}</div>
            <div className="flex min-w-12 justify-end">{right}</div>
          </>
        )}
      </div>
    </header>
  );
}
