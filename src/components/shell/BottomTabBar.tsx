'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { m, useAnimate, useMotionValue, useSpring, useTransform, useVelocity } from 'motion/react';
import { useEffect } from 'react';
import { useCalm } from '@/components/providers/useCalm';
import { haptic } from '@/lib/haptics';
import { spring } from '@/styles/motion';
import { cx } from '@/components/ui/cx';
import { Icon, type IconName } from '@/components/ui/Icon';

export interface TabDef {
  href: string;
  label: string;
  icon: IconName;
  /** Path prefixes that mark this tab active. */
  match: string[];
}

export const DEFAULT_TABS: TabDef[] = [
  { href: '/home', label: 'home', icon: 'home', match: ['/home'] },
  { href: '/games/path', label: 'play', icon: 'play', match: ['/games'] },
  { href: '/us', label: 'us', icon: 'heart', match: ['/us', '/history', '/settings'] },
];

/** Screens where the bar steps aside (PLAN §2.0: hidden during a match; onboarding is a focused flow). */
export const TABBAR_HIDDEN_ON = ['/games/path/match', '/onboarding', '/admin'];

export const TABBAR_HEIGHT = 64;

/**
 * Bottom tab bar: home · play · us. Publishes its height as `--tabbar-h` so toasts sit above it.
 * Don't render it inside a match or on admin pages (PLAN §2.0).
 *
 * A faint latte string runs across the top of the frosted bar; the active tab is marked by a
 * little blush heart-knot that slides along it on a spring. The string dips under the knot and
 * swings a touch more while it moves.
 */
export function BottomTabBar({ tabs = DEFAULT_TABS, hiddenOn = TABBAR_HIDDEN_ON }: { tabs?: TabDef[]; hiddenOn?: string[] }) {
  const pathname = usePathname() ?? '';
  const activeIdx = tabs.findIndex((t) => t.match.some((p) => pathname === p || pathname.startsWith(p + '/')));
  const hidden = hiddenOn.some((p) => pathname === p || pathname.startsWith(p + '/'));

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--tabbar-h', hidden ? '0px' : `${TABBAR_HEIGHT}px`);
    return () => {
      root.style.setProperty('--tabbar-h', '0px');
    };
  }, [hidden]);

  if (hidden) return null;

  return (
    <>
      {/* spacer so content never hides under the bar */}
      <div aria-hidden style={{ height: `calc(${TABBAR_HEIGHT}px + env(safe-area-inset-bottom))` }} />
      <nav aria-label="main" className="tabbar fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[480px] pb-safe">
        <KnotString n={tabs.length} index={activeIdx} />
        <ul className="relative grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0,1fr))`, height: TABBAR_HEIGHT }}>
          {tabs.map((tab, i) => (
            <TabItem key={tab.href} tab={tab} active={i === activeIdx} />
          ))}
        </ul>
      </nav>
    </>
  );
}

function TabItem({ tab, active }: { tab: TabDef; active: boolean }) {
  const [scope, animate] = useAnimate<HTMLSpanElement>();
  const calm = useCalm();

  const bounce = () => {
    if (calm || !scope.current) return;
    animate(
      scope.current,
      { scale: [1, 0.8, 1.14, 0.97, 1], rotate: [0, -7, 5, -2, 0] },
      { duration: 0.5, ease: [0.32, 0.72, 0, 1] },
    );
  };

  return (
    <li className="relative">
      <Link
        href={tab.href}
        aria-current={active ? 'page' : undefined}
        onPointerDown={() => haptic('press')}
        onClick={bounce}
        className={cx(
          'flex h-full flex-col items-center justify-center gap-1 pt-2 text-[12px] tracking-[0.01em] tap no-select transition-colors duration-200',
          active ? 'text-ink' : 'text-muted',
        )}
      >
        <m.span
          animate={{ y: active ? -1 : 0 }}
          transition={spring.soft}
          className="relative flex size-8 items-center justify-center"
        >
          <span ref={scope} className="flex items-center justify-center">
            <Icon name={tab.icon} size={23} filled={active && tab.icon !== 'home'} strokeWidth={active ? 1.9 : 1.75} />
          </span>
        </m.span>
        <span className={cx('leading-none', active && 'font-medium')}>{tab.label}</span>
      </Link>
    </li>
  );
}

/**
 * The string + heart knot. One spring-driven motion value for the knot position (in tab units);
 * the string's dip and the knot's tilt are derived from it and its velocity. No re-render per frame.
 */
function KnotString({ n, index }: { n: number; index: number }) {
  const calm = useCalm();
  const visible = index >= 0;
  const target = useMotionValue(Math.max(0, index));
  const pos = useSpring(target, calm ? { stiffness: 1000, damping: 100 } : spring.follow);
  const vel = useVelocity(pos);

  useEffect(() => {
    if (index < 0) return;
    if (calm) pos.jump(index);
    else target.set(index);
  }, [index, calm, pos, target]);

  // Knot centre in % of the bar width.
  const cx100 = useTransform(pos, (p) => ((p + 0.5) / n) * 100);
  // A full-width carrier translated by c% of its own width = c% of the bar (transform only, no layout).
  const x = useTransform(cx100, (c) => `${c}%`);
  const tilt = useTransform(vel, (v) => Math.max(-14, Math.min(14, -v * 6)));
  // The string: flat ends, a soft dip under the knot that deepens while it travels.
  const d = useTransform([cx100, vel], ([c, v]: number[]) => {
    const dip = 4 + Math.min(3, Math.abs(v) * 1.6);
    const w = 16;
    return `M0 2 C ${c - w} 2 ${c - w / 2.4} ${dip} ${c} ${dip} C ${c + w / 2.4} ${dip} ${c + w} 2 100 2`;
  });

  return (
    <div aria-hidden className="tabbar-string">
      <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        <m.path
          d={visible ? d : 'M0 2 L100 2'}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.5}
          strokeWidth={1.25}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {visible && (
        <m.span className="pointer-events-none absolute inset-x-0 top-0 block" style={{ x }}>
          <m.span className="absolute left-0 top-0 -ml-[7px] block" style={{ rotate: tilt, y: 1 }}>
          <svg width="14" height="13" viewBox="0 0 14 13" className="block text-you drop-shadow-[0_1px_1px_rgb(120_70_80/0.25)]">
            <path
              d="M7 12.2C3.4 9.6 1 7.4 1 4.6 1 2.6 2.5 1.2 4.3 1.2c1.2 0 2.1.6 2.7 1.5.6-.9 1.5-1.5 2.7-1.5C11.5 1.2 13 2.6 13 4.6c0 2.8-2.4 5-6 7.6Z"
              fill="currentColor"
            />
            <path d="M4.2 3.4c-.8.2-1.3.8-1.4 1.6" stroke="white" strokeOpacity=".55" strokeWidth="1" strokeLinecap="round" fill="none" />
          </svg>
          </m.span>
        </m.span>
      )}
    </div>
  );
}
