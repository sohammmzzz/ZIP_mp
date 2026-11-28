import { NextResponse } from 'next/server';
import { PUBLIC_PROFILE_COLUMNS, toPublicProfile, type PublicProfile } from '@/lib/db/mappers';
import type { PartnershipRow, PartnershipStatus, ProfileRow } from '@/lib/db/types';
import { errorResponse } from '@/server/auth/errors';
import { getAuth } from '@/server/auth/session';

type ProfileCols = Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'emoji' | 'timezone'>;

interface MeResponse {
  user: PublicProfile | null;
  partner: PublicProfile | null;
  partnership: { id: string; status: PartnershipStatus } | null;
  /** your pending invite (only when not paired) */
  invite: { code: string; expiresAt: string } | null;
  isAdmin: boolean;
}

const EMPTY: MeResponse = { user: null, partner: null, partnership: null, invite: null, isAdmin: false };

/**
 * GET /api/auth/me →
 * { user, partner, partnership: { id, status } | null, invite: { code, expiresAt } | null, isAdmin }
 * `partnership` is the current active one, or else your pending invite's partnership.
 */
export async function GET() {
  try {
    const { supabase, userId, isAdmin } = await getAuth();
    if (!userId) return NextResponse.json(EMPTY);
    if (isAdmin) return NextResponse.json({ ...EMPTY, isAdmin: true });

    const [{ data: me }, { data: membership }] = await Promise.all([
      supabase.from('profiles').select(PUBLIC_PROFILE_COLUMNS).eq('id', userId).maybeSingle<ProfileCols>(),
      supabase
        .from('partnership_members')
        .select('partnership_id')
        .eq('user_id', userId)
        .eq('is_current', true)
        .maybeSingle<{ partnership_id: string }>(),
    ]);

    const res: MeResponse = { ...EMPTY, user: me ? toPublicProfile(me) : null };

    if (membership?.partnership_id) {
      const pid = membership.partnership_id;
      const [{ data: p }, { data: other }] = await Promise.all([
        supabase.from('partnerships').select('id, status').eq('id', pid).maybeSingle<Pick<PartnershipRow, 'id' | 'status'>>(),
        supabase
          .from('partnership_members')
          .select('user_id')
          .eq('partnership_id', pid)
          .neq('user_id', userId)
          .maybeSingle<{ user_id: string }>(),
      ]);
      if (p) res.partnership = { id: p.id, status: p.status };
      if (other?.user_id) {
        const { data: partner } = await supabase
          .from('profiles')
          .select(PUBLIC_PROFILE_COLUMNS)
          .eq('id', other.user_id)
          .maybeSingle<ProfileCols>();
        if (partner) res.partner = toPublicProfile(partner);
      }
    } else {
      const { data: pending } = await supabase
        .from('partnerships')
        .select('id, status, invite_code, code_expires_at')
        .eq('created_by', userId)
        .eq('status', 'pending')
        .gt('code_expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<Pick<PartnershipRow, 'id' | 'status' | 'invite_code' | 'code_expires_at'>>();
      if (pending) {
        res.partnership = { id: pending.id, status: pending.status };
        if (pending.invite_code && pending.code_expires_at) {
          res.invite = { code: pending.invite_code, expiresAt: pending.code_expires_at };
        }
      }
    }

    return NextResponse.json(res);
  } catch (err) {
    return errorResponse(err);
  }
}
