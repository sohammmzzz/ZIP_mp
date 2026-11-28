'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { KEYS, session } from '@/lib/storage';
import { markInstallEligible } from '@/lib/pwa';
import { haptic } from '@/lib/haptics';
import { playLaunch } from '@/lib/launch';
import {
  authApi,
  normaliseUsername,
  validateDisplayName,
  validatePassword,
  validateUsername,
} from './authApi';
import { useAuthBuddy, useBuddyField } from './AuthBuddy';
import { FormNote } from './FormNote';

type Field = 'username' | 'displayName' | 'password';

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const buddy = useAuthBuddy();
  const [values, setValues] = useState({ username: '', displayName: '', password: '' });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [serverField, setServerField] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  const userField = useBuddyField('username', values.username);
  const nameField = useBuddyField('displayName', values.displayName);
  const passField = useBuddyField('password', values.password);

  const errs = {
    username: serverField.username ?? validateUsername(values.username),
    displayName: serverField.displayName ?? validateDisplayName(values.displayName),
    password: serverField.password ?? validatePassword(values.password),
  };
  const show = (f: Field) => (touched[f] ? errs[f] ?? undefined : undefined);
  const set = (f: Field, v: string) => {
    setValues((s) => ({ ...s, [f]: v }));
    setServerField((s) => ({ ...s, [f]: undefined }));
    buddy.type(v.length);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched({ username: true, displayName: true, password: true });
    if (errs.username || errs.displayName || errs.password) {
      buddy.setStatus('error');
      haptic('blocked');
      return;
    }
    setBusy(true);
    setFormError(null);
    buddy.setStatus('busy');
    try {
      await authApi.signup({ username: values.username, password: values.password, displayName: values.displayName.trim() });
      // Accept a pending invite carried over from /join/[code].
      const code = session.get<string | null>(KEYS.joinCode, null);
      let dest = '/onboarding';
      if (code) {
        try {
          await authApi.accept(code);
          session.remove(KEYS.joinCode);
          markInstallEligible();
          dest = '/onboarding?joined=1';
        } catch {
          dest = `/join/${code}`; // show the invite page with its error state
        }
      }
      buddy.setStatus('success');
      haptic('success');
      await playLaunch('hello');
      // New accounts always go through onboarding (name/emoji/timezone/invite).
      router.replace(dest);
      router.refresh();
    } catch (err) {
      const msg = (err as Error).message;
      if (/username/i.test(msg) || (err as { status?: number }).status === 409) {
        setServerField({ username: /taken|exists/i.test(msg) ? 'someone already has that can. try another username?' : msg });
      } else setFormError(msg);
      buddy.setStatus('error');
      haptic('blocked');
      setBusy(false);
    }
  };

  const next = params.get('next');
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : '/login';

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col">
      <div className="flex flex-col gap-4">
        <Input
          label="username"
          name="username"
          prefix="@"
          hint="3–20 characters: a–z, 0–9 and _. this is how you log in."
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          maxLength={20}
          value={values.username}
          onChange={(e) => set('username', normaliseUsername(e.target.value))}
          {...userField}
          onBlur={() => setTouched((t) => ({ ...t, username: true }))}
          error={show('username')}
        />
        <Input
          label="display name"
          name="displayName"
          hint="what your person sees. you can change it later."
          autoComplete="nickname"
          enterKeyHint="next"
          maxLength={30}
          value={values.displayName}
          onChange={(e) => set('displayName', e.target.value)}
          {...nameField}
          onBlur={() => setTouched((t) => ({ ...t, displayName: true }))}
          error={show('displayName')}
        />
        <Input
          label="password"
          name="password"
          revealable
          hint="8 characters or more. your can won’t peek."
          autoComplete="new-password"
          enterKeyHint="done"
          value={values.password}
          onChange={(e) => set('password', e.target.value)}
          {...passField}
          onBlur={() => setTouched((t) => ({ ...t, password: true }))}
          error={show('password')}
        />
        {formError && <FormNote key={formError}>{formError}</FormNote>}
      </div>
      <div className="mt-auto flex flex-col gap-3 pt-8">
        <Button type="submit" size="lg" block loading={busy}>
          make my can
        </Button>
        <p className="text-center text-[15px] text-muted">
          already have one?{' '}
          <Link
            href={loginHref}
            className="inline-flex min-h-11 items-center font-medium text-ink underline decoration-line underline-offset-4 tap"
          >
            log in
          </Link>
        </p>
      </div>
    </form>
  );
}
