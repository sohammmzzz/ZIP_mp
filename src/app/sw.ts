/// <reference lib="webworker" />
/**
 * tincan service worker (Serwist, bundled by @serwist/turbopack via src/app/serwist/[path]/route.ts).
 * Caching rules: PLAN §8.6.
 *  - precache: app shell, /_next/static, fonts, icons, /offline (versioned)
 *  - navigations: NetworkFirst (3s) → cached page for /home, /games/path, /games/path/solo → /offline
 *  - NetworkOnly, never cached: /api/*, /admin/**, auth, Supabase (REST/Auth/Realtime), POST
 *  - never cache responses with Set-Cookie, Cache-Control private/no-store, or requests with Authorization
 */
import type { PrecacheEntry, RouteMatchCallbackOptions, SerwistGlobalConfig, SerwistPlugin } from 'serwist';
import { CacheFirst, ExpirationPlugin, NetworkFirst, NetworkOnly, Serwist, StaleWhileRevalidate } from 'serwist';

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

/** Refuses to store anything private. */
const privateGuard: SerwistPlugin = {
  cacheWillUpdate: async ({ request, response }) => {
    if (!response || response.status !== 200 || response.type === 'opaque') return null;
    if (request.headers.has('authorization')) return null;
    if (response.headers.has('set-cookie')) return null;
    const cc = (response.headers.get('cache-control') || '').toLowerCase();
    if (cc.includes('no-store') || cc.includes('private')) return null;
    return response;
  },
};

const NEVER_CACHE_PATHS = /^\/(api|admin|auth|serwist)(\/|$)/;
const SHELL_PATHS = /^\/(home|games\/path(\/solo)?)\/?$/;

const isSupabase = ({ url }: RouteMatchCallbackOptions) =>
  /\.supabase\.(co|in|net)$/.test(url.hostname) || url.pathname.startsWith('/realtime/') || url.pathname.startsWith('/auth/v1/');

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: false, // update toast → SKIP_WAITING message (handled by Serwist)
  clientsClaim: true,
  navigationPreload: true,
  disableDevLogs: true,
  runtimeCaching: [
    // 1. Never cached.
    { matcher: ({ request }) => request.method !== 'GET', handler: new NetworkOnly() },
    { matcher: ({ url, sameOrigin }) => sameOrigin && NEVER_CACHE_PATHS.test(url.pathname), handler: new NetworkOnly() },
    { matcher: isSupabase, handler: new NetworkOnly() },
    { matcher: ({ request }) => request.headers.has('authorization'), handler: new NetworkOnly() },

    // 2. Static assets.
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/_next/static/'),
      handler: new CacheFirst({
        cacheName: 'next-static',
        plugins: [privateGuard, new ExpirationPlugin({ maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 365 })],
      }),
    },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && /^\/(icons|splash)\//.test(url.pathname),
      handler: new CacheFirst({ cacheName: 'icons', plugins: [privateGuard, new ExpirationPlugin({ maxEntries: 40 })] }),
    },
    {
      matcher: /\.(?:woff2?|ttf|otf)$/i,
      handler: new CacheFirst({ cacheName: 'fonts', plugins: [privateGuard, new ExpirationPlugin({ maxEntries: 12 })] }),
    },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && /\.(?:png|svg|ico|webp|jpg|jpeg)$/i.test(url.pathname),
      handler: new StaleWhileRevalidate({
        cacheName: 'images',
        plugins: [privateGuard, new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30 })],
      }),
    },
    {
      matcher: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/manifest.webmanifest',
      handler: new StaleWhileRevalidate({ cacheName: 'manifest', plugins: [privateGuard] }),
    },

    // 3. Navigations: shell pages keep a cached copy; everything else goes network → /offline.
    {
      matcher: ({ request, url, sameOrigin }) => sameOrigin && request.mode === 'navigate' && SHELL_PATHS.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'shell-pages',
        networkTimeoutSeconds: 3,
        plugins: [privateGuard, new ExpirationPlugin({ maxEntries: 8, maxAgeSeconds: 60 * 60 * 24 * 14 })],
      }),
    },
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === 'navigate',
      handler: new NetworkOnly({ networkTimeoutSeconds: 8 }),
    },

    // 4. RSC payloads for the shell pages (soft navigation offline).
    {
      matcher: ({ request, url, sameOrigin }) => sameOrigin && request.headers.get('RSC') === '1' && SHELL_PATHS.test(url.pathname),
      handler: new NetworkFirst({
        cacheName: 'shell-rsc',
        networkTimeoutSeconds: 3,
        plugins: [privateGuard, new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 60 * 60 * 24 * 14 })],
      }),
    },

    // 5. Anything else: network only.
    { matcher: () => true, handler: new NetworkOnly() },
  ],
  fallbacks: {
    entries: [
      {
        url: '/offline',
        matcher: ({ request }) => request.destination === 'document',
      },
    ],
  },
});

serwist.addEventListeners();
