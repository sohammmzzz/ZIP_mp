'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { KEYS, session } from '@/lib/storage';
import { haptic } from '@/lib/haptics';
import { playLaunch } from '@/lib/launch';
import { authApi, normaliseUsername, safeNext, validatePassword, validateUsername } from './authApi';
import { useAuthBuddy, useBuddyField } from './AuthBuddy';
import { FormNote } from './FormNote';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const buddy = useAuthBuddy();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ username?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const userField = useBuddyField('username', username);
  const passField = useBuddyField('password', password);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const eu = username ? validateUsername(username) : 'who’s calling? we need your username.';
    const ep = password ? null : validatePassword(password);
    setErrors({ username: eu ?? undefined, password: ep ?? undefined });
    if (eu || ep) {
      buddy.setStatus('error');
      haptic('blocked');
      return;
    }
    setBusy(true);
    buddy.setStatus('busy');
    try {
      await authApi.login({ username, password });
      const pendingJoin = session.get<string | null>(KEYS.joinCode, null);
      const fallback = pendingJoin ? `/join/${pendingJoin}` : '/home';
      buddy.setStatus('success');
      haptic('success');
      await playLaunch('hello');
      router.replace(safeNext(params.get('next'), fallback));
      router.refresh();
    } catch (err) {
      setErrors({ form: (err as Error).message });
      buddy.setStatus('error');
      haptic('blocked');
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
          onChange={(e) => {
            const v = normaliseUsername(e.target.value);
            setUsername(v);
            buddy.type(v.length);
          }}
          {...userField}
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
          onChange={(e) => {
            setPassword(e.target.value);
            buddy.type(e.target.value.length);
          }}
          {...passField}
          error={errors.password}
        />
        {errors.form && <FormNote key={errors.form}>{errors.form}</FormNote>}
      </div>
      <div className="mt-auto flex flex-col gap-3 pt-8">
        <Button type="submit" size="lg" block loading={busy}>
          log in
        </Button>
        <p className="text-center text-[15px] text-muted">
          new here?{' '}
          <Link
            href={signupHref}
            className="inline-flex min-h-11 items-center font-medium text-ink underline decoration-line underline-offset-4 tap"
          >
            make your can
          </Link>
        </p>
      </div>
    </form>
  );
}
