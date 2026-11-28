import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';

let _admin: ReturnType<typeof createSupabaseClient> | null = null;

/**
 * Service-role client: bypasses RLS. SERVER ONLY. Use for levels, scheduler, admin and
 * authoritative match writes. Never import from client components.
 */
export function createAdminClient() {
  if (_admin) return _admin;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');
  _admin = createSupabaseClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _admin;
}
