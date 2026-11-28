import { NextResponse } from 'next/server';
import { loginSchema } from '@/lib/auth/schemas';
import { toEmail } from '@/lib/auth/username';
import { createClient } from '@/lib/supabase/server';
import { errorResponse, jsonError, readJson } from '@/server/auth/errors';

const WRONG = 'wrong username or password';

/** POST /api/auth/login { username, password } → { ok: true } (sets session cookies) */
export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    // malformed usernames can't exist, so don't leak validation details
    if (!parsed.success) return jsonError(401, WRONG, 'invalid_credentials');
    const { username, password } = parsed.data;

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email: toEmail(username), password });
    if (error || !data.user) {
      if (error?.status === 429) return jsonError(429, 'too many tries, wait a minute', 'rate_limited');
      return jsonError(401, WRONG, 'invalid_credentials');
    }
    if (data.user.app_metadata?.role === 'admin') {
      await supabase.auth.signOut();
      return jsonError(401, WRONG, 'invalid_credentials');
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
