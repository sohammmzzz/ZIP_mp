import { NextResponse } from 'next/server';
import { errorResponse } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';

/** POST /api/profile/heartbeat → { ok: true, at } — bumps profiles.last_seen_at (every ~60s while the app is open). */
export async function POST() {
  try {
    const { supabase, user } = await requireUserApi();
    const at = new Date().toISOString();
    const { error } = await supabase.from('profiles').update({ last_seen_at: at }).eq('id', user.id);
    if (error) throw new Error(`heartbeat: ${error.message}`);
    return NextResponse.json({ ok: true, at });
  } catch (err) {
    return errorResponse(err);
  }
}
