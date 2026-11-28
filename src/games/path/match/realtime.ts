'use client';
/**
 * Realtime plumbing shared by the match screen and the invite toaster.
 *
 * Channels (PLAN §8.3):
 *  - `match:{id}` PRIVATE (Realtime Authorization, members only): Broadcast (progress / ready /
 *    poke) + Presence (who has the match open).
 *  - `match-db:{id}` public topic, Postgres Changes only (RLS on matches / match_rounds /
 *    round_results filters what each player receives). Kept separate from the private channel
 *    because the realtime.messages policies only cover broadcast + presence.
 *  - `invites:{userId}` Postgres Changes on matches where opponent_id = me.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type BrowserSupabase = SupabaseClient<any, any, any>;

/** Browser client with the realtime socket authorised as the signed-in user. */
export async function realtimeClient(): Promise<BrowserSupabase> {
  const supabase = createClient() as unknown as BrowserSupabase;
  try {
    await supabase.realtime.setAuth();
  } catch {
    /* falls back to whatever token the client already has */
  }
  return supabase;
}

/** Signed-in user id from the local session (cookies), or null. */
export async function currentUserId(supabase: BrowserSupabase): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export const topics = {
  match: (id: string) => `match:${id}`,
  matchDb: (id: string) => `match-db:${id}`,
  invites: (userId: string) => `invites:${userId}`,
};
