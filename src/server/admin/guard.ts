import 'server-only';
import { connection } from 'next/server';
import { requireAdmin, type AdminContext } from '@/server/auth/requireAdmin';

/**
 * requireAdmin() for admin pages under Cache Components: `connection()` first marks the render as
 * request-time, so the Supabase client's clock reads (Date.now) aren't flagged during prerender.
 */
export async function requireAdminPage(): Promise<AdminContext> {
  await connection();
  return requireAdmin();
}
