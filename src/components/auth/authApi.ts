/** Client calls for the Sprint-1 auth/partner API contracts (SPRINTS.md). */

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  emoji: string | null;
  timezone: string | null;
}

export interface MeResponse {
  user: PublicUser | null;
  partner: PublicUser | null;
  partnership: { id: string; status: string } | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.json !== undefined ? 'POST' : init?.method ?? 'GET',
      headers: { accept: 'application/json', ...(init?.json !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError("can't reach tincan. the line's a bit quiet, check your connection?", 0);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) {
    const msg = (body as { error?: string } | null)?.error;
    throw new ApiError(msg || friendlyStatus(res.status), res.status);
  }
  return body as T;
}

function friendlyStatus(status: number) {
  if (status === 401) return 'hmm, that username and password don’t match.';
  if (status === 409) return 'someone already has that can. try another username?';
  if (status === 429) return 'too many tries. take a breath, then try again in a minute.';
  if (status >= 500) return 'something tangled on our side. try again?';
  return 'that didn’t work. try again?';
}

export const authApi = {
  signup: (b: { username: string; password: string; displayName: string }) => call<{ ok: true }>('/api/auth/signup', { json: b }),
  login: (b: { username: string; password: string }) => call<{ ok: true }>('/api/auth/login', { json: b }),
  logout: () => call<{ ok: true }>('/api/auth/logout', { json: {} }),
  me: () => call<MeResponse>('/api/auth/me'),
  accept: (code: string) => call<{ ok: true; partner: PublicUser }>('/api/partner/accept', { json: { code } }),
  /** Not in the Sprint-1 contract yet: optional inviter preview for /join/[code]. Fails soft. */
  invitePreview: (code: string) =>
    call<{ inviter: { displayName: string; emoji: string | null } }>(`/api/partner/invite/${encodeURIComponent(code)}`),
};

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

/** Only allow same-origin relative paths for ?next= (no open redirects). */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

export function validateUsername(u: string): string | null {
  if (!u) return 'pick a username. it’s how you’ll log in.';
  if (u.length < 3) return 'a little longer: 3 characters at least.';
  if (u.length > 20) return '20 characters max, sorry.';
  if (!USERNAME_RE.test(u)) return 'just a–z, 0–9 and _ please.';
  return null;
}

export function validatePassword(p: string): string | null {
  if (!p) return 'your can needs a password.';
  if (p.length < 8) return '8 characters or more, please.';
  if (p.length > 72) return 'that’s a lot of password (72 max).';
  return null;
}

export function validateDisplayName(n: string): string | null {
  const t = n.trim();
  if (!t) return 'what should your person call you?';
  if (t.length > 30) return '30 characters max. short and sweet.';
  return null;
}

/** Normalise as the user types: lowercase, no spaces. */
export function normaliseUsername(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, '').replace(/^@/, '');
}
