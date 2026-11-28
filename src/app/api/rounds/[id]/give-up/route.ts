import { NextResponse } from 'next/server';
import type { RecordGiveUpResult } from '@/lib/db/types';
import { errorResponse, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';
import { idParam } from '@/server/match/params';

/**
 * POST /api/rounds/[id]/give-up → { status, already, roundResolved }
 * Allowed only after your person finished (or past the deadline); otherwise 409
 * give_up_not_allowed ("you can give up once your person finishes").
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { supabase } = await requireUserApi();
    const id = await idParam(params, 'round');
    const { data, error } = await supabase.rpc('record_give_up', { p_round_id: id });
    if (error) throwRpcError(error);
    const r = data as RecordGiveUpResult;
    return NextResponse.json({ status: r.status, already: r.already, roundResolved: r.round_resolved });
  } catch (err) {
    return errorResponse(err);
  }
}
