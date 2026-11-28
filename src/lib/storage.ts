/**
 * Browser storage helpers (PLAN §8.5). Every access is wrapped in try/catch so the app keeps
 * working when storage is blocked (private mode, disabled cookies, SSR).
 *
 * Keys are namespaced `tincan:*`. Values are JSON.
 */

type Area = 'local' | 'session';

function area(kind: Area): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

function makeStore(kind: Area) {
  return {
    get<T>(key: string, fallback: T): T {
      try {
        const raw = area(kind)?.getItem(key);
        if (raw == null) return fallback;
        return JSON.parse(raw) as T;
      } catch {
        return fallback;
      }
    },
    set<T>(key: string, value: T): boolean {
      try {
        const s = area(kind);
        if (!s) return false;
        s.setItem(key, JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key: string): void {
      try {
        area(kind)?.removeItem(key);
      } catch {
        /* ignore */
      }
    },
  };
}

export const local = makeStore('local');
export const session = makeStore('session');

/** All storage keys used by the UI layer, in one place. */
export const KEYS = {
  prefs: 'tincan:prefs',
  launchSeen: 'tincan:launch:seen',
  launchLast: 'tincan:launch:last',
  installSnoozeUntil: 'tincan:pwa:install-snooze',
  installEligible: 'tincan:pwa:install-eligible',
  installed: 'tincan:pwa:installed',
  joinCode: 'tincan:join:code',
  soloBests: 'tincan:path:solo:bests',
  seenLevels: 'tincan:path:seen',
  tutorialSeen: 'tincan:path:tutorial',
  /** sessionStorage: in-progress board for a match round, see `matchKey`. */
  match: (id: string) => `tincan:path:match:${id}`,
  /** sessionStorage: in-progress solo board. */
  solo: (levelId: string) => `tincan:path:solo:${levelId}`,
} as const;

export type ThemePref = 'system' | 'light' | 'dark';

export interface Prefs {
  theme: ThemePref;
  sound: boolean;
  haptics: boolean;
}

export const DEFAULT_PREFS: Prefs = { theme: 'system', sound: false, haptics: true };

export function getPrefs(): Prefs {
  return { ...DEFAULT_PREFS, ...local.get<Partial<Prefs>>(KEYS.prefs, {}) };
}

export function setPrefs(patch: Partial<Prefs>): Prefs {
  const next = { ...getPrefs(), ...patch };
  local.set(KEYS.prefs, next);
  if (patch.theme && typeof document !== 'undefined') {
    const root = document.documentElement;
    if (next.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', next.theme);
  }
  return next;
}
