import { NextResponse } from 'next/server';
import { signupSchema } from '@/lib/auth/schemas';
import { toEmail } from '@/lib/auth/username';
import { createClient } from '@/lib/supabase/server';
import { ApiError, errorResponse, jsonError, readJson } from '@/server/auth/errors';

const TAKEN = 'that username is taken';

function looksLikeDuplicate(err: { message?: string; code?: string; status?: number } | null | undefined) {
  if (!err) return false;
  if (err.code === 'email_exists' || err.code === 'user_already_exists') return true;
  const m = (err.message ?? '').toLowerCase();
  return m.includes('already') || m.includes('duplicate') || m.includes('unique');
}

/** POST /api/auth/signup { username, password, displayName } → { ok: true } (sets session cookies) */
export async function POST(request: Request) {
  try {
    const { username, password, displayName } = signupSchema.parse(await readJson(request));
    const email = toEmail(username);
    const metadata = { username, display_name: displayName || username };
    const supabase = await createClient();

    // friendly pre-check (the unique index is the real guard)
    const { data: available, error: availErr } = await supabase.rpc('username_available', { name: username });
    if (!availErr && available === false) return jsonError(409, TAKEN, 'username_taken');

    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
      // Preferred: create server-side with the email pre-confirmed, then sign in through the
      // cookie-bound client so the session cookies land on this response.
      const { createAdminClient } = await import('@/lib/supabase/admin');
      const admin = createAdminClient();
      const { error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: metadata,
      });
      if (createErr) {
        if (looksLikeDuplicate(createErr)) return jsonError(409, TAKEN, 'username_taken');
        if (createErr.code === 'weak_password') return jsonError(400, 'pick a stronger password', 'weak_password');
        console.error('[signup] createUser failed', createErr.code, createErr.message);
        throw new ApiError(500, "couldn't create your account, try again");
      }
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
      if (signInErr) {
        console.error('[signup] sign-in after create failed', signInErr.code, signInErr.message);
        throw new ApiError(500, 'account created, but logging in failed. try logging in');
      }
      return NextResponse.json({ ok: true });
    }

    // Fallback (no service key): regular sign-up. Requires "Confirm email" to be OFF in Supabase.
    const { data, error } = await supabase.auth.signUp({ email, password, options: { data: metadata } });
    if (error) {
      if (looksLikeDuplicate(error)) return jsonError(409, TAKEN, 'username_taken');
      if (error.code === 'weak_password') return jsonError(400, 'pick a stronger password', 'weak_password');
      if (error.code === 'over_email_send_rate_limit' || error.status === 429) {
        return jsonError(429, 'too many sign-ups right now, try again in a minute', 'rate_limited');
      }
      console.error('[signup] signUp failed', error.code, error.message);
      throw new ApiError(500, "couldn't create your account, try again");
    }
    // With confirmations on, Supabase returns no session (and an empty identities list for dupes).
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return jsonError(409, TAKEN, 'username_taken');
    }
    if (!data.session) {
      console.error('[signup] no session returned: turn OFF "Confirm email" in Supabase Auth settings');
      throw new ApiError(500, 'sign-up is misconfigured (email confirmation is on)');
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
