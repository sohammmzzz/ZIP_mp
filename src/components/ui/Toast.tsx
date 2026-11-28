'use client';

import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { dur, ease, spring } from '@/styles/motion';
import { cx } from './cx';

export interface ToastOptions {
  /** Stable id: showing a toast with an existing id replaces it. */
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  /** Leading emoji/icon node; wiggles once on entry (§3.3 #15). */
  leading?: ReactNode;
  action?: { label: string; onClick: () => void };
  /** ms; 0 = sticky until dismissed. Default 4000 (sticky when there is an action). */
  duration?: number;
  tone?: 'default' | 'you' | 'them' | 'ok';
}

interface ToastItem extends Required<Pick<ToastOptions, 'id'>>, Omit<ToastOptions, 'id'> {}

interface ToastApi {
  show: (opts: ToastOptions) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: string) => {
    const tm = timers.current.get(id);
    if (tm) clearTimeout(tm);
    timers.current.delete(id);
    setItems((xs) => xs.filter((x) => x.id !== id));
  }, []);

  const show = useCallback(
    (opts: ToastOptions) => {
      const id = opts.id ?? `t${++counter}`;
      const item: ToastItem = { ...opts, id };
      // Calm limit: at most 2 toasts at once.
      setItems((xs) => [...xs.filter((x) => x.id !== id), item].slice(-2));
      const duration = opts.duration ?? (opts.action ? 0 : 4000);
      const old = timers.current.get(id);
      if (old) clearTimeout(old);
      if (duration > 0) timers.current.set(id, setTimeout(() => dismiss(id), duration));
      return id;
    },
    [dismiss],
  );

  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <ToastViewport items={items} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  const reduce = useReducedMotion();
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[70] mx-auto flex w-full max-w-[480px] flex-col items-stretch gap-2 px-3"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + var(--tabbar-h, 0px) + 12px)' }}
      aria-live="polite"
      role="status"
    >
      <AnimatePresence initial={false}>
        {items.map((it) => (
          <m.div
            key={it.id}
            layout={false}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, transition: { duration: dur.base, ease: ease.exit } }}
            transition={reduce ? { duration: dur.base } : spring.soft}
            className={cx(
              'pointer-events-auto flex items-center gap-3 rounded-2xl border border-line/70 bg-surface px-4 py-3 shadow-lift',
            )}
          >
            {it.leading && (
              <m.span
                className="text-xl leading-none"
                initial={reduce ? false : { rotate: 0 }}
                animate={reduce ? undefined : { rotate: [0, -12, 10, -6, 0] }}
                transition={{ duration: dur.gentle * 1.6, delay: 0.15 }}
                aria-hidden
              >
                {it.leading}
              </m.span>
            )}
            {!it.leading && it.tone && it.tone !== 'default' && (
              <span
                className={cx(
                  'size-2 shrink-0 rounded-full',
                  it.tone === 'you' && 'bg-you',
                  it.tone === 'them' && 'bg-them',
                  it.tone === 'ok' && 'bg-ok',
                )}
                aria-hidden
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[15px] leading-snug text-ink">{it.title}</div>
              {it.description && <div className="mt-0.5 text-[13px] text-muted">{it.description}</div>}
            </div>
            {it.action ? (
              <button
                type="button"
                className="-my-1 -mr-1 h-11 shrink-0 rounded-full px-3 text-[15px] font-medium text-you-ink tap"
                onClick={() => {
                  it.action!.onClick();
                  onDismiss(it.id);
                }}
              >
                {it.action.label}
              </button>
            ) : (
              <button
                type="button"
                aria-label="dismiss"
                className="-my-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted tap"
                onClick={() => onDismiss(it.id)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                  <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
                </svg>
              </button>
            )}
          </m.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
