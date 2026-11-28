'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CanBuddy } from '@/components/brand/CanBuddy';
import { AmbientBackground } from '@/components/shell/AmbientBackground';
import { ThumbZone } from '@/components/shell/Screen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { haptic } from '@/lib/haptics';
import { usePartnerPresence } from '@/lib/presence';
import { serverNow } from '@/lib/clock';
import { matchApi, matchUrl } from '@/games/path/match/api';
import { settingsLine } from '@/games/path/match/format';
import type { PhaseInfo } from '@/games/path/match/matchMachine';
import { useMatchStore } from '@/games/path/match/matchStore';
import type { MatchChannelApi } from '@/games/path/match/useMatchChannel';
import type { MatchSnapshot } from '@/games/path/match/types';
import { dur, ease, spring } from '@/styles/motion';
import { PlayerChip, PokeBar, WaitingDots } from './bits';
import { MatchHeader } from './MatchHeader';

interface ViewProps {
  snap: MatchSnapshot;
  info: PhaseInfo;
  channel: MatchChannelApi;
}

function useExpiryLeft(at: number) {
  const [left, setLeft] = useState(() => at - serverNow());
  useEffect(() => {
    const id = setInterval(() => setLeft(at - serverNow()), 1000);
    return () => clearInterval(id);
  }, [at]);
  const s = Math.max(0, Math.floor(left / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Partner presence: in this match (match channel) beats the couple channel. */
function usePartnerStatus(): 'online' | 'playing' | 'offline' {
  const inMatch = useMatchStore((s) => s.partnerOnline);
  const couple = usePartnerPresence();
  if (inMatch) return 'online';
  return couple.status === 'away' ? 'offline' : couple.status;
}

/* ───────────────────────────── invited ───────────────────────────── */

export function InviteView({ snap, info }: ViewProps) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const left = useExpiryLeft(snap.match.inviteExpiresAt);
  const [busy, setBusy] = useState<'accept' | 'decline' | 'cancel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const partner = snap.partner;
  const status = usePartnerStatus();
  const url = matchUrl(snap.match.id);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const respond = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'decline');
    setError(null);
    const res = await matchApi.respond(snap.match.id, accept);
    setBusy(null);
    if (!res.ok) setError(res.error);
    else haptic(accept ? 'checkpoint' : 'press');
    // the match row change arrives over realtime; the snapshot refetch is a fallback
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      haptic('press');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("couldn't copy, long-press the link instead");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: 'a race on tincan', text: `race me? ${settingsLine(snap.match)}`, url });
    } catch {
      /* dismissed */
    }
  };

  const cancel = async () => {
    setBusy('cancel');
    await matchApi.cancel(snap.match.id);
    setBusy(null);
    router.push('/games/path');
  };

  const envelope = (
    <div className="relative flex items-end gap-1" aria-hidden>
      <CanBuddy who={info.role === 'invitee' ? 'them' : 'you'} size={88} mood={info.role === 'invitee' ? 'love' : 'thinking'} facing="right" />
      <m.span
        className="mb-8 text-[40px] leading-none"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, rotate: 0 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, rotate: [0, -10, 8, -4, 0] }}
        transition={{ duration: dur.gentle * 2, ease: ease.enter }}
      >
        💌
      </m.span>
    </div>
  );

  if (info.role === 'invitee') {
    return (
      <div className="flex min-h-screen-d flex-col">
        <MatchHeader snap={snap} title="race invite" scores={false} />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          {envelope}
          <h1 className="font-display font-soft text-[28px] leading-tight text-ink">
            {partner.displayName} wants a race 💌
          </h1>
          <p className="text-[15px] text-muted">{settingsLine(snap.match)}</p>
          <p className="text-[13px] text-faint">invite expires in {left}</p>
        </div>
        <ThumbZone>
          {error && <p className="text-center text-[14px] text-you-ink">{error}</p>}
          <Button size="lg" block onClick={() => respond(true)} loading={busy === 'accept'} disabled={busy !== null}>
            accept 💌
          </Button>
          <Button size="lg" block variant="ghost" onClick={() => respond(false)} loading={busy === 'decline'} disabled={busy !== null}>
            not this time
          </Button>
        </ThumbZone>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen-d flex-col">
      <MatchHeader snap={snap} title="invite sent" scores={false} />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        {envelope}
        <h1 className="font-display font-soft text-[26px] leading-tight text-ink">
          waiting for {partner.displayName} <WaitingDots className="text-muted" />
        </h1>
        <p className="text-[15px] text-muted">{settingsLine(snap.match)}</p>
        <p className="text-[13px] text-faint">
          {status === 'offline' ? `${partner.displayName} isn't in the app right now. send them the link?` : `${partner.displayName} is online, the invite just popped up for them.`}
        </p>
        <div className="mt-2 w-full rounded-2xl bg-surface-2 p-3 text-left">
          <p className="truncate font-mono text-[13px] text-muted" title={url}>
            {url}
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="secondary" size="sm" icon={copied ? 'check' : 'copy'} onClick={copy}>
              {copied ? 'copied' : 'copy link'}
            </Button>
            <Button variant="secondary" size="sm" icon="share" onClick={share} disabled={!canShare}>
              share…
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-faint">only {partner.displayName} can use it · expires in {left}</p>
        </div>
      </div>
      <ThumbZone>
        {error && <p className="text-center text-[14px] text-you-ink">{error}</p>}
        <Button size="lg" block variant="ghost" onClick={cancel} loading={busy === 'cancel'}>
          call it off
        </Button>
      </ThumbZone>
    </div>
  );
}

/* ───────────────────────────── lobby ───────────────────────────── */

export function LobbyView({ snap, channel }: ViewProps) {
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const status = usePartnerStatus();
  const m0 = snap.match;
  const here = status !== 'offline';

  const ready = async () => {
    setBusy(true);
    setError(null);
    haptic('press');
    channel.sendReady(m0.currentRound);
    const res = await matchApi.ready(m0.id);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    useMatchStore.getState().dispatch({ type: 'my_ready', round: m0.currentRound });
    void channel.refetch();
  };

  return (
    <div className="relative flex min-h-screen-d flex-col overflow-hidden">
      <AmbientBackground variant="thread" />
      <MatchHeader snap={snap} title={settingsLine(m0)} scores={false} />
      <div className="relative flex flex-1 flex-col items-center justify-center gap-8 px-6">
        <h1 className="text-center font-display font-soft text-[28px] leading-tight text-ink">
          {m0.ready.me && m0.ready.partner ? 'strings taut. here we go.' : 'ready when you are'}
        </h1>
        <div className="flex w-full items-start justify-around">
          <PlayerChip emoji={snap.me.emoji} name="you" who="you" ready={m0.ready.me} status="online" />
          <svg viewBox="0 0 80 20" className="mt-10 w-20 text-latte" aria-hidden>
            <m.path
              initial={{ pathLength: reduce ? 1 : 0, d: 'M2 10 C 25 2, 55 18, 78 10' }}
              animate={{
                pathLength: 1,
                d: m0.ready.me && m0.ready.partner ? 'M2 10 C 25 10, 55 10, 78 10' : m0.ready.me || m0.ready.partner ? 'M2 10 C 25 14, 55 14, 78 10' : 'M2 10 C 25 2, 55 18, 78 10',
              }}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeOpacity={m0.ready.me && m0.ready.partner ? 1 : 0.6}
              transition={{ duration: 0.9, ease: ease.standard }}
            />
          </svg>
          <PlayerChip emoji={snap.partner.emoji} name={snap.partner.displayName} who="them" ready={m0.ready.partner} status={status} />
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <m.p
            key={here ? 'here' : 'away'}
            className="text-center text-[14px] text-muted"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={reduce ? { duration: dur.quick } : spring.soft}
          >
            {here ? `${snap.partner.displayName} is here` : `waiting for ${snap.partner.displayName} to open the race`}
          </m.p>
        </AnimatePresence>
        <PokeBar onPoke={channel.sendPoke} />
      </div>
      <ThumbZone>
        {error && <p className="text-center text-[14px] text-you-ink">{error}</p>}
        <Button size="lg" block onClick={ready} loading={busy} disabled={m0.ready.me}>
          {m0.ready.me ? `waiting for ${snap.partner.displayName}…` : 'ready'}
        </Button>
      </ThumbZone>
    </div>
  );
}

/* ───────────────────────────── closed ───────────────────────────── */

export function ClosedView({ snap, info }: ViewProps) {
  const p = snap.partner.displayName;
  const iSent = snap.match.isCreator;
  const copy: Record<NonNullable<PhaseInfo['closedReason']>, { title: string; body: string }> = {
    declined: iSent
      ? { title: `${p} passed on this one`, body: 'maybe later? no hard feelings.' }
      : { title: 'you passed on this one', body: `${p} can send another whenever.` },
    expired: { title: 'this invite ran out of time', body: 'invites last 15 minutes. send a fresh one?' },
    cancelled: { title: 'this race was called off', body: 'nothing lost. start another whenever.' },
    abandoned: { title: 'the race was left unfinished', body: 'someone stepped away. rounds so far still count in history.' },
  };
  const c = copy[info.closedReason ?? 'cancelled'];
  return (
    <div className="flex min-h-screen-d flex-col">
      <MatchHeader snap={snap} title={settingsLine(snap.match)} scores={false} />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <div className="text-[44px] leading-none" aria-hidden>
          🥫
        </div>
        <h1 className="font-display font-soft text-[26px] leading-tight text-ink">{c.title}</h1>
        <p className="text-[15px] text-muted">{c.body}</p>
      </div>
      <ThumbZone>
        <ButtonLink
          href={`/games/path/new?grid=${snap.match.gridSize}&d=${snap.match.difficulty}&rounds=${snap.match.totalRounds}`}
          size="lg"
          block
        >
          new race 💌
        </ButtonLink>
        <ButtonLink href="/home" size="lg" block variant="ghost">
          home
        </ButtonLink>
      </ThumbZone>
    </div>
  );
}
