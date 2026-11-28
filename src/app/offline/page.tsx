import type { Metadata } from 'next';
import { CanBuddy } from '@/components/brand/CanBuddy';
import { Reveal } from '@/components/shell/Reveal';
import { RetryButton } from './RetryButton';

export const metadata: Metadata = { title: 'offline' };

/** Precached by the service worker; shown when a navigation fails offline. Must stay static. */
export default function OfflinePage() {
  return (
    <div className="paper flex min-h-screen-d flex-col items-center justify-center px-8 text-center pt-safe">
      <Reveal index={0} kind="pop" className="entry-cut">
        <CanBuddy who="you" size={112} mood="sad" facing="right" label="your can, string cut" />
        {/* the cut string, dangling from the can and swaying a little */}
        <svg viewBox="0 0 120 130" className="entry-cut-string" fill="none" aria-hidden>
          <g className="entry-cut-sway">
            <path d="M0 22 C28 30 40 60 38 96" stroke="var(--latte)" strokeWidth={2.4} strokeLinecap="round" />
            <path d="M38 96 l-5 8 M38 96 l1 9 M38 96 l5 7" stroke="var(--latte)" strokeWidth={1.4} strokeLinecap="round" />
          </g>
          {/* the other end, far off and faint */}
          <path d="M120 40 C104 44 98 58 96 74" stroke="var(--faint)" strokeWidth={2} strokeLinecap="round" strokeDasharray="2 6" />
        </svg>
      </Reveal>
      <Reveal index={1}>
        <h1 className="mt-6 font-display font-soft text-[30px] leading-tight text-ink">the line’s a bit quiet</h1>
        <p className="mx-auto mt-2 max-w-[30ch] text-[16px] leading-snug text-muted">
          you’re offline, so the string can’t carry anything right now. races need a connection, but solo levels saved on this
          phone still work.
        </p>
      </Reveal>
      <Reveal index={2} className="mt-8 w-full max-w-[320px]">
        <RetryButton />
      </Reveal>
    </div>
  );
}
