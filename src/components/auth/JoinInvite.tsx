'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { CanBuddy, CanPair, type CanMood } from '@/components/brand/CanBuddy';
import { AmbientBackground } from '@/components/shell/AmbientBackground';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Reveal } from '@/components/shell/Reveal';
import { KEYS, session } from '@/lib/storage';
import { haptic } from '@/lib/haptics';
import { markInstallEligible } from '@/lib/pwa';
import { authApi, type MeResponse } from './authApi';
import { FormNote } from './FormNote';

type State =
  | { kind: 'loading' }
  | { kind: 'guest' }
  | { kind: 'member'; me: MeResponse }
  | { kind: 'paired'; me: MeResponse }
  | { kind: 'accepting'; me: MeResponse }
  | { kind: 'connected'; partnerName: string }
  | { kind: 'error'; message: string; me: MeResponse | null };

const CODE_RE = /^[A-Z0-9]{4,12}$/;

interface PeekResponse {
  valid: boolean;
  expiresAt: string | null;
  inviter: { id: string; username: string; displayName: string; emoji: string | null };
}

/** "{name} saved you a seat": invite landing. The code survives signup via sessionStorage. */
export function JoinInvite({ code: rawCode }: { code: string }) {
  const code = rawCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [inviter, setInviter] = useState<{ displayName: string; emoji: string | null } | null>(null);
  /** GET /api/partner/peek result: 'missing' (no such code) · 'expired' · 'valid' */
  const [peek, setPeek] = useState<'unknown' | 'valid' | 'expired' | 'missing'>('unknown');
  const valid = CODE_RE.test(code);

  useEffect(() => {
    if (!valid) return;
    session.set(KEYS.joinCode, code);
    let alive = true;
    fetch(`/api/partner/peek?code=${encodeURIComponent(code)}`, { cache: 'no-store', headers: { accept: 'application/json' } })
      .then(async (res) => {
        if (!alive) return;
        if (res.status === 404) return setPeek('missing');
        if (!res.ok) return;
        const r = (await res.json()) as PeekResponse;
        if (!alive) return;
        setInviter({ displayName: r.inviter.displayName, emoji: r.inviter.emoji ?? null });
        setPeek(r.valid ? 'valid' : 'expired');
      })
      .catch(() => {});
    authApi
      .me()
      .then((me) => {
        if (!alive) return;
        if (!me.user) setState({ kind: 'guest' });
        else if (me.partner) setState({ kind: 'paired', me });
        else setState({ kind: 'member', me });
      })
      .catch(() => alive && setState({ kind: 'guest' }));
    return () => {
      alive = false;
    };
  }, [code, valid]);

  const accept = async () => {
    if (state.kind !== 'member' && state.kind !== 'error') return;
    const me = state.kind === 'member' ? state.me : state.me;
    if (!me) return;
    setState({ kind: 'accepting', me });
    try {
      const r = await authApi.accept(code);
      session.remove(KEYS.joinCode);
      markInstallEligible();
      haptic('success');
      setState({ kind: 'connected', partnerName: r.partner?.displayName ?? inviter?.displayName ?? 'your person' });
      setTimeout(() => {
        router.replace('/home');
        router.refresh();
      }, 1900);
    } catch (e) {
      setState({ kind: 'error', message: (e as Error).message, me });
    }
  };

  const name = inviter?.displayName ?? 'your person';
  const here = `/join/${code}`;

  if (!valid) {
    return (
      <Frame>
        <Reveal index={0} kind="pop" className="mx-auto mt-6">
          <CanBuddy who="them" size={112} mood="sad" facing="right" label="a puzzled can" />
        </Reveal>
        <Reveal index={1} className="mt-6 text-center">
          <h1 className="font-display font-soft text-[30px] leading-tight text-ink">that link looks a little frayed</h1>
          <p className="mx-auto mt-2 max-w-[30ch] text-muted">
            invite codes are 6 letters and numbers. ask your person to send the string again?
          </p>
        </Reveal>
        <Reveal index={2} className="mt-auto pt-8">
          <ButtonLink href="/" size="lg" block variant="secondary">
            go to tincan
          </ButtonLink>
        </Reveal>
      </Frame>
    );
  }

  const dead = (peek === 'expired' || peek === 'missing') && state.kind !== 'connected' && state.kind !== 'paired';
  const themMood: CanMood =
    state.kind === 'error'
      ? 'sad'
      : peek === 'expired'
        ? 'sleepy'
        : peek === 'missing'
          ? 'thinking'
          : peek === 'valid'
            ? 'happy'
            : 'idle';

  return (
    <Frame>
      <Reveal index={0} kind="pop">
        <SeatArt connected={state.kind === 'connected'} inviterEmoji={inviter?.emoji ?? null} themMood={themMood} slack={dead} />
      </Reveal>
      {state.kind === 'connected' ? (
        <Reveal index={1} className="mt-6 text-center">
          <p className="entry-eyebrow">tied</p>
          <h1 className="mt-1 font-display font-soft text-[32px] leading-tight text-ink">strings connected</h1>
          <p className="mt-2 text-muted">you and {state.partnerName} are a pair now. taking you home…</p>
        </Reveal>
      ) : (
        <Reveal index={1} className="mt-6 text-center">
          <p className="entry-eyebrow">invite · {code}</p>
          <h1 className="mt-2 font-display font-soft text-[32px] leading-[1.08] text-ink">
            {peek === 'missing' ? 'this string goes nowhere (yet)' : `${name} saved you a seat`}
          </h1>
          <p className="mx-auto mt-3 max-w-[30ch] text-[16px] leading-snug text-muted">
            {peek === 'missing'
              ? 'somebody meant to hand you the other can. let’s find the right end.'
              : 'they’re holding one end of the string. tincan is little puzzle races for two people far apart.'}
          </p>
        </Reveal>
      )}

      <Reveal index={2} className="mt-auto flex flex-col gap-3 pt-8">
        {dead && (
          <FormNote tone="neutral">
            {peek === 'expired'
              ? `this string ran out (invites last 7 days). ask ${name} to toss you a fresh one.`
              : 'we couldn’t find the other end of this code. double-check it with your person?'}
          </FormNote>
        )}
        {state.kind === 'loading' && <div className="h-[54px]" />}
        {state.kind === 'guest' && (
          <>
            <ButtonLink href={`/signup?next=${encodeURIComponent(here)}`} size="lg" block>
              {inviter ? `sign up to join ${name}` : 'sign up to join'}
            </ButtonLink>
            <ButtonLink href={`/login?next=${encodeURIComponent(here)}`} size="lg" block variant="ghost">
              I have an account
            </ButtonLink>
          </>
        )}
        {(state.kind === 'member' || state.kind === 'accepting') && (
          <>
            <Button size="lg" block onClick={accept} loading={state.kind === 'accepting'}>
              tie our strings together
            </Button>
            <p className="text-center text-[14px] text-muted">
              signed in as @{state.me.user?.username}.{' '}
              <Link
                href={`/login?next=${encodeURIComponent(here)}`}
                className="inline-flex min-h-11 items-center underline decoration-line underline-offset-4 tap"
              >
                not you?
              </Link>
            </p>
          </>
        )}
        {state.kind === 'paired' && (
          <>
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-center text-[15px] text-ink">
              you’re already holding a string with {state.me.partner?.displayName}. tincan is a one-person-at-a-time kind of
              place.
            </p>
            <ButtonLink href="/home" size="lg" block variant="secondary">
              go home
            </ButtonLink>
          </>
        )}
        {state.kind === 'error' && (
          <>
            <FormNote key={state.message}>{state.message}</FormNote>
            {state.me ? (
              <Button size="lg" block variant="secondary" onClick={accept}>
                tug again
              </Button>
            ) : (
              <ButtonLink href="/" size="lg" block variant="secondary">
                go to tincan
              </ButtonLink>
            )}
          </>
        )}
      </Reveal>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="paper relative isolate flex min-h-screen-d flex-col overflow-hidden">
      <AmbientBackground variant="thread" />
      <AppBar back="/" className="relative z-[2]" />
      <PageTransition className="relative z-[1] flex flex-1 flex-col px-6">
        <div className="flex flex-1 flex-col pt-2" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
          {children}
        </div>
      </PageTransition>
    </div>
  );
}

/**
 * Their sage can holds the string out toward an empty, dashed seat for you. Once connected the
 * scene becomes the real pair: your can drops in and the string pulls taut.
 */
function SeatArt({
  connected,
  inviterEmoji,
  themMood,
  slack,
}: {
  connected: boolean;
  inviterEmoji: string | null;
  themMood: CanMood;
  slack: boolean;
}) {
  if (connected) {
    return (
      <m.div
        className="entry-seat entry-seat--joined"
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.32, 0.72, 0, 1] }}
      >
        <CanPair width={320} tension={1} moodYou="love" moodThem="love" themStatus="online" interactive />
      </m.div>
    );
  }
  return (
    <div className="entry-seat" data-slack={slack || undefined}>
      <svg viewBox="0 0 340 150" className="entry-seat-svg" fill="none" aria-hidden>
        {/* the string leaves their can's hole (≈73,97 in this viewBox: can box 3%→29% wide, 4% from the bottom), held out toward your seat (or lying slack when the invite is dead) */}
        <g className="entry-seat-string">
          <path
            d={slack ? 'M73 97 C120 152 182 150 214 138' : 'M73 97 C130 132 192 124 236 98'}
            stroke="var(--latte)"
            strokeWidth={2.4}
            strokeLinecap="round"
          />
          {slack ? (
            <path d="M214 138 l7 -4 M214 138 l8 1" stroke="var(--faint)" strokeWidth={1.6} strokeLinecap="round" />
          ) : (
            <circle cx={238} cy={97} r={4} fill="var(--you)" className="entry-seat-end" />
          )}
        </g>
        {/* your empty seat */}
        <g className="entry-seat-empty">
          <ellipse cx={286} cy={138} rx={34} ry={6} fill="var(--ink)" opacity={0.06} />
          <rect x={254} y={42} width={64} height={92} rx={16} stroke="var(--faint)" strokeWidth={1.6} strokeDasharray="5 7" />
          <text x={286} y={95} textAnchor="middle" fontSize={17} fill="var(--muted)" style={{ fontFamily: 'var(--font-display)' }}>
            you?
          </text>
        </g>
      </svg>
      <div className="entry-seat-them">
        <CanBuddy
          who="them"
          size={116}
          mood={themMood}
          facing="right"
          emoji={inviterEmoji ?? undefined}
          look
          interactive
          label="their can"
        />
      </div>
    </div>
  );
}
