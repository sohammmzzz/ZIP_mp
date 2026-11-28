import { NextResponse } from 'next/server';
import { loginSchema } from '@/lib/auth/schemas';
import { toAdminEmail } from '@/lib/auth/username';
import { createClient } from '@/lib/supabase/server';
import { errorResponse, jsonError, readJson } from '@/server/auth/errors';

const WRONG = 'wrong username or password';

/**
 * POST /api/admin/login { username, password } → { ok: true }
 * Signs in `${username}@admin.${AUTH_EMAIL_DOMAIN}`; refuses (and signs out) any account whose
 * app_metadata.role is not 'admin'.
 */
export async function POST(request: Request) {
  try {
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(401, WRONG, 'invalid_credentials');
    const { username, password } = parsed.data;

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email: toAdminEmail(username), password });
    if (error || !data.user) {
      if (error?.status === 429) return jsonError(429, 'too many tries, wait a minute', 'rate_limited');
      return jsonError(401, WRONG, 'invalid_credentials');
    }
    if (data.user.app_metadata?.role !== 'admin') {
      await supabase.auth.signOut({ scope: 'local' });
      return jsonError(403, "that account isn't an admin", 'not_admin');
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
