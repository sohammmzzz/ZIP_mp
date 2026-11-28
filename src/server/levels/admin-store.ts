import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import type { Db } from './store';

/** Service-role client for level persistence inside Next server code (route handlers, server actions). */
export function getAdminDb(): Db {
  return createAdminClient() as unknown as Db;
}
