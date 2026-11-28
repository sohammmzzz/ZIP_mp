import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/brand/Logo';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';

/** Shared frame for /login and /signup: back arrow, small mark, title, form, footer link. */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar back="/" />
      <PageTransition className="flex flex-1 flex-col px-6">
        <Link href="/" aria-label="tincan home" className="mt-2 self-start">
          <LogoMark width={72} />
        </Link>
        <h1 className="mt-5 text-[32px] leading-[1.1] text-ink">{title}</h1>
        {subtitle && <p className="mt-2 text-[16px] text-muted">{subtitle}</p>}
        <div className="mt-7 flex flex-1 flex-col">{children}</div>
        {footer && (
          <div className="py-6 text-center text-[15px] text-muted" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
            {footer}
          </div>
        )}
      </PageTransition>
    </div>
  );
}
