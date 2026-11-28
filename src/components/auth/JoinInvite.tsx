'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { m, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Can, KNOT_PATH } from '@/components/brand/Can';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { KEYS, session } from '@/lib/storage';
import { haptic } from '@/lib/haptics';
import { markInstallEligible } from '@/lib/pwa';
import { authApi, type MeResponse } from './authApi';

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
        <h1 className="text-[30px] leading-tight text-ink">that link looks a little frayed</h1>
        <p className="mt-2 text-muted">invite codes are 6 letters and numbers. ask your person to send it again?</p>
        <div className="mt-auto pt-8">
          <ButtonLink href="/" size="lg" block variant="secondary">
            go to tincan
          </ButtonLink>
        </div>
      </Frame>
    );
  }

  return (
    <Frame>
      <SeatArt connected={state.kind === 'connected'} inviterEmoji={inviter?.emoji ?? null} />
      {state.kind === 'connected' ? (
        <div className="mt-6 text-center">
          <h1 className="text-[30px] leading-tight text-ink">strings connected</h1>
          <p className="mt-2 text-muted">you and {state.partnerName} are a pair now. taking you home…</p>
        </div>
      ) : (
        <div className="mt-6 text-center">
          <p className="text-[13px] uppercase tracking-[0.16em] text-muted">invite · {code}</p>
          <h1 className="mt-2 text-[32px] leading-[1.1] text-ink">
            {name} saved you a seat
          </h1>
          <p className="mx-auto mt-3 max-w-[30ch] text-[16px] text-muted">
            tincan is a quiet little place to play puzzles together when you’re far apart.
          </p>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-3 pt-8">
        {(peek === 'expired' || peek === 'missing') && state.kind !== 'connected' && state.kind !== 'paired' && (
          <p role="status" className="rounded-2xl bg-surface-2 px-4 py-3 text-center text-[15px] text-ink">
            {peek === 'expired'
              ? `this invite has run out. ask ${name} for a fresh code (they last 7 days).`
              : "we can't find that code. double-check it with your person?"}
          </p>
        )}
        {state.kind === 'loading' && <div className="h-[54px]" />}
        {state.kind === 'guest' && (
          <>
            <ButtonLink href={`/signup?next=${encodeURIComponent(here)}`} size="lg" block>
              sign up to join {inviter ? name : ''}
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
              <Link href={`/login?next=${encodeURIComponent(here)}`} className="underline decoration-line underline-offset-4">
                not you?
              </Link>
            </p>
          </>
        )}
        {state.kind === 'paired' && (
          <>
            <p className="rounded-2xl bg-surface-2 px-4 py-3 text-center text-[15px] text-ink">
              you’re already connected to {state.me.partner?.displayName}. tincan is a one-person-at-a-time kind of place.
            </p>
            <ButtonLink href="/home" size="lg" block variant="secondary">
              go home
            </ButtonLink>
          </>
        )}
        {state.kind === 'error' && (
          <>
            <p role="alert" className="rounded-2xl bg-you/10 px-4 py-3 text-center text-[15px] text-you-ink">
              {state.message}
            </p>
            {state.me ? (
              <Button size="lg" block variant="secondary" onClick={accept}>
                try again
              </Button>
            ) : (
              <ButtonLink href="/" size="lg" block variant="secondary">
                go to tincan
              </ButtonLink>
            )}
          </>
        )}
      </div>
    </Frame>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar back="/" />
      <PageTransition className="flex flex-1 flex-col px-6" >
        <div className="flex flex-1 flex-col pt-4" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
          {children}
        </div>
      </PageTransition>
    </div>
  );
}

/** Their can (periwinkle) with a string reaching toward an empty dashed seat; when connected,
 * your can drops in, the string pulls taut and a little knot appears (§3.3 #14). */
function SeatArt({ connected, inviterEmoji }: { connected: boolean; inviterEmoji: string | null }) {
  const reduce = useReducedMotion();
  return (
    <div className="relative mx-auto mt-2 w-full max-w-[340px]">
      <svg viewBox="0 0 300 150" className="w-full overflow-visible" fill="none" aria-hidden>
        <Can cx={62} top={52} w={44} h={54} tone="var(--them)" stroke={2.4} />
        {/* the string */}
        <m.path
          stroke="var(--ink)"
          strokeWidth={2.4}
          strokeLinecap="round"
          initial={false}
          animate={{
            d: connected ? 'M85 80 C130 92 170 92 215 80' : 'M85 80 C120 112 150 118 176 104',
          }}
          transition={{ duration: reduce ? 0 : 0.5, ease: [0.05, 0.7, 0.1, 1] }}
        />
        {!connected && <circle cx={176} cy={104} r={3.5} fill="var(--you)" />}
        {/* the empty seat / your can */}
        {connected ? (
          <m.g
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 18 }}
          >
            <Can cx={238} top={52} w={44} h={54} tone="var(--you)" stroke={2.4} />
          </m.g>
        ) : (
          <g>
            <rect x={214} y={50} width={48} height={60} rx={12} stroke="var(--faint)" strokeWidth={1.6} strokeDasharray="4 6" />
            <text x={238} y={86} textAnchor="middle" fontSize={20} fill="var(--faint)" style={{ fontFamily: 'var(--font-display)' }}>
              ?
            </text>
          </g>
        )}
        {connected && (
          <g transform="translate(150 89)">
            <m.path
              d={KNOT_PATH}
              transform="scale(1.3)"
              stroke="var(--you)"
              strokeWidth={2.1}
              strokeLinejoin="round"
              fill="var(--bg)"
              initial={reduce ? false : { pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.4, delay: 0.45 }}
            />
          </g>
        )}
      </svg>
      {inviterEmoji && (
        <span className="absolute left-[20.6%] top-[6%] -translate-x-1/2 text-[26px]" aria-hidden>
          {inviterEmoji}
        </span>
      )}
    </div>
  );
}
