import { NextResponse } from 'next/server';
import type { CreatePartnerInviteResult } from '@/lib/db/types';
import { errorResponse, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';

function appUrl(request: Request): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, '');
  return fromEnv || new URL(request.url).origin;
}

/** POST /api/partner/invite → { code, url, expiresAt } (creates or returns your pending invite) */
export async function POST(request: Request) {
  try {
    const { supabase } = await requireUserApi();
    const { data, error } = await supabase.rpc('create_partner_invite');
    if (error) throwRpcError(error);
    const inv = data as CreatePartnerInviteResult;
    return NextResponse.json({
      code: inv.code,
      url: `${appUrl(request)}/join/${inv.code}`,
      expiresAt: inv.expires_at,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
