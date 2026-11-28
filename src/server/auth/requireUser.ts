import 'server-only';
import { redirect } from 'next/navigation';
import { ApiError } from './errors';
import { getAuth, type AuthClaims, type ServerSupabase } from './session';

export interface PlayerContext {
  supabase: ServerSupabase;
  user: { id: string; claims: AuthClaims };
}

/**
 * For Server Components / Server Actions: a signed-in PLAYER (admins are not players), or
 * redirect to /login?next=…
 */
export async function requireUser(opts: { next?: string } = {}): Promise<PlayerContext> {
  const { supabase, claims, isAdmin } = await getAuth();
  if (!claims || isAdmin) {
    const next = opts.next && opts.next.startsWith('/') ? `?next=${encodeURIComponent(opts.next)}` : '';
    redirect(`/login${next}`);
  }
  return { supabase, user: { id: claims.sub, claims } };
}

/** For route handlers: a signed-in player, or throws ApiError(401/403). Pair with errorResponse(). */
export async function requireUserApi(): Promise<PlayerContext> {
  const { supabase, claims, isAdmin } = await getAuth();
  if (!claims) throw new ApiError(401, 'please log in', 'not_authenticated');
  if (isAdmin) throw new ApiError(403, 'admin accounts cannot play', 'admin_not_player');
  return { supabase, user: { id: claims.sub, claims } };
}

/** Signed-in player or null (no redirect / throw). */
export async function getUserOrNull(): Promise<PlayerContext | null> {
  const { supabase, claims, isAdmin } = await getAuth();
  if (!claims || isAdmin) return null;
  return { supabase, user: { id: claims.sub, claims } };
}
