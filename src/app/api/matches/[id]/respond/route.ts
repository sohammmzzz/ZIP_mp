import { NextResponse } from 'next/server';
import { errorResponse, readJson, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { idParam } from '@/server/match/params';
import { respondSchema } from '@/server/match/schemas';

/** POST /api/matches/[id]/respond { accept } → { status: 'lobby' | 'declined' | 'expired' } (invitee only) */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase } = await requireUserApi();
    const id = await idParam(params, 'race');
    const { accept } = respondSchema.parse(await readJson(request));
    const { data, error } = await supabase.rpc('respond_match', { p_match_id: id, p_accept: accept });
    if (error) throwRpcError(error);
    return NextResponse.json({ status: data as string });
  } catch (err) {
    return errorResponse(err);
  }
}
