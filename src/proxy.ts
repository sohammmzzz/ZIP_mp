import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next 16 Proxy (replaces middleware). Lives in src/ next to app/.
 * 1. Refreshes the Supabase session cookies on every matched request (@supabase/ssr pattern).
 * 2. Optimistic route guards (pages still call requireUser()/requireAdmin() on the server):
 *    - player pages → /login?next=…
 *    - /admin/** (except /admin/login) → /admin/login unless app_metadata.role = 'admin'
 *    - logged-in players on /login or /signup → /home (or a safe ?next=)
 */

const PLAYER_PREFIXES = ['/home', '/onboarding', '/history', '/settings', '/games/path/new', '/games/path/match'];

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function safeNext(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  return raw;
}

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Do not run code between createServerClient and getClaims(): it refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as { sub?: string; app_metadata?: { role?: string } } | undefined;
  const signedIn = Boolean(claims?.sub);
  const isAdmin = signedIn && claims?.app_metadata?.role === 'admin';
  const isPlayer = signedIn && !isAdmin;

  const { pathname, search } = request.nextUrl;

  // API routes: refresh only, never redirect.
  if (pathname.startsWith('/api/')) return response;

  const redirectTo = (target: string) => {
    const dest = new URL(target, request.url);
    const res = NextResponse.redirect(dest);
    // keep any refreshed auth cookies
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  // admin area
  if (matchesPrefix(pathname, '/admin')) {
    if (matchesPrefix(pathname, '/admin/login')) {
      return isAdmin ? redirectTo('/admin') : response;
    }
    if (!isAdmin) return redirectTo(`/admin/login?next=${encodeURIComponent(pathname + search)}`);
    return response;
  }

  // player-only pages
  if (PLAYER_PREFIXES.some((p) => matchesPrefix(pathname, p))) {
    if (!isPlayer) return redirectTo(`/login?next=${encodeURIComponent(pathname + search)}`);
    return response;
  }

  // auth pages for already-logged-in players
  if (isPlayer && (matchesPrefix(pathname, '/login') || matchesPrefix(pathname, '/signup'))) {
    return redirectTo(safeNext(request.nextUrl.searchParams.get('next')) ?? '/home');
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Everything except: Next internals, static files, PWA assets (service worker, serwist,
     * manifest, icons) and /api/internal/* (scheduler; authenticated by CRON_SECRET).
     */
    '/((?!_next/static|_next/image|api/internal/|serwist/|sw\\.js|swe-worker|manifest\\.webmanifest|manifest\\.json|favicon\\.ico|icon|apple-icon|icons/|robots\\.txt|sitemap\\.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|txt|xml|js|css|map|woff2?|ttf|json|webmanifest)$).*)',
  ],
};
