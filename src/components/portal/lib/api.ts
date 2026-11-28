'use client';

/** Tiny JSON fetch for portal screens. Throws PortalApiError(message from `{ error }`) on non-2xx. */
export class PortalApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message);
  }
}

export async function api<T>(url: string, init: { method?: string; json?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
      headers: { accept: 'application/json', ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new PortalApiError("can't reach tincan right now. check your connection?", 0);
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* empty */
  }
  if (!res.ok) {
    const b = body as { error?: string; code?: string } | null;
    throw new PortalApiError(
      b?.error || (res.status >= 500 ? 'something went wrong on our side. try again?' : "that didn't work. try again?"),
      res.status,
      b?.code,
    );
  }
  return body as T;
}

export interface PersonLite {
  id: string;
  username: string;
  displayName: string;
  emoji: string;
  timezone: string;
}

export interface MeLite {
  user: PersonLite | null;
  partner: PersonLite | null;
  partnership: { id: string; status: string } | null;
  invite: { code: string; expiresAt: string } | null;
}

export const portalApi = {
  me: () => api<MeLite>('/api/auth/me'),
  invite: () => api<{ code: string; url: string; expiresAt: string }>('/api/partner/invite', { json: {} }),
  accept: (code: string) => api<{ ok: true; partner: PersonLite | null; partnershipId: string }>('/api/partner/accept', { json: { code } }),
  unpair: () => api<{ ok: true }>('/api/partner/unpair', { json: {} }),
  logout: () => api<{ ok: true }>('/api/auth/logout', { json: {} }),
  patchProfile: (b: { displayName?: string; emoji?: string; timezone?: string }) =>
    api<{ ok: true; profile: { displayName: string; emoji: string; timezone: string } }>('/api/profile', { method: 'PATCH', json: b }),
};

/** Copy text; true on success. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/** navigator.share with a copy fallback. → 'shared' | 'copied' | 'failed' */
export async function shareOrCopy(data: { title: string; text: string; url: string }): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share(data);
      return 'shared';
    }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return 'failed';
  }
  return (await copyText(`${data.text} ${data.url}`)) ? 'copied' : 'failed';
}
