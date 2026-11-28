import { NextResponse } from 'next/server';
import { z } from 'zod';
import { displayNameSchema } from '@/lib/auth/schemas';
import { isValidTimezone } from '@/components/portal/lib/time';
import { ApiError, errorResponse, readJson } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';

const COLS = 'id, username, display_name, emoji, timezone, last_seen_at';

const patchSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    emoji: z.string().trim().min(1, 'pick an emoji').max(16, 'one emoji is plenty').optional(),
    timezone: z
      .string()
      .trim()
      .max(64)
      .refine((tz) => isValidTimezone(tz), "we don't know that timezone")
      .optional(),
  })
  .refine((b) => b.displayName !== undefined || b.emoji !== undefined || b.timezone !== undefined, 'nothing to change');

type Row = { id: string; username: string; display_name: string; emoji: string; timezone: string; last_seen_at: string };
const toProfile = (r: Row) => ({
  id: r.id,
  username: r.username,
  displayName: r.display_name,
  emoji: r.emoji,
  timezone: r.timezone,
  lastSeenAt: r.last_seen_at,
});

/** GET /api/profile → { profile: { id, username, displayName, emoji, timezone, lastSeenAt } } */
export async function GET() {
  try {
    const { supabase, user } = await requireUserApi();
    const { data, error } = await supabase.from('profiles').select(COLS).eq('id', user.id).maybeSingle<Row>();
    if (error) throw new Error(error.message);
    if (!data) throw new ApiError(404, 'profile not found', 'no_profile');
    return NextResponse.json({ profile: toProfile(data) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** PATCH /api/profile { displayName?, emoji?, timezone? } → { ok: true, profile } */
export async function PATCH(request: Request) {
  try {
    const { supabase, user } = await requireUserApi();
    const body = patchSchema.parse(await readJson(request));
    const patch: Record<string, string> = {};
    if (body.displayName !== undefined) patch.display_name = body.displayName;
    if (body.emoji !== undefined) patch.emoji = body.emoji;
    if (body.timezone !== undefined) patch.timezone = body.timezone;
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', user.id).select(COLS).maybeSingle<Row>();
    if (error) throw new Error(`profile: ${error.message}`);
    if (!data) throw new ApiError(404, 'profile not found', 'no_profile');
    return NextResponse.json({ ok: true, profile: toProfile(data) });
  } catch (err) {
    return errorResponse(err);
  }
}
