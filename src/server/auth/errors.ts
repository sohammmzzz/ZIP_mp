import 'server-only';
import { NextResponse } from 'next/server';
import { unstable_rethrow } from 'next/navigation';
import { ZodError } from 'zod';
import { firstIssue } from '@/lib/auth/schemas';
import { mapRpcError, rpcErrorCode } from '@/lib/db/rpc-errors';

/** Throw from route handlers; `errorResponse` turns it into `{ error }` with the status. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function jsonError(status: number, error: string, code?: string) {
  return NextResponse.json(code ? { error, code } : { error }, { status });
}

/** Convert anything thrown in a route handler into a JSON error response. */
export function errorResponse(err: unknown) {
  // Let Next.js internal control-flow errors (dynamic bailout, redirect, notFound) propagate.
  unstable_rethrow(err);
  if (err instanceof ApiError) return jsonError(err.status, err.message, err.code);
  if (err instanceof ZodError) return jsonError(400, firstIssue(err), 'invalid_input');
  if (rpcErrorCode(err)) {
    const info = mapRpcError(err);
    return jsonError(info.status, info.message, info.code);
  }
  console.error('[api] unexpected error', err);
  return jsonError(500, 'something went wrong, try again');
}

/** Throw an ApiError mapped from a Supabase RPC error. */
export function throwRpcError(err: unknown): never {
  const info = mapRpcError(err);
  if (info.code === 'unknown') console.error('[rpc] unexpected error', err);
  throw new ApiError(info.status, info.message, info.code);
}

/** Parse a JSON body; empty/invalid JSON → {}. */
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
