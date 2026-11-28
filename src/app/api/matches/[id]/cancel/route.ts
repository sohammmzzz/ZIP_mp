import { NextResponse } from 'next/server';
import { errorResponse, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { idParam } from '@/server/match/params';

/**
 * POST /api/matches/[id]/cancel → { status } — either member leaves:
 * invited/lobby → 'cancelled', active → 'abandoned'; finished matches return their status unchanged.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase } = await requireUserApi();
    const id = await idParam(params, 'race');
    const { data, error } = await supabase.rpc('cancel_match', { p_match_id: id });
    if (error) throwRpcError(error);
    return NextResponse.json({ status: data as string });
  } catch (err) {
    return errorResponse(err);
  }
}
