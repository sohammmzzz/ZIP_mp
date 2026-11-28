import { NextResponse } from 'next/server';
import { errorResponse, throwRpcError } from '@/server/auth/errors';
import { requireUserApi } from '@/server/auth/requireUser';

/** POST /api/partner/unpair → { ok: true } (ends the partnership; live races are cancelled) */
export async function POST() {
  try {
    const { supabase } = await requireUserApi();
    const { error } = await supabase.rpc('unpair');
    if (error) throwRpcError(error);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
