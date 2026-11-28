import type { ReactNode } from 'react';

/** A friendly inline note (form-level error), tied on with a little knot. Shakes once on appear. */
export function FormNote({ children, tone = 'you' }: { children: ReactNode; tone?: 'you' | 'neutral' }) {
  return (
    <p role="alert" className="entry-note" data-tone={tone}>
      <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden className="entry-note-knot">
        <path d="M2 8c2-2.6 4-2.6 6 0s4 2.6 6 0" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
        <circle cx={8} cy={8} r={2.2} fill="currentColor" />
      </svg>
      <span>{children}</span>
    </p>
  );
}
