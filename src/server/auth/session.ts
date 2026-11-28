import 'server-only';
import { createClient } from '@/lib/supabase/server';

export type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** The verified JWT claims we rely on (from supabase.auth.getClaims()). */
export interface AuthClaims {
  sub: string;
  email?: string;
  role?: string;
  app_metadata?: { role?: string; [k: string]: unknown };
  user_metadata?: Record<string, unknown>;
  [k: string]: unknown;
}

export interface AuthState {
  supabase: ServerSupabase;
  claims: AuthClaims | null;
  userId: string | null;
  isAdmin: boolean;
}

export function isAdminClaims(claims: AuthClaims | null | undefined): boolean {
  return claims?.app_metadata?.role === 'admin';
}

/**
 * Cookie-bound Supabase client + verified identity. Uses getClaims() (JWT verified, refreshes if
 * needed), never getSession().
 */
export async function getAuth(): Promise<AuthState> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = !error && data?.claims?.sub ? (data.claims as unknown as AuthClaims) : null;
  return {
    supabase,
    claims,
    userId: claims?.sub ?? null,
    isAdmin: isAdminClaims(claims),
  };
}
