'use client';

/**
 * Partner presence (PLAN §8.3, §3.3 #13).
 *
 * - Supabase Realtime **Presence** on the private channel `couple:{partnershipId}`
 *   (`{ private: true, presence: { key: userId } }`; RLS on realtime.messages lets only the two
 *   members join). Each tab tracks `{ status, at }` where status is:
 *     playing (a game screen called `usePresenceActivity('playing')`) · online (tab visible) ·
 *     away (tab hidden). No presence at all = offline.
 * - `profiles.last_seen_at` is bumped every 60s while visible (and once when the tab hides) via
 *   `POST /api/profile/heartbeat`, so "last seen 12m ago" works when the partner isn't connected.
 * - State lives in a tiny module store, so `usePartnerPresence()` works anywhere under the app and
 *   the channel survives client navigations between layouts (teardown is delayed ~2.5s and reused).
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { useToast } from '@/components/ui/Toast';
import { bestStatus, type PresenceStatus } from '@/components/portal/lib/time';

export type { PresenceStatus };

export interface PartnerPresence {
  status: PresenceStatus;
  /** ISO time; "now-ish" while they are connected. */
  lastSeenAt: string | null;
}

interface StoreState {
  partner: PartnerPresence;
  /** true once the first presence sync arrived */
  synced: boolean;
  /** channel is joined */
  connected: boolean;
}

const OFFLINE: PartnerPresence = { status: 'offline', lastSeenAt: null };
let state: StoreState = { partner: OFFLINE, synced: false, connected: false };
const listeners = new Set<() => void>();

function setState(patch: Partial<StoreState>) {
  const next = { ...state, ...patch };
  if (
    next.partner.status === state.partner.status &&
    next.partner.lastSeenAt === state.partner.lastSeenAt &&
    next.synced === state.synced &&
    next.connected === state.connected
  )
    return;
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const SERVER_SNAPSHOT: StoreState = { partner: OFFLINE, synced: false, connected: false };

/** `{ status, lastSeenAt }` of your person (offline + last seen from the profile until presence syncs). */
export function usePartnerPresence(): PartnerPresence & { synced: boolean; connected: boolean } {
  const s = useSyncExternalStore(subscribe, () => state, () => SERVER_SNAPSHOT);
  return { ...s.partner, synced: s.synced, connected: s.connected };
}

/* ───────────────────────── self activity ───────────────────────── */

let playingCount = 0;
const activityListeners = new Set<() => void>();

/** Mark this screen as "playing" while mounted (game boards, races). */
export function usePresenceActivity(activity: 'playing' | null = 'playing') {
  useEffect(() => {
    if (activity !== 'playing') return;
    playingCount++;
    activityListeners.forEach((l) => l());
    return () => {
      playingCount = Math.max(0, playingCount - 1);
      activityListeners.forEach((l) => l());
    };
  }, [activity]);
}

function selfStatus(): PresenceStatus {
  if (typeof document !== 'undefined' && document.hidden) return 'away';
  return playingCount > 0 ? 'playing' : 'online';
}

/* ───────────────────────── heartbeat ───────────────────────── */

const HEARTBEAT_MS = 60_000;
let lastBeat = 0;

function heartbeat(force = false) {
  const now = Date.now();
  if (!force && now - lastBeat < HEARTBEAT_MS - 5_000) return;
  lastBeat = now;
  try {
    void fetch('/api/profile/heartbeat', { method: 'POST', keepalive: true, credentials: 'same-origin' }).catch(() => {});
  } catch {
    /* offline */
  }
}

/* ───────────────────────── channel session (module singleton) ───────────────────────── */

interface Session {
  key: string;
  userId: string;
  partnerId: string;
  channel: RealtimeChannel | null;
  refs: number;
  teardown: ReturnType<typeof setTimeout> | null;
  retry: ReturnType<typeof setTimeout> | null;
  retries: number;
  dead: boolean;
}

let session: Session | null = null;

function recompute(s: Session) {
  const ch = s.channel;
  if (!ch) return;
  const ps = ch.presenceState<{ status?: string; at?: number }>();
  const metas = ps[s.partnerId] ?? [];
  const status = bestStatus(metas.map((m) => m.status));
  if (status !== 'offline') {
    setState({ partner: { status, lastSeenAt: new Date().toISOString() }, synced: true });
  } else {
    // keep whatever last seen we had
    setState({ partner: { status: 'offline', lastSeenAt: state.partner.lastSeenAt }, synced: true });
  }
}

function track(s: Session) {
  if (!s.channel || !state.connected) return;
  void s.channel.track({ status: selfStatus(), at: Date.now() }).catch(() => {});
}

async function join(s: Session, pid: string) {
  if (s.dead) return;
  const supabase = createClient();
  try {
    // make sure realtime carries the user's JWT (private channel authorization)
    await supabase.realtime.setAuth();
  } catch {
    /* fall through; subscribe will fail and retry */
  }
  if (s.dead) return;
  const ch = supabase.channel(`couple:${pid}`, { config: { private: true, presence: { key: s.userId } } });
  s.channel = ch;
  ch.on('presence', { event: 'sync' }, () => recompute(s))
    .on('presence', { event: 'leave' }, ({ key }: { key?: string }) => {
      if (key === s.partnerId) {
        setState({ partner: { ...state.partner, lastSeenAt: new Date().toISOString() } });
        recompute(s);
      }
    })
    .subscribe((status: string) => {
      if (s.dead) return;
      if (status === 'SUBSCRIBED') {
        s.retries = 0;
        setState({ connected: true });
        track(s);
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        setState({ connected: false });
        if (status !== 'CLOSED') scheduleRetry(s, pid);
      }
    });
}

function scheduleRetry(s: Session, pid: string) {
  if (s.dead || s.retry) return;
  const delay = Math.min(30_000, 2_000 * 2 ** s.retries++);
  s.retry = setTimeout(async () => {
    s.retry = null;
    if (s.dead) return;
    const old = s.channel;
    s.channel = null;
    if (old) await createClient().removeChannel(old).catch(() => {});
    void join(s, pid);
  }, delay);
}

function destroy(s: Session) {
  s.dead = true;
  if (s.retry) clearTimeout(s.retry);
  const ch = s.channel;
  s.channel = null;
  if (ch) void createClient().removeChannel(ch).catch(() => {});
  if (session === s) session = null;
  setState({ connected: false, synced: false });
}

function acquire(userId: string, pid: string, partnerId: string): Session {
  const key = `${pid}:${userId}:${partnerId}`;
  if (session && session.key === key && !session.dead) {
    if (session.teardown) clearTimeout(session.teardown);
    session.teardown = null;
    session.refs++;
    return session;
  }
  if (session) destroy(session);
  const s: Session = { key, userId, partnerId, channel: null, refs: 1, teardown: null, retry: null, retries: 0, dead: false };
  session = s;
  void join(s, pid);
  return s;
}

function release(s: Session) {
  s.refs--;
  if (s.refs > 0) return;
  s.teardown = setTimeout(() => destroy(s), 2_500);
}

/* ───────────────────────── provider ───────────────────────── */

export interface PresenceProviderProps {
  userId: string;
  partnershipId: string | null;
  partner: { id: string; displayName: string; emoji?: string | null; lastSeenAt?: string | null } | null;
  /** Show the one-time "Arya is here" toast when your person arrives. Default true. */
  announce?: boolean;
}

const ANNOUNCE_GAP_MS = 10 * 60_000;
let lastAnnounce = 0;

/**
 * Mount once per layout (renders nothing). Joins the couple channel, tracks this tab's status,
 * runs the heartbeat, and (optionally) toasts when your person comes online.
 */
export function PresenceProvider({ userId, partnershipId, partner, announce = true }: PresenceProviderProps) {
  const toast = useToast();
  const partnerId = partner?.id ?? null;
  const partnerName = partner?.displayName ?? 'your person';
  const partnerEmoji = partner?.emoji ?? null;
  const initialSeen = partner?.lastSeenAt ?? null;
  const nameRef = useRef({ partnerName, partnerEmoji });
  useEffect(() => {
    nameRef.current = { partnerName, partnerEmoji };
  }, [partnerName, partnerEmoji]);

  // seed last seen from the profile (only if we have nothing fresher)
  useEffect(() => {
    if (!partnerId) {
      setState({ partner: OFFLINE, synced: false });
      return;
    }
    const cur = state.partner.lastSeenAt;
    if (!cur || (initialSeen && Date.parse(initialSeen) > Date.parse(cur))) {
      setState({ partner: { ...state.partner, lastSeenAt: initialSeen } });
    }
  }, [partnerId, initialSeen]);

  // channel + self tracking
  useEffect(() => {
    if (!partnershipId || !partnerId) return;
    const s = acquire(userId, partnershipId, partnerId);
    const retrack = () => track(s);
    const onVis = () => {
      retrack();
      if (document.hidden) heartbeat(true);
      else {
        heartbeat();
        // a phone waking up: the socket may be stale
        if (!state.connected) scheduleRetry(s, partnershipId);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', retrack);
    activityListeners.add(retrack);
    retrack();
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', retrack);
      activityListeners.delete(retrack);
      release(s);
    };
  }, [userId, partnershipId, partnerId]);

  // heartbeat (also for unpaired players, so last_seen_at stays honest)
  useEffect(() => {
    heartbeat();
    const id = setInterval(() => {
      if (!document.hidden) heartbeat(true);
    }, HEARTBEAT_MS);
    return () => clearInterval(id);
  }, [userId]);

  // "Arya is here" (once per arrival, at most every 10 minutes, never for the initial sync)
  useEffect(() => {
    if (!announce || !partnerId) return;
    let prev = state.partner.status;
    let armedAt = 0;
    const unsub = subscribe(() => {
      const st = state.partner.status;
      if (!state.synced) {
        prev = st;
        return;
      }
      if (!armedAt) {
        armedAt = Date.now();
        prev = st;
        return;
      }
      const arrived = (prev === 'offline' || prev === 'away') && (st === 'online' || st === 'playing');
      const wasOffline = prev === 'offline';
      prev = st;
      if (arrived && wasOffline && Date.now() - armedAt > 1500 && Date.now() - lastAnnounce > ANNOUNCE_GAP_MS) {
        lastAnnounce = Date.now();
        const { partnerName: n, partnerEmoji: e } = nameRef.current;
        toast.show({ id: 'partner-here', title: `${n} is here`, leading: e ?? '👋', tone: 'them', duration: 3500 });
      }
    });
    return () => {
      unsub();
    };
  }, [announce, partnerId, toast]);

  return null;
}
