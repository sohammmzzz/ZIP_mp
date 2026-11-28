import Link from 'next/link';
import type { ReactNode } from 'react';
import { Wordmark } from '@/components/brand/Logo';
import { AmbientBackground } from '@/components/shell/AmbientBackground';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import { AuthBuddyProvider, PeekingCan } from './AuthBuddy';

/**
 * Shared frame for /login and /signup: a soft paper sky, the title, and a sheet rising from the
 * bottom with your can peeking over its top edge, watching what you type.
 */
export function AuthShell({
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <AuthBuddyProvider>
      <div className="paper relative isolate flex min-h-screen-d flex-col overflow-hidden">
        <AmbientBackground variant="paper" />
        <AppBar
          back="/"
          className="relative z-[2]"
          right={
            <Link href="/" aria-label="tincan home" className="flex h-11 items-center px-2 tap">
              <Wordmark className="text-[20px] leading-none" />
            </Link>
          }
        />
        <PageTransition className="relative z-[1] flex flex-1 flex-col">
          <Reveal index={0} className="px-6 pt-2">
            {eyebrow && <p className="entry-eyebrow">{eyebrow}</p>}
            <h1 className="mt-1 font-display font-soft text-[34px] leading-[1.05] text-ink">{title}</h1>
            {subtitle && <p className="mt-2 max-w-[32ch] text-[16px] leading-snug text-muted">{subtitle}</p>}
          </Reveal>

          <Reveal index={1} kind="rise" className="entry-stage flex flex-1 flex-col">
            <PeekingCan />
            <div className="entry-sheet flex flex-1 flex-col">
              {children}
              {footer && <div className="pt-6 text-center text-[15px] text-muted">{footer}</div>}
            </div>
          </Reveal>
        </PageTransition>
      </div>
    </AuthBuddyProvider>
  );
}
