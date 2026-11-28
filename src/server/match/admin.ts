import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClient } from '@/lib/supabase/admin';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AdminDb = SupabaseClient<any, any, any>;

/** Service-role client, loosely typed (no generated Database types in this repo). */
export function adminDb(): AdminDb {
  return createAdminClient() as unknown as AdminDb;
}
