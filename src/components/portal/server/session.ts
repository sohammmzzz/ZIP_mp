import 'server-only';
import { cache } from 'react';
import type { PartnershipRow, ProfileRow } from '@/lib/db/types';
import type { PlayerContext } from '@/server/auth/requireUser';

/** A player as the portal sees them (self or partner). */
export interface PortalPerson {
  id: string;
  username: string;
  displayName: string;
  emoji: string;
  timezone: string;
  lastSeenAt: string | null;
}

export interface PortalSession {
  me: PortalPerson;
  partner: PortalPerson | null;
  /** current ACTIVE partnership (null while unpaired) */
  partnershipId: string | null;
  pairedAt: string | null;
  /** your pending invite (only while unpaired) */
  invite: { code: string; expiresAt: string } | null;
}

type ProfileCols = Pick<ProfileRow, 'id' | 'username' | 'display_name' | 'emoji' | 'timezone' | 'last_seen_at'>;
const COLS = 'id, username, display_name, emoji, timezone, last_seen_at';

function toPerson(r: ProfileCols): PortalPerson {
  return {
    id: r.id,
    username: r.username,
    displayName: r.display_name,
    emoji: r.emoji,
    timezone: r.timezone,
    lastSeenAt: r.last_seen_at ?? null,
  };
}

/**
 * Who am I, who's my person, and which partnership (deduped per request with React `cache`, so the
 * (app) layout and the page can both ask). RLS: profiles of current/past partners are readable.
 */
export const loadPortalSession = cache(async function loadPortalSession(ctx: PlayerContext): Promise<PortalSession> {
  const { supabase, user } = ctx;
  const [{ data: me }, { data: membership }] = await Promise.all([
    supabase.from('profiles').select(COLS).eq('id', user.id).maybeSingle<ProfileCols>(),
    supabase
      .from('partnership_members')
      .select('partnership_id')
      .eq('user_id', user.id)
      .eq('is_current', true)
      .maybeSingle<{ partnership_id: string }>(),
  ]);

  const meP: PortalPerson = me
    ? toPerson(me)
    : {
        id: user.id,
        username: 'you',
        displayName: 'you',
        emoji: '🌙',
        timezone: 'UTC',
        lastSeenAt: null,
      };

  const out: PortalSession = { me: meP, partner: null, partnershipId: null, pairedAt: null, invite: null };

  if (membership?.partnership_id) {
    const pid = membership.partnership_id;
    const [{ data: p }, { data: other }] = await Promise.all([
      supabase
        .from('partnerships')
        .select('id, status, paired_at')
        .eq('id', pid)
        .maybeSingle<Pick<PartnershipRow, 'id' | 'status' | 'paired_at'>>(),
      supabase
        .from('partnership_members')
        .select('user_id')
        .eq('partnership_id', pid)
        .neq('user_id', user.id)
        .maybeSingle<{ user_id: string }>(),
    ]);
    if (p?.status === 'active') {
      out.partnershipId = p.id;
      out.pairedAt = p.paired_at;
    }
    if (other?.user_id) {
      const { data: partner } = await supabase.from('profiles').select(COLS).eq('id', other.user_id).maybeSingle<ProfileCols>();
      if (partner) out.partner = toPerson(partner);
    }
  } else {
    const { data: pending } = await supabase
      .from('partnerships')
      .select('invite_code, code_expires_at')
      .eq('created_by', user.id)
      .eq('status', 'pending')
      .gt('code_expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<Pick<PartnershipRow, 'invite_code' | 'code_expires_at'>>();
    if (pending?.invite_code && pending.code_expires_at) {
      out.invite = { code: pending.invite_code, expiresAt: pending.code_expires_at };
    }
  }
  return out;
});
