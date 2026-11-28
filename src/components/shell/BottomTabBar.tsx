'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { m } from 'motion/react';
import { useEffect } from 'react';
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
  { href: '/home', label: 'Home', icon: 'home', match: ['/home'] },
  { href: '/games/path', label: 'Play', icon: 'play', match: ['/games'] },
  { href: '/us', label: 'Us', icon: 'heart', match: ['/us', '/history', '/settings'] },
];

/** Screens where the bar steps aside (PLAN §2.0: hidden during a match; onboarding is a focused flow). */
export const TABBAR_HIDDEN_ON = ['/games/path/match', '/onboarding', '/admin'];

export const TABBAR_HEIGHT = 64;

/**
 * Bottom tab bar: Home · Play · Us. Publishes its height as `--tabbar-h` so toasts sit above it.
 * Don't render it inside a match or on admin pages (PLAN §2.0).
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
      <nav
        aria-label="main"
        className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[480px] border-t border-line/70 bg-bg/92 backdrop-blur-md pb-safe"
      >
        <ul className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0,1fr))`, height: TABBAR_HEIGHT }}>
          {tabs.map((tab, i) => {
            const active = i === activeIdx;
            return (
              <li key={tab.href} className="relative">
                <Link
                  href={tab.href}
                  aria-current={active ? 'page' : undefined}
                  className={cx(
                    'flex h-full flex-col items-center justify-center gap-0.5 text-[12px] tap transition-colors duration-150',
                    active ? 'text-ink' : 'text-muted',
                  )}
                >
                  <m.span
                    animate={{ y: active ? -1 : 0, scale: active ? 1.04 : 1 }}
                    transition={spring.snappy}
                    className="relative flex items-center justify-center"
                  >
                    <Icon name={tab.icon} size={23} filled={active && tab.icon !== 'home'} strokeWidth={active ? 1.9 : 1.75} />
                  </m.span>
                  <span className={cx(active && 'font-medium')}>{tab.label}</span>
                  {active && (
                    <m.span
                      aria-hidden
                      className="absolute top-1.5 h-1 w-1 rounded-full bg-you"
                      initial={{ opacity: 0, scale: 0.4 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={spring.pop}
                    />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
