import 'server-only';
import { redirect } from 'next/navigation';
import { ApiError } from './errors';
import { getAuth, type AuthClaims, type ServerSupabase } from './session';

export interface AdminContext {
  supabase: ServerSupabase;
  admin: { id: string; claims: AuthClaims };
}

/**
 * For every admin page and Server Action: an admin (app_metadata.role = 'admin'), or redirect to
 * /admin/login. The returned client acts as the admin (RLS is_admin() policies apply); use
 * createAdminClient() for service-role writes.
 */
export async function requireAdmin(): Promise<AdminContext> {
  const { supabase, claims, isAdmin } = await getAuth();
  if (!claims || !isAdmin) redirect('/admin/login');
  return { supabase, admin: { id: claims.sub, claims } };
}

/** For route handlers: an admin, or throws ApiError(401/403). */
export async function requireAdminApi(): Promise<AdminContext> {
  const { supabase, claims, isAdmin } = await getAuth();
  if (!claims) throw new ApiError(401, 'please log in', 'not_authenticated');
  if (!isAdmin) throw new ApiError(403, 'admins only', 'not_admin');
  return { supabase, admin: { id: claims.sub, claims } };
}
