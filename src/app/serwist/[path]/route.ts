/**
 * Serves the bundled service worker at /serwist/sw.js (+ its sourcemap) via @serwist/turbopack.
 *
 * Cache Components is on, so route segment configs (`dynamic`, `dynamicParams`, `revalidate`)
 * must NOT be exported; `generateStaticParams` prerenders sw.js / sw.js.map at build time.
 */
import { spawnSync } from 'node:child_process';
import { createSerwistRoute } from '@serwist/turbopack';

function revision(): string {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA;
  try {
    const r = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim();
  } catch {
    /* no git */
  }
  return `${process.env.npm_package_version ?? '0'}-${Date.now().toString(36)}`;
}

const route = createSerwistRoute({
  swSrc: 'src/app/sw.ts',
  additionalPrecacheEntries: [{ url: '/offline', revision: revision() }],
  // Don't precache the iOS splash images (large, device-specific) or this route's own output.
  globIgnores: ['public/splash/**'],
});

export const { generateStaticParams, GET } = route;
