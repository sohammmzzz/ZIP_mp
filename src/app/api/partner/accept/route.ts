import { NextResponse } from 'next/server';
import { inviteCodeSchema } from '@/lib/auth/schemas';
import { PUBLIC_PROFILE_COLUMNS, toPublicProfile } from '@/lib/db/mappers';
import type { AcceptPartnerInviteResult, ProfileRow } from '@/lib/db/types';
import { errorResponse, readJson, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';

type ProfileCols = Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'emoji' | 'timezone'>;

/** POST /api/partner/accept { code } → { ok: true, partner, partnershipId } */
export async function POST(request: Request) {
  try {
    const { supabase } = await requireUserApi();
    const { code } = inviteCodeSchema.parse(await readJson(request));

    const { data, error } = await supabase.rpc('accept_partner_invite', { p_code: code });
    if (error) throwRpcError(error);
    const res = data as AcceptPartnerInviteResult;

    const { data: partner } = await supabase
      .from('profiles')
      .select(PUBLIC_PROFILE_COLUMNS)
      .eq('id', res.partner_id)
      .maybeSingle<ProfileCols>();

    return NextResponse.json({
      ok: true,
      partner: partner ? toPublicProfile(partner) : null,
      partnershipId: res.partnership_id,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
