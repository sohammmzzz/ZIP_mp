import { cx } from '@/components/ui/cx';

/** Quiet placeholder block (no shimmer loop: calm limits). Fades in after 150ms so fast loads never flash. */
export function Block({ className }: { className?: string }) {
  return <div aria-hidden className={cx('rounded-[18px] bg-surface-2 portal-fade-in', className)} />;
}

const FADE_CSS = `.portal-fade-in{animation:portal-fade 300ms ease 150ms both}@keyframes portal-fade{from{opacity:0}to{opacity:1}}`;

/** Screen-shaped skeleton: an app bar line, a big card and a few rows. */
export function ScreenSkeleton({ rows = 3, title = true }: { rows?: number; title?: boolean }) {
  return (
    <div className="flex min-h-screen-d flex-col gap-4 px-4 pt-safe" role="status" aria-label="loading">
      <style>{FADE_CSS}</style>
      {title && <Block className="mt-5 h-8 w-40" />}
      <Block className="h-32 w-full" />
      {Array.from({ length: rows }, (_, i) => (
        <Block key={i} className="h-16 w-full" />
      ))}
      <span className="sr-only">loading</span>
    </div>
  );
}
