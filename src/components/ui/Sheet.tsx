'use client';

import { AnimatePresence, animate, m, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useEffect, useId, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { dur, ease, spring } from '@/styles/motion';
import { cx } from './cx';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Prevent closing by drag/backdrop/Escape (e.g. while a request is in flight). */
  dismissible?: boolean;
  className?: string;
}

const CLOSE_DISTANCE = 110; // px
const noopSubscribe = () => () => {};
const CLOSE_VELOCITY = 0.55; // px/ms

/**
 * Bottom sheet (PLAN §2.0): drag handle, swipe down to close, spring.soft, page dims to 40%.
 * Drag is implemented with pointer events + a motion value so it works with LazyMotion(domAnimation).
 */
export function Sheet({ open, onClose, title, description, children, dismissible = true, className }: SheetProps) {
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <SheetPanel
          onClose={onClose}
          title={title}
          description={description}
          dismissible={dismissible}
          className={className}
        >
          {children}
        </SheetPanel>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function SheetPanel({ onClose, title, description, children, dismissible, className }: Omit<SheetProps, 'open'>) {
  const reduce = useReducedMotion();
  const panelRef = useRef<HTMLDivElement>(null);
  const dragY = useMotionValue(0);
  const backdropOpacity = useTransform(dragY, [0, 320], [1, 0.25]);
  const titleId = useId();
  const descId = useId();
  const drag = useRef<{ startY: number; lastY: number; lastT: number; v: number; id: number } | null>(null);

  // Focus, Escape and scroll lock.
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [dismissible, onClose]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (!dismissible || e.button !== 0) return;
    // Only start a drag from the handle area, or when the content is scrolled to the top.
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, button, a, [data-no-drag]')) return;
    const body = panelRef.current?.querySelector('[data-sheet-body]') as HTMLElement | null;
    const inHandle = !!target.closest('[data-sheet-handle]');
    if (!inHandle && body && body.scrollTop > 0) return;
    drag.current = { startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, v: 0, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.startY;
    // Rubber-band upward drags.
    dragY.set(dy >= 0 ? dy : dy / 6);
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.v = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
  };
  const endDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const dy = dragY.get();
    if (dy > CLOSE_DISTANCE || d.v > CLOSE_VELOCITY) {
      onClose();
    } else {
      animate(dragY, 0, spring.soft);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center" role="presentation">
      <m.div
        className="absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: dur.base, ease: ease.standard }}
        onClick={() => dismissible && onClose()}
        aria-hidden
      >
        <m.div className="absolute inset-0" style={{ backgroundColor: 'rgb(var(--scrim) / 0.4)', opacity: backdropOpacity }} />
      </m.div>
      <m.div
        className="relative w-full max-w-[480px]"
        initial={reduce ? { opacity: 0 } : { y: '100%' }}
        animate={reduce ? { opacity: 1 } : { y: 0 }}
        exit={reduce ? { opacity: 0 } : { y: '100%', transition: { duration: dur.base, ease: ease.exit } }}
        transition={reduce ? { duration: dur.base } : spring.soft}
      >
        <m.div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          aria-describedby={description ? descId : undefined}
          tabIndex={-1}
          style={{ y: dragY }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={cx(
            'relative mx-2 mb-2 flex max-h-[min(86dvh,760px)] flex-col overflow-hidden rounded-[var(--radius-sheet)] bg-surface shadow-lift outline-none',
            'border border-line/70',
            className,
          )}
        >
          <div data-sheet-handle className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-3 active:cursor-grabbing">
            <span className="h-1.5 w-10 rounded-full bg-line" />
          </div>
          {(title || description) && (
            <div data-sheet-handle className="shrink-0 touch-none px-6 pb-2 pt-2">
              {title && (
                <h2 id={titleId} className="text-[22px] leading-tight font-medium text-ink">
                  {title}
                </h2>
              )}
              {description && (
                <p id={descId} className="mt-1 text-[15px] text-muted">
                  {description}
                </p>
              )}
            </div>
          )}
          <div
            data-sheet-body
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-2"
            style={{ paddingBottom: 'max(20px, calc(env(safe-area-inset-bottom) + 8px))' }}
          >
            {children}
          </div>
        </m.div>
      </m.div>
    </div>
  );
}
