import 'server-only';
import { z } from 'zod';
import { ApiError } from '@/server/auth/errors';

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

/** Await a dynamic route's params and check `id` is a uuid (404 otherwise, like a missing row). */
export async function idParam(params: Promise<{ id: string }>, what: 'race' | 'round'): Promise<string> {
  const { id } = await params;
  const r = uuid.safeParse(id);
  if (!r.success) throw new ApiError(404, `${what} not found`, what === 'race' ? 'match_not_found' : 'round_not_found');
  return r.data.toLowerCase();
}

export const noStore = { 'Cache-Control': 'no-store, max-age=0' } as const;
