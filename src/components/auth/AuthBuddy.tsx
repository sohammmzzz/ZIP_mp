'use client';

import { m } from 'motion/react';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CanBuddy, type CanMood } from '@/components/brand/CanBuddy';

/**
 * The little can that peeks over the auth card. Forms report which field is focused, how long
 * its value is, and how things went; the can leans along the text you type, closes its eyes
 * politely on the password field, droops on an error and cheers on success.
 */
export type BuddyField = 'username' | 'displayName' | 'password' | null;
export type BuddyStatus = 'idle' | 'busy' | 'error' | 'success';

interface BuddyState {
  field: BuddyField;
  length: number;
  status: BuddyStatus;
  /** Viewport point the eyes gaze at: roughly the caret in the focused input. */
  gaze: { x: number; y: number } | null;
}

/** Caret-ish point inside the focused input (≈ 9px per character from its left edge). */
function caretPoint(length: number): { x: number; y: number } | null {
  if (typeof document === 'undefined') return null;
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement)) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(length * 9 + 6, Math.max(0, r.width - 8)), y: r.top + r.height / 2 };
}

interface BuddyApi {
  state: BuddyState;
  focus: (field: BuddyField, length?: number) => void;
  type: (length: number) => void;
  setStatus: (status: BuddyStatus) => void;
}

const Ctx = createContext<BuddyApi | null>(null);
const NOOP: BuddyApi = { state: { field: null, length: 0, status: 'idle', gaze: null }, focus: () => {}, type: () => {}, setStatus: () => {} };

export function AuthBuddyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BuddyState>({ field: null, length: 0, status: 'idle', gaze: null });
  const focus = useCallback((field: BuddyField, length = 0) => {
    const gaze = field ? caretPoint(length) : null;
    setState((s) => ({ ...s, field, length, gaze }));
  }, []);
  const type = useCallback(
    (length: number) => {
      const gaze = caretPoint(length);
      setState((s) => ({ ...s, length, gaze: s.field ? gaze : null, status: s.status === 'error' ? 'idle' : s.status }));
    },
    [],
  );
  const setStatus = useCallback((status: BuddyStatus) => setState((s) => ({ ...s, status })), []);
  const api = useMemo(() => ({ state, focus, type, setStatus }), [state, focus, type, setStatus]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/** Safe outside a provider (does nothing). */
export function useAuthBuddy(): BuddyApi {
  return useContext(Ctx) ?? NOOP;
}

/** Focus/blur/change handlers for one field, ready to spread onto an <Input>. */
export function useBuddyField(field: Exclude<BuddyField, null>, value: string) {
  const { focus } = useAuthBuddy();
  return {
    onFocus: () => focus(field, value.length),
    onBlurCapture: () => focus(null, 0),
  };
}

const SPRING = { type: 'spring', stiffness: 170, damping: 22 } as const;

/** Rendered by AuthShell, above the card's top edge (the card covers its bottom). */
export function PeekingCan() {
  const { state } = useAuthBuddy();
  const { field, length, status, gaze } = state;

  let mood: CanMood = 'idle';
  if (status === 'success') mood = 'cheer';
  else if (status === 'error') mood = 'sad';
  else if (status === 'busy') mood = 'thinking';
  else if (field === 'password') mood = 'sleepy';
  else if (field) mood = length > 0 ? 'happy' : 'idle';

  // Lean along the text as it's typed (≈ one character width per step), dip on the password.
  const typing = field === 'username' || field === 'displayName';
  const x = typing ? Math.min(length, 18) * 9 : field === 'password' ? 6 : 0;
  const y = field === 'password' ? 12 : status === 'success' ? -10 : status === 'error' ? 6 : field ? 0 : 4;
  const rotate = typing ? Math.min(length, 18) * 0.25 - 2 : status === 'error' ? -4 : 0;

  return (
    <m.div
      className="entry-peek"
      initial={false}
      animate={{ x, y, rotate }}
      transition={SPRING}
    >
      <CanBuddy
        who="you"
        size={86}
        mood={mood}
        look={field !== 'password'}
        lookAt={field && field !== 'password' ? gaze : null}
        facing={typing && length > 0 ? 'right' : 'left'}
        interactive
        label="your can"
      />
    </m.div>
  );
}
