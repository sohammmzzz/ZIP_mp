'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { KEYS, session } from '@/lib/storage';
import { authApi, normaliseUsername, safeNext, validatePassword, validateUsername } from './authApi';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ username?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const eu = username ? validateUsername(username) : 'your username, please.';
    const ep = password ? null : validatePassword(password);
    setErrors({ username: eu ?? undefined, password: ep ?? undefined });
    if (eu || ep) return;
    setBusy(true);
    try {
      await authApi.login({ username, password });
      const pendingJoin = session.get<string | null>(KEYS.joinCode, null);
      const fallback = pendingJoin ? `/join/${pendingJoin}` : '/home';
      router.replace(safeNext(params.get('next'), fallback));
      router.refresh();
    } catch (err) {
      setErrors({ form: (err as Error).message });
      setBusy(false);
    }
  };

  const next = params.get('next');
  const signupHref = next ? `/signup?next=${encodeURIComponent(next)}` : '/signup';

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <div className="flex flex-col gap-4">
        <Input
          label="username"
          name="username"
          prefix="@"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          value={username}
          onChange={(e) => setUsername(normaliseUsername(e.target.value))}
          error={errors.username}
          maxLength={20}
        />
        <Input
          label="password"
          name="password"
          revealable
          autoComplete="current-password"
          enterKeyHint="go"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        {errors.form && (
          <p role="alert" className="rounded-2xl bg-you/10 px-4 py-3 text-[14px] text-you-ink">
            {errors.form}
          </p>
        )}
      </div>
      <div className="mt-auto flex flex-col gap-3 pt-8">
        <Button type="submit" size="lg" block loading={busy}>
          log in
        </Button>
        <p className="text-center text-[15px] text-muted">
          new here?{' '}
          <Link href={signupHref} className="font-medium text-ink underline decoration-line underline-offset-4">
            make an account
          </Link>
        </p>
      </div>
    </form>
  );
}
