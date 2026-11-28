'use client';
/**
 * Realtime for one match (PLAN §8.3):
 *  - `match-db:{id}`: Postgres Changes on matches (id=eq), match_rounds (match_id=eq) and
 *    round_results (RLS-limited to my rounds) → store.dispatch(row events).
 *  - `match:{id}` (private, Realtime Authorization): Broadcast progress / ready / poke, and
 *    Presence keyed by user id (partner online in the lobby).
 * Refetches the snapshot on (re)subscribe, on a new round, on unknown result rows, when the tab
 * becomes visible again and when the browser comes back online.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { MatchRoundRow, MatchRow, RoundResultRow } from '@/lib/db/types';
import { matchApi } from './api';
import { isUnknownRound } from './matchMachine';
import { useMatchStore } from './matchStore';
import { realtimeClient, topics, type BrowserSupabase } from './realtime';

export interface MatchChannelApi {
  refetch: () => Promise<void>;
  sendProgress: (roundId: string, pct: number) => void;
  sendReady: (round: number) => void;
  sendPoke: (emoji: string) => void;
}

export function useMatchChannel(matchId: string, meId: string | null): MatchChannelApi {
  const bcast = useRef<RealtimeChannel | null>(null);
  const inflight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refetch = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return inflight.current;
    }
    const run = async () => {
      do {
        again.current = false;
        const res = await matchApi.snapshot(matchId);
        const st = useMatchStore.getState();
        if (st.matchId !== matchId) return;
        if (res.ok) st.dispatch({ type: 'snapshot', snapshot: res.data });
        else if (res.code !== 'offline') st.setError({ message: res.error, status: res.status, code: res.code });
      } while (again.current);
    };
    inflight.current = run().finally(() => {
      inflight.current = null;
    });
    return inflight.current;
  }, [matchId]);

  const soon = useCallback(
    (ms = 350) => {
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = setTimeout(() => void refetch(), ms);
    },
    [refetch],
  );

  useEffect(() => {
    if (!meId) return;
    let cancelled = false;
    let sb: BrowserSupabase | null = null;
    let db: RealtimeChannel | null = null;
    let bc: RealtimeChannel | null = null;
    const store = useMatchStore.getState;

    (async () => {
      sb = await realtimeClient();
      if (cancelled) return;

      db = sb
        .channel(topics.matchDb(matchId))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'matches', filter: `id=eq.${matchId}` }, (p) => {
          if (p.new && (p.new as MatchRow).id) store().dispatch({ type: 'match_row', row: p.new as MatchRow });
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'match_rounds', filter: `match_id=eq.${matchId}` },
          (p) => {
            const row = p.new as MatchRoundRow | undefined;
            if (!row?.id) return;
            store().dispatch({ type: 'round_row', row });
            if (p.eventType === 'INSERT' || row.status === 'resolved') soon();
          },
        )
        .on('postgres_changes', { event: '*', schema: 'public', table: 'round_results' }, (p) => {
          const row = p.new as RoundResultRow | undefined;
          if (!row?.round_id) return;
          const s = store().snap;
          if (!s) return;
          if (isUnknownRound(s, row.round_id)) {
            // could be ours (round row not here yet) or another match of ours: refetch to know
            soon();
            return;
          }
          store().dispatch({ type: 'result_row', row });
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            store().setLive(true);
            void refetch(); // catch up on anything missed while connecting / reconnecting
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            store().setLive(false);
          }
        });

      const ch = sb.channel(topics.match(matchId), {
        config: { private: true, broadcast: { self: false }, presence: { key: meId } },
      });
      bc = ch;
      ch.on('broadcast', { event: 'progress' }, ({ payload }) => {
        const p = payload as { userId?: string; roundId?: string; pct?: number };
        if (p.userId && p.userId !== meId && p.roundId && typeof p.pct === 'number') {
          store().setPartnerProgress(p.roundId, Math.max(0, Math.min(1, p.pct)));
        }
      })
        .on('broadcast', { event: 'ready' }, ({ payload }) => {
          const p = payload as { userId?: string; round?: number };
          if (p.userId && p.userId !== meId && typeof p.round === 'number') store().dispatch({ type: 'partner_ready', round: p.round });
        })
        .on('broadcast', { event: 'poke' }, ({ payload }) => {
          const p = payload as { userId?: string; emoji?: string };
          if (p.userId && p.userId !== meId && typeof p.emoji === 'string') store().addPoke(p.emoji.slice(0, 8), 'partner');
        })
        .on('presence', { event: 'sync' }, () => {
          const state = ch.presenceState();
          store().setPartnerOnline(Object.keys(state).some((k) => k !== meId));
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') void ch.track({ userId: meId, at: Date.now() });
        });
      bcast.current = ch;
    })();

    const onVisible = () => {
      if (document.visibilityState === 'visible') void refetch();
    };
    const onOnline = () => void refetch();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      if (debounce.current) clearTimeout(debounce.current);
      bcast.current = null;
      if (sb) {
        if (db) void sb.removeChannel(db);
        if (bc) void sb.removeChannel(bc);
      }
    };
  }, [matchId, meId, refetch, soon]);

  const send = useCallback((event: string, payload: Record<string, unknown>) => {
    const ch = bcast.current;
    if (!ch) return;
    void ch.send({ type: 'broadcast', event, payload }).catch(() => {});
  }, []);

  const sendProgress = useCallback(
    (roundId: string, pct: number) => {
      if (meId) send('progress', { userId: meId, roundId, pct });
    },
    [meId, send],
  );
  const sendReady = useCallback(
    (round: number) => {
      if (meId) send('ready', { userId: meId, round });
    },
    [meId, send],
  );
  const sendPoke = useCallback(
    (emoji: string) => {
      if (meId) send('poke', { userId: meId, emoji });
    },
    [meId, send],
  );

  return useMemo(() => ({ refetch, sendProgress, sendReady, sendPoke }), [refetch, sendProgress, sendReady, sendPoke]);
}
