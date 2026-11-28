'use client';
/**
 * Zustand store for the open match (PLAN §8.1, §8.5). Holds the server snapshot (updated only via
 * `dispatch(MatchEvent)` → reduceMatch) plus short-lived realtime signals (partner progress,
 * presence, pokes). The snapshot is mirrored to sessionStorage so a refresh renders instantly,
 * and cleared when the match ends.
 */
import { create } from 'zustand';
import { KEYS, session } from '@/lib/storage';
import { reduceMatch, type MatchEvent } from './matchMachine';
import type { MatchSnapshot } from './types';

export interface Poke {
  id: number;
  emoji: string;
  from: 'me' | 'partner';
}

export interface MatchState {
  matchId: string | null;
  snap: MatchSnapshot | null;
  error: { message: string; status: number; code?: string } | null;
  partnerProgress: { roundId: string; pct: number; at: number } | null;
  partnerOnline: boolean;
  pokes: Poke[];
  /** realtime connection state of the db channel */
  live: boolean;

  open: (matchId: string) => void;
  dispatch: (ev: MatchEvent) => void;
  setError: (e: MatchState['error']) => void;
  setPartnerProgress: (roundId: string, pct: number) => void;
  setPartnerOnline: (online: boolean) => void;
  setLive: (live: boolean) => void;
  addPoke: (emoji: string, from: Poke['from']) => void;
  close: () => void;
}

/** sessionStorage keys for a match: the board (useBoardState persistKey) and the snapshot. */
export const matchKeys = {
  board: (id: string) => KEYS.match(id),
  snap: (id: string) => `${KEYS.match(id)}:snap`,
};

const ENDED = new Set(['completed', 'declined', 'expired', 'cancelled', 'abandoned']);

export function clearMatchStorage(id: string) {
  session.remove(matchKeys.board(id));
  session.remove(matchKeys.snap(id));
}

let pokeSeq = 0;

export const useMatchStore = create<MatchState>((set, get) => ({
  matchId: null,
  snap: null,
  error: null,
  partnerProgress: null,
  partnerOnline: false,
  pokes: [],
  live: false,

  open: (matchId) => {
    if (get().matchId === matchId) return;
    const cached = session.get<MatchSnapshot | null>(matchKeys.snap(matchId), null);
    set({
      matchId,
      snap: cached && cached.match?.id === matchId ? cached : null,
      error: null,
      partnerProgress: null,
      partnerOnline: false,
      pokes: [],
      live: false,
    });
  },

  dispatch: (ev) => {
    const { snap, matchId } = get();
    const next = reduceMatch(snap, ev);
    if (next === snap) return;
    set({ snap: next, error: ev.type === 'snapshot' ? null : get().error });
    if (next && matchId && next.match.id === matchId) {
      if (ENDED.has(next.match.status)) clearMatchStorage(matchId);
      else session.set(matchKeys.snap(matchId), next);
    }
  },

  setError: (error) => set({ error }),
  setPartnerProgress: (roundId, pct) => set({ partnerProgress: { roundId, pct, at: Date.now() } }),
  setPartnerOnline: (partnerOnline) => {
    if (get().partnerOnline !== partnerOnline) set({ partnerOnline });
  },
  setLive: (live) => {
    if (get().live !== live) set({ live });
  },
  addPoke: (emoji, from) => {
    const id = ++pokeSeq;
    set((s) => ({ pokes: [...s.pokes, { id, emoji, from }].slice(-3) }));
    setTimeout(() => set((s) => ({ pokes: s.pokes.filter((p) => p.id !== id) })), 1600);
  },
  close: () => set({ matchId: null, snap: null, error: null, partnerProgress: null, partnerOnline: false, pokes: [], live: false }),
}));
