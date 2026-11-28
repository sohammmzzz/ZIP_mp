import Link from 'next/link';
import { games } from '@/games/registry';
import { CanPair } from '@/components/brand/CanBuddy';
import { Wordmark } from '@/components/brand/Logo';
import { MiniBoard } from '@/components/brand/MiniBoard';
import { ButtonLink } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { AmbientBackground } from '@/components/shell/AmbientBackground';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';

/** Landing (logged out). The proxy redirects signed-in players to /home. */
export default function Landing() {
  const zip = games.find((g) => g.slug === 'path');
  const zipName = zip?.displayName ?? 'Zip';

  const beats = [
    { tone: 'you', title: 'you hold one can.', body: 'make an account. it takes a username and ten seconds.' },
    { tone: 'them', title: 'they hold the other.', body: 'send your person a link. one string, one person, any timezone.' },
    {
      tone: 'butter',
      title: 'race, one line at a time.',
      body: `${zipName}: draw one line through every square, numbers in order. fastest can takes the round.`,
    },
  ] as const;

  return (
    <div className="paper relative isolate flex min-h-screen-d flex-col overflow-hidden pt-safe">
      <AmbientBackground variant="sky" />
      <PageTransition className="relative z-[1] flex flex-1 flex-col px-6">
        <Reveal index={0} className="flex h-14 items-center justify-between">
          <Wordmark as="div" className="text-[24px] leading-none" />
          <Link href="/login" className="-mr-3 flex h-11 items-center px-3 text-[15px] font-medium text-ink tap">
            log in
          </Link>
        </Reveal>

        <Reveal index={1} kind="pop" className="entry-hero">
          <CanPair width={340} tension={0.2} moodYou="happy" moodThem="idle" themStatus="online" interactive className="entry-hero-pair" />
          <p className="entry-hint" aria-hidden>
            psst, tug the string
          </p>
        </Reveal>

        <Reveal index={2} className="text-center">
          <h1 className="entry-headline">
            two cans,
            <br />
            one string,
            <br />
            <em>any distance.</em>
          </h1>
          <p className="mx-auto mt-4 max-w-[30ch] text-[17px] leading-snug text-muted">
            tiny puzzle races for two people who live a long way apart.
          </p>
        </Reveal>

        <Reveal index={3} kind="unfurl" className="mt-10">
          <ol className="entry-beats" aria-label="how it works">
            {beats.map((b, i) => (
              <li key={b.title} className="entry-beat" data-tone={b.tone}>
                <span className="entry-beat-knot" aria-hidden>
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display font-soft text-[20px] leading-tight text-ink">{b.title}</p>
                  <p className="mt-1 text-[15px] leading-snug text-muted">{b.body}</p>
                </div>
                {i === 2 && <MiniBoard width={64} className="entry-beat-board shrink-0" />}
              </li>
            ))}
          </ol>
        </Reveal>

        <Reveal index={4} className="mt-10">
          {/* clear of the home indicator */}
          <div className="flex flex-col gap-3" style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }}>
            <ButtonLink href="/signup" size="lg" block>
              make your can
            </ButtonLink>
            <ButtonLink href="/login" size="lg" block variant="secondary">
              I already have one
            </ButtonLink>
            <Link
              href="/games/path"
              className="flex h-12 items-center justify-center gap-1.5 text-[15px] text-muted tap underline decoration-line underline-offset-4"
            >
              or just play solo for a bit
              <Icon name="arrow-right" size={16} />
            </Link>
          </div>
        </Reveal>
      </PageTransition>
    </div>
  );
}
