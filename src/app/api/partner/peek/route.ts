import { NextResponse } from 'next/server';
import { inviteCodeSchema } from '@/lib/auth/schemas';
import type { PeekPartnerInviteResult } from '@/lib/db/types';
import { createClient } from '@/lib/supabase/server';
import { errorResponse, jsonError, throwRpcError } from '@/server/auth/errors';

/**
 * GET /api/partner/peek?code=K7Q2MD → { valid, expiresAt, inviter: { id, username, displayName, emoji } }
 * Works logged out (for the /join/CODE page). 404 if the code doesn't exist.
 */
export async function GET(request: Request) {
  try {
    const raw = new URL(request.url).searchParams.get('code') ?? '';
    const parsed = inviteCodeSchema.safeParse({ code: raw });
    if (!parsed.success) return jsonError(404, "that code doesn't work. check it with your person?", 'invalid_code');

    const supabase = await createClient();
    const { data, error } = await supabase.rpc('peek_partner_invite', { p_code: parsed.data.code });
    if (error) throwRpcError(error);
    const res = data as PeekPartnerInviteResult | null;
    if (!res) return jsonError(404, "that code doesn't work. check it with your person?", 'invalid_code');

    return NextResponse.json({
      valid: res.valid,
      expiresAt: res.expires_at,
      inviter: {
        id: res.inviter.id,
        username: res.inviter.username,
        displayName: res.inviter.display_name,
        emoji: res.inviter.emoji,
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
