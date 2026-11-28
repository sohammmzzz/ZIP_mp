import Link from 'next/link';
import { brand } from '@/config/brand';
import { games } from '@/games/registry';
import { LogoMark, Wordmark } from '@/components/brand/Logo';
import { MiniBoard } from '@/components/brand/MiniBoard';
import { ButtonLink } from '@/components/ui/Button';
import { PageTransition } from '@/components/shell/PageTransition';

/** Landing (logged out). The proxy redirects signed-in players to /home. */
export default function Landing() {
  const zip = games.find((g) => g.slug === 'path');
  return (
    <div className="paper flex min-h-screen-d flex-col pt-safe">
      <PageTransition className="flex flex-1 flex-col px-6">
        <div className="flex flex-1 flex-col items-center justify-center pt-10 text-center">
          <LogoMark width={150} />
          <Wordmark as="h1" className="mt-3 text-[52px] leading-none" />
          <p className="mt-3 max-w-[26ch] text-[17px] leading-snug text-muted">{brand.tagline}</p>
        </div>

        <section aria-label="what it is" className="mx-auto mt-6 flex w-full max-w-[360px] items-center gap-4 rounded-[22px] border border-line/70 bg-surface/80 p-4 shadow-soft">
          <MiniBoard width={96} className="shrink-0" />
          <div className="text-left">
            <p className="font-display font-soft text-[19px] text-ink">{zip?.displayName ?? 'Zip'}</p>
            <p className="mt-0.5 text-[14px] leading-snug text-muted">
              draw one line through every square, numbers in order. race your person from anywhere.
            </p>
          </div>
        </section>

        <div className="mt-8 flex flex-col gap-3" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
          <ButtonLink href="/signup" size="lg" block>
            get started
          </ButtonLink>
          <ButtonLink href="/login" size="lg" block variant="secondary">
            I have an account
          </ButtonLink>
          <Link href="/games/path/solo" className="flex h-11 items-center justify-center text-[15px] text-muted tap underline decoration-line underline-offset-4">
            or try a solo puzzle first
          </Link>
        </div>
      </PageTransition>
    </div>
  );
}
