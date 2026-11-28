import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { errorResponse } from '@/server/auth/errors';

/** POST /api/auth/logout → { ok: true } (clears session cookies). Works for players and admins. */
export async function POST() {
  try {
    const supabase = await createClient();
    await supabase.auth.signOut({ scope: 'local' });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
