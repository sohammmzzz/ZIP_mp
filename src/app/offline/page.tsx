import type { Metadata } from 'next';
import { Can } from '@/components/brand/Can';
import { RetryButton } from './RetryButton';

export const metadata: Metadata = { title: 'offline' };

/** Precached by the service worker; shown when a navigation fails offline. Must stay static. */
export default function OfflinePage() {
  return (
    <div className="flex min-h-screen-d flex-col items-center justify-center px-8 text-center pt-safe">
      <svg viewBox="0 0 240 120" className="w-[min(78vw,300px)]" fill="none" aria-hidden>
        <Can cx={48} top={38} w={40} h={48} tone="var(--you)" stroke={2.4} />
        <Can cx={192} top={38} w={40} h={48} tone="var(--them)" stroke={2.4} />
        {/* a slack string, resting on the floor */}
        <path d="M69 64 C90 112 104 104 112 100" stroke="var(--ink)" strokeWidth={2.2} strokeLinecap="round" />
        <path d="M171 64 C150 112 136 104 128 100" stroke="var(--ink)" strokeWidth={2.2} strokeLinecap="round" />
        <path d="M112 100 l5 -3 M128 100 l-5 -3" stroke="var(--faint)" strokeWidth={2} strokeLinecap="round" />
      </svg>
      <h1 className="mt-6 text-[30px] leading-tight text-ink">the string went slack</h1>
      <p className="mt-2 max-w-[30ch] text-[16px] text-muted">
        you’re offline. races need a connection, but solo levels saved on this phone still work.
      </p>
      <div className="mt-8 w-full max-w-[320px]">
        <RetryButton />
      </div>
    </div>
  );
}
