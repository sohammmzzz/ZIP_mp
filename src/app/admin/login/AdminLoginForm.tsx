'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

/** Only same-origin admin paths are allowed as ?next= targets. */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/admin') || raw.startsWith('//') || raw.startsWith('/admin/login')) return '/admin';
  return raw;
}

const field =
  'h-11 w-full rounded-xl border border-line bg-bg px-3 text-base text-ink outline-none focus:border-ink/50 focus:ring-2 focus:ring-ink/10';

export function AdminLoginForm() {
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: String(fd.get('username') ?? '').trim().toLowerCase(), password: String(fd.get('password') ?? '') }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? 'login failed');
        setBusy(false);
        return;
      }
      // full navigation so the proxy and server components see the new session cookies
      window.location.assign(next);
    } catch {
      setError('network error, try again');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-medium text-muted">
        username
        <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-muted">
        password
        <input name="password" type="password" autoComplete="current-password" required className={field} />
      </label>
      {error && (
        <p role="alert" className="text-sm text-you-ink">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="mt-1 h-12 rounded-full bg-ink text-base font-medium text-bg disabled:opacity-50">
        {busy ? 'signing in…' : 'sign in'}
      </button>
    </form>
  );
}
