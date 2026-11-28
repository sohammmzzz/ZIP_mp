import type { ReactNode } from 'react';
import Link from 'next/link';

/** Small, plain building blocks for the admin (server-safe; no motion). */

export const btn =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full text-sm font-medium border border-line bg-surface text-ink hover:bg-surface-2 disabled:opacity-50 disabled:pointer-events-none transition-colors';
export const btnPrimary =
  'inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-full text-sm font-medium bg-ink text-bg hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none transition-opacity';
export const btnDanger =
  'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full text-sm font-medium border border-you/40 text-you-ink bg-surface hover:bg-you/10 disabled:opacity-50 disabled:pointer-events-none transition-colors';
export const input =
  'h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus:border-ink/50 focus:ring-2 focus:ring-ink/10 min-w-0';
export const label = 'flex flex-col gap-1 text-xs font-medium text-muted';
export const th = 'px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap';
export const td = 'px-3 py-2 align-top text-sm whitespace-nowrap';

export function Section({ title, actions, children, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-surface p-4 sm:p-5 ${className}`}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-[15px] font-semibold text-ink">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-display text-2xl text-ink">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
      </div>
      {actions}
    </div>
  );
}

const tones: Record<string, string> = {
  ok: 'bg-ok/15 text-ok',
  warn: 'bg-warn/15 text-warn',
  bad: 'bg-you/15 text-you-ink',
  info: 'bg-them/15 text-them-ink',
  muted: 'bg-surface-2 text-muted',
};

export function Badge({ tone = 'muted', children }: { tone?: keyof typeof tones | string; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[tone] ?? tones.muted}`}>{children}</span>;
}

export function statusTone(status: string) {
  switch (status) {
    case 'succeeded':
    case 'active':
    case 'accepted':
      return 'ok';
    case 'running':
    case 'pending':
      return 'info';
    case 'partial':
    case 'retired':
    case 'rate_limited':
      return 'warn';
    case 'failed':
    case 'provider_error':
      return 'bad';
    default:
      return 'muted';
  }
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="-mx-4 overflow-x-auto sm:mx-0 sm:rounded-xl sm:border sm:border-line">
      <table className="w-full border-collapse [&_tbody_tr]:border-t [&_tbody_tr]:border-line [&_tbody_tr:hover]:bg-surface-2/60">{children}</table>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</p>;
}

export function fmtDate(iso: string | null | undefined, opts: { seconds?: boolean } = {}) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', {
    timeZone: 'UTC',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(opts.seconds ? { second: '2-digit' } : {}),
    hour12: false,
  }) + ' UTC';
}

export function fmtNum(n: number | null | undefined) {
  if (n == null) return '—';
  if (n >= 10_000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return n.toLocaleString('en-US');
}

export function Pager({ page, total, pageSize, href }: { page: number; total: number; pageSize: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted">
      <span>
        {total.toLocaleString()} total · page {page} / {pages}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className={btn} href={href(page - 1)}>
            ← Prev
          </Link>
        ) : (
          <span className={`${btn} opacity-40`}>← Prev</span>
        )}
        {page < pages ? (
          <Link className={btn} href={href(page + 1)}>
            Next →
          </Link>
        ) : (
          <span className={`${btn} opacity-40`}>Next →</span>
        )}
      </div>
    </div>
  );
}
