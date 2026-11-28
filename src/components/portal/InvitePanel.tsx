'use client';

import { AnimatePresence, m } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { createClient } from '@/lib/supabase/client';
import { haptic } from '@/lib/haptics';
import { t } from '@/styles/motion';
import { copyText, portalApi, shareOrCopy, type PersonLite } from './lib/api';
import { useCalmMotion } from './MotionPrefs';

export interface InvitePanelProps {
  userId: string;
  myName: string;
  initialInvite: { code: string; expiresAt: string } | null;
  /** Called once when you're paired (either way: they used your code, or you used theirs). */
  onPaired: (partner: PersonLite | null) => void;
  /** Start with the "I have a code" form open. */
  startWithCode?: boolean;
  className?: string;
}

const POLL_MS = 5_000;

function expiresIn(iso: string): string {
  const days = Math.ceil((Date.parse(iso) - Date.now()) / 86_400_000);
  if (!Number.isFinite(days) || days <= 0) return 'expires soon';
  return days === 1 ? 'good for 1 more day' : `good for ${days} days`;
}

/** "Invite your person": big copyable code, share link, or enter their code. Waits live for the pairing. */
export function InvitePanel({ userId, myName, initialInvite, onPaired, startWithCode = false, className }: InvitePanelProps) {
  const toast = useToast();
  const calm = useCalmMotion();
  const [invite, setInvite] = useState<{ code: string; url: string; expiresAt: string } | null>(
    initialInvite ? { ...initialInvite, url: '' } : null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<'share' | 'enter'>(startWithCode ? 'enter' : 'share');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const pairedRef = useRef(false);
  const onPairedRef = useRef(onPaired);
  useEffect(() => {
    onPairedRef.current = onPaired;
  }, [onPaired]);

  const done = useCallback((partner: PersonLite | null) => {
    if (pairedRef.current) return;
    pairedRef.current = true;
    onPairedRef.current(partner);
  }, []);

  // make sure there's a code (the API returns the existing one when there is)
  const loadInvite = useCallback(async () => {
    setLoadError(null);
    try {
      const inv = await portalApi.invite();
      setInvite(inv);
    } catch (e) {
      if ((e as { code?: string }).code === 'already_paired') {
        const me = await portalApi.me().catch(() => null);
        done(me?.partner ?? null);
        return;
      }
      setLoadError((e as Error).message);
    }
  }, [done]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount
    void loadInvite();
  }, [loadInvite]);

  // live: poll /api/auth/me while visible, and listen for our pending partnership turning active
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (!alive || pairedRef.current || document.hidden) return;
      const me = await portalApi.me().catch(() => null);
      if (alive && me?.partner) done(me.partner);
    };
    const id = setInterval(check, POLL_MS);
    const onVis = () => !document.hidden && void check();
    document.addEventListener('visibilitychange', onVis);

    const supabase = createClient();
    const ch = supabase
      .channel(`onboard:${userId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'partnerships', filter: `created_by=eq.${userId}` }, () => void check())
      .subscribe();
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      void supabase.removeChannel(ch).catch(() => {});
    };
  }, [userId, done]);

  const url = invite ? invite.url || `${typeof window !== 'undefined' ? window.location.origin : ''}/join/${invite.code}` : '';

  const copy = async () => {
    if (!invite) return;
    const ok = await copyText(invite.code);
    haptic('press');
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } else toast.show({ title: "couldn't copy. try pressing on the code?" });
  };

  const share = async () => {
    if (!invite) return;
    const r = await shareOrCopy({
      title: 'tincan',
      text: `${myName} saved you a seat on tincan. code ${invite.code}`,
      url,
    });
    if (r === 'copied') toast.show({ title: 'link copied', description: 'send it to your person however you like', leading: '🔗' });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length !== 6) {
      setCodeError('codes are 6 letters and numbers');
      return;
    }
    setBusy(true);
    setCodeError(null);
    try {
      const r = await portalApi.accept(c);
      done(r.partner);
    } catch (err) {
      setCodeError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className={cx('flex flex-col gap-4', className)}>
      <AnimatePresence mode="wait" initial={false}>
        {mode === 'share' ? (
          <m.div key="share" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={t.base} className="flex flex-col gap-4">
            <div className="rounded-[22px] border border-line/70 bg-surface p-5 shadow-soft">
              <p className="text-center text-[13px] uppercase tracking-[0.16em] text-muted">your code</p>
              <button
                type="button"
                onClick={copy}
                className="mx-auto mt-3 flex items-center justify-center gap-1.5 rounded-2xl px-2 py-1 tap"
                aria-label={invite ? `copy code ${invite.code.split('').join(' ')}` : 'loading code'}
              >
                {(invite?.code ?? '······').split('').map((ch, i) => (
                  <m.span
                    key={`${ch}${i}`}
                    initial={calm ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: invite ? 1 : 0.35, y: 0 }}
                    transition={{ ...t.base, delay: calm ? 0 : i * 0.045 }}
                    className="flex h-[54px] w-[42px] items-center justify-center rounded-xl bg-surface-2 font-display text-[30px] font-soft text-ink tabular"
                  >
                    {ch}
                  </m.span>
                ))}
              </button>
              <div className="mt-2 flex h-6 items-center justify-center text-[13px]">
                <AnimatePresence mode="wait" initial={false}>
                  <m.span key={copied ? 'c' : 'n'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={t.quick} className={copied ? 'text-ok' : 'text-muted'}>
                    {copied ? 'copied ✓' : invite ? `tap to copy · ${expiresIn(invite.expiresAt)}` : loadError ? '' : 'making your code…'}
                  </m.span>
                </AnimatePresence>
              </div>
              {invite && (
                <p className="mt-3 truncate rounded-xl bg-surface-2 px-3 py-2 text-center font-mono text-[13px] text-muted" title={url}>
                  {url.replace(/^https?:\/\//, '')}
                </p>
              )}
              {loadError && (
                <div className="mt-2 flex flex-col items-center gap-2 text-center">
                  <p role="alert" className="text-[14px] text-you-ink">
                    {loadError}
                  </p>
                  <Button size="sm" variant="soft" onClick={() => void loadInvite()}>
                    try again
                  </Button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" size="lg" icon="copy" onClick={copy} disabled={!invite}>
                copy
              </Button>
              <Button size="lg" icon="share" onClick={share} disabled={!invite}>
                share link
              </Button>
            </div>

            <WaitingLine />

            <button type="button" onClick={() => setMode('enter')} className="mx-auto flex h-11 items-center px-3 text-[15px] text-muted underline decoration-line underline-offset-4 tap">
              I have their code instead
            </button>
          </m.div>
        ) : (
          <m.form key="enter" onSubmit={submit} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={t.base} className="flex flex-col gap-4">
            <Input
              label="their code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase().replace(/[^A-Za-z0-9]/g, '').slice(0, 6));
                setCodeError(null);
              }}
              placeholder="K7Q2MD"
              autoCapitalize="characters"
              autoComplete="one-time-code"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              inputMode="text"
              maxLength={8}
              className="[&_input]:font-display [&_input]:text-[24px] [&_input]:tracking-[0.3em]"
              hint="6 letters and numbers, no O/0 or I/1 to trip over"
              error={codeError ?? undefined}
              autoFocus
            />
            <Button type="submit" size="lg" block loading={busy} disabled={code.length < 6}>
              tie our strings together
            </Button>
            <button type="button" onClick={() => setMode('share')} className="mx-auto flex h-11 items-center gap-1 px-3 text-[15px] text-muted tap">
              <Icon name="back" size={16} /> share my code instead
            </button>
          </m.form>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Waiting state: one softly breathing periwinkle dot (CSS; pauses when hidden / reduced motion). */
function WaitingLine() {
  return (
    <div className="flex items-center justify-center gap-2.5 text-[14px] text-muted" role="status">
      <span className="relative inline-flex size-2" aria-hidden>
        <span className="breathe absolute inset-0 rounded-full bg-them/40" style={{ transform: 'scale(1.8)' }} />
        <span className="relative size-full rounded-full bg-them" />
      </span>
      we&apos;ll let you know the moment they join
    </div>
  );
}
