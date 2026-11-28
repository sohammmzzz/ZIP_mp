'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { CanBuddy } from '@/components/brand/CanBuddy';
import { Button } from '@/components/ui/Button';
import { haptic } from '@/lib/haptics';
import type { MatchRow, ProfileRow } from '@/lib/db/types';
import { matchApi } from '@/games/path/match/api';
import { settingsLine } from '@/games/path/match/format';
import { currentUserId, realtimeClient, topics, type BrowserSupabase } from '@/games/path/match/realtime';
import { dur, ease, spring } from '@/styles/motion';

interface PendingInvite {
  matchId: string;
  gridSize: number;
  difficulty: string;
  totalRounds: number;
  expiresAt: number;
  from: { id: string; displayName: string; emoji: string };
}

type InviteRow = Pick<MatchRow, 'id' | 'status' | 'created_by' | 'opponent_id' | 'grid_size' | 'difficulty' | 'total_rounds' | 'invite_expires_at'>;

const COLS = 'id, status, created_by, opponent_id, grid_size, difficulty, total_rounds, invite_expires_at';

/**
 * Listens for race invites sent to the signed-in player (Postgres Changes on `matches` where
 * opponent_id = me and status = 'invited') and shows a small bottom card:
 *   "{partner} wants a race 💌 · 6×6 · medium · best of 5  [accept] [not now]"
 * The 💌 wiggles once as the card slides up (§3.3 #15). Mount once in the (app) layout.
 * Hidden on that match's own page (the page shows its own accept/decline).
 */
export function InviteToaster() {
  const router = useRouter();
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const [invite, setInvite] = useState<PendingInvite | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [busy, setBusy] = useState<'accept' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const profiles = useRef(new Map<string, PendingInvite['from']>());

  const toInvite = useCallback(async (sb: BrowserSupabase, row: InviteRow): Promise<PendingInvite | null> => {
    const expiresAt = Date.parse(row.invite_expires_at);
    if (row.status !== 'invited' || !(expiresAt > Date.now())) return null;
    let from = profiles.current.get(row.created_by);
    if (!from) {
      const { data } = await sb
        .from('profiles')
        .select('id, display_name, emoji')
        .eq('id', row.created_by)
        .maybeSingle<Pick<ProfileRow, 'id' | 'display_name' | 'emoji'>>();
      from = { id: row.created_by, displayName: data?.display_name ?? 'your person', emoji: data?.emoji ?? '💌' };
      profiles.current.set(row.created_by, from);
    }
    return {
      matchId: row.id,
      gridSize: row.grid_size,
      difficulty: row.difficulty,
      totalRounds: row.total_rounds,
      expiresAt,
      from,
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let sbRef: BrowserSupabase | null = null;

    (async () => {
      const sb = await realtimeClient();
      sbRef = sb;
      const uid = await currentUserId(sb);
      if (!uid || cancelled) return;

      // an invite that arrived while the app was closed
      const { data } = await sb
        .from('matches')
        .select(COLS)
        .eq('opponent_id', uid)
        .eq('status', 'invited')
        .gt('invite_expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<InviteRow>();
      if (data && !cancelled) {
        const inv = await toInvite(sb, data);
        if (!cancelled && inv) setInvite(inv);
      }
      if (cancelled) return;

      channel = sb
        .channel(topics.invites(uid))
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'matches', filter: `opponent_id=eq.${uid}` },
          async (payload) => {
            const row = payload.new as Partial<InviteRow> | undefined;
            if (!row?.id) return;
            if (row.status === 'invited') {
              const inv = await toInvite(sb, row as InviteRow);
              if (!cancelled && inv) {
                setInvite(inv);
                setError(null);
                haptic('tick');
              }
            } else {
              setInvite((cur) => (cur && cur.matchId === row.id ? null : cur));
            }
          },
        )
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel && sbRef) void sbRef.removeChannel(channel);
    };
  }, [toInvite]);

  // hide when it expires
  useEffect(() => {
    if (!invite) return;
    const ms = invite.expiresAt - Date.now();
    const t = setTimeout(() => setInvite((cur) => (cur?.matchId === invite.matchId ? null : cur)), Math.max(0, ms));
    return () => clearTimeout(t);
  }, [invite]);

  const onMatchPage = invite ? pathname?.startsWith(`/games/path/match/${invite.matchId}`) : false;
  const visible = !!invite && !dismissed.includes(invite.matchId) && !onMatchPage;

  const accept = async () => {
    if (!invite) return;
    setBusy('accept');
    setError(null);
    const res = await matchApi.respond(invite.matchId, true);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      if (res.code === 'match_not_invited' || res.status === 404) setInvite(null);
      return;
    }
    const id = invite.matchId;
    setInvite(null);
    if (res.data.status === 'expired') {
      setError(null);
      return;
    }
    router.push(`/games/path/match/${id}`);
  };

  return (
    <AnimatePresence>
      {visible && invite && (
        <m.div
          key={invite.matchId}
          role="dialog"
          aria-label={`${invite.from.displayName} wants a race`}
          className="fixed inset-x-0 z-[65] mx-auto w-full max-w-[480px] px-3"
          style={{ bottom: 'calc(env(safe-area-inset-bottom) + var(--tabbar-h, 0px) + 12px)' }}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, transition: { duration: dur.base, ease: ease.exit } }}
          transition={reduce ? { duration: dur.base } : spring.soft}
        >
          <div className="rounded-[22px] border border-line/70 bg-surface p-4 shadow-lift">
            <div className="flex items-start gap-3">
              <m.span
                className="-my-1 shrink-0"
                aria-hidden
                initial={false}
                animate={reduce ? undefined : { rotate: [0, -8, 6, -3, 0] }}
                transition={{ duration: dur.gentle * 1.6, delay: 0.2 }}
              >
                <CanBuddy who="them" size={52} mood="love" facing="right" interactive={false} />
              </m.span>
              <div className="min-w-0 flex-1">
                <p className="text-[16px] leading-snug text-ink">
                  <span className="font-medium">{invite.from.displayName}</span> wants a race 💌
                </p>
                <p className="mt-0.5 text-[13px] text-muted">your can is ringing · {settingsLine(invite)}</p>
                {error && <p className="mt-1 text-[13px] text-you-ink">{error}</p>}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button
                variant="ghost"
                size="md"
                onClick={() => setDismissed((d) => [...d, invite.matchId])}
                disabled={busy !== null}
              >
                not now
              </Button>
              <Button size="md" onClick={accept} loading={busy === 'accept'}>
                accept
              </Button>
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
