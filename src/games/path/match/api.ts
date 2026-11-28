/**
 * Browser fetch wrappers for the match + round route handlers. Every call resolves to
 * `{ ok: true, data }` or `{ ok: false, status, error, code }`; nothing throws.
 */
import type {
  CreateMatchBody,
  CreateMatchResponse,
  FinishResponse,
  HintResponse,
  MatchSnapshot,
  PuzzleResponse,
  ReadyResponse,
} from './types';
import type { MatchStatus } from '@/lib/db/types';

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string; code?: string; body?: Record<string, unknown> };

async function call<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      cache: 'no-store',
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof json.error === 'string' ? json.error : 'something went wrong, try again',
        code: typeof json.code === 'string' ? json.code : undefined,
        body: json,
      };
    }
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, status: 0, error: "you're offline. we'll retry when you're back", code: 'offline' };
  }
}

export const matchApi = {
  create: (body: CreateMatchBody) => call<CreateMatchResponse>('POST', '/api/matches', body),
  snapshot: (id: string) => call<MatchSnapshot>('GET', `/api/matches/${id}`),
  respond: (id: string, accept: boolean) => call<{ status: MatchStatus }>('POST', `/api/matches/${id}/respond`, { accept }),
  cancel: (id: string) => call<{ status: MatchStatus }>('POST', `/api/matches/${id}/cancel`, {}),
  ready: (id: string) => call<ReadyResponse>('POST', `/api/matches/${id}/ready`, {}),
  puzzle: (roundId: string) => call<PuzzleResponse>('GET', `/api/rounds/${roundId}/puzzle`),
  finish: (roundId: string, path: number[], backtracks: number) =>
    call<FinishResponse>('POST', `/api/rounds/${roundId}/finish`, { path, backtracks }),
  giveUp: (roundId: string) => call<{ status: string; roundResolved: boolean }>('POST', `/api/rounds/${roundId}/give-up`, {}),
  hint: (roundId: string, path: number[]) => call<HintResponse>('POST', `/api/rounds/${roundId}/hint`, { path }),
};

export function matchUrl(id: string, origin?: string): string {
  const base = origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/games/path/match/${id}`;
}
