'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { cx } from '@/components/ui/cx';
import { AppBar } from '@/components/shell/AppBar';
import { local } from '@/lib/storage';
import { haptic } from '@/lib/haptics';
import { t } from '@/styles/motion';
import { EmojiPicker } from '../EmojiPicker';
import { InvitePanel } from '../InvitePanel';
import { ONBOARDING_SEEN_KEY } from '../PairNudge';
import { StringsConnected } from '../StringsConnected';
import { TimezoneSelect, detectTimezone, prettyZone } from '../TimezoneSelect';
import { portalApi, type PersonLite } from '../lib/api';
import { useCalmMotion } from '../MotionPrefs';

type Step = 'joined' | 'you' | 'where' | 'invite' | 'connected';

export interface OnboardingFlowProps {
  me: { id: string; displayName: string; emoji: string; timezone: string };
  partner: PersonLite | null;
  invite: { code: string; expiresAt: string } | null;
  /** arrived from /join → signup, already paired */
  joined: boolean;
  /** jump straight to "I have a code" */
  withCode?: boolean;
}

/**
 * Warm, skippable onboarding (PLAN §2.3):
 *   (joined: strings connected) → your name & emoji → where you are → invite your person
 *   (code, share link, or their code) → live waiting → strings connected.
 */
export function OnboardingFlow({ me, partner: initialPartner, invite, joined, withCode }: OnboardingFlowProps) {
  const router = useRouter();
  const calm = useCalmMotion();
  const [partner, setPartner] = useState<PersonLite | null>(initialPartner);
  const steps: Step[] = useMemo(() => {
    const base: Step[] = ['you', 'where'];
    if (joined && initialPartner) return ['joined', ...base];
    return initialPartner ? base : [...base, 'invite'];
  }, [joined, initialPartner]);
  const [step, setStep] = useState<Step>(withCode && !initialPartner ? 'invite' : steps[0]);
  const [dir, setDir] = useState(1);

  const [name, setName] = useState(me.displayName);
  const [emoji, setEmoji] = useState(me.emoji || '🌙');
  const [tz, setTz] = useState(me.timezone && me.timezone !== 'UTC' ? me.timezone : 'UTC');
  const [detected, setDetected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    local.set(ONBOARDING_SEEN_KEY, Date.now());
    const d = detectTimezone();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only detection
    setDetected(d);
    if (!me.timezone || me.timezone === 'UTC') setTz(d);
  }, [me.timezone]);

  const go = (s: Step) => {
    setDir(steps.indexOf(s) >= steps.indexOf(step) ? 1 : -1);
    setStep(s);
    setError(null);
  };

  const finish = () => {
    router.replace('/home');
    router.refresh();
  };

  const nameErr = !name.trim() ? 'what should your person call you?' : name.trim().length > 30 ? 'keep it under 31 characters' : null;

  const saveProfile = async (next: () => void) => {
    setSaving(true);
    setError(null);
    try {
      await portalApi.patchProfile({ displayName: name.trim(), emoji, timezone: tz });
      haptic('press');
      next();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const afterWhere = () => (partner ? finish() : go('invite'));
  const idx = Math.max(0, steps.indexOf(step === 'connected' ? 'invite' : step));
  const showDots = step !== 'connected' && step !== 'joined';

  const slide = calm
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { opacity: 0, x: 24 * dir }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -24 * dir } };

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar
        back={step !== steps[0] && step !== 'connected' ? true : undefined}
        onBack={() => go(steps[Math.max(0, idx - 1)])}
        title={
          showDots ? (
            <span className="flex items-center justify-center gap-1.5" aria-label={`step ${idx + 1} of ${steps.length}`}>
              {steps
                .filter((s) => s !== 'joined')
                .map((s, i) => (
                  <m.span
                    key={s}
                    className={cx('h-1.5 rounded-full', i <= idx - (steps[0] === 'joined' ? 1 : 0) ? 'bg-ink' : 'bg-line')}
                    animate={{ width: i === idx - (steps[0] === 'joined' ? 1 : 0) ? 22 : 6 }}
                    transition={t.base}
                  />
                ))}
            </span>
          ) : null
        }
        right={
          step !== 'connected' && step !== 'joined' ? (
            <Link href="/home" className="flex h-11 items-center px-3 text-[15px] text-muted tap">
              skip
            </Link>
          ) : undefined
        }
      />

      <div className="relative flex flex-1 flex-col overflow-x-hidden px-6">
        <AnimatePresence mode="wait" initial={false}>
          <m.section key={step} {...slide} transition={t.base} className="flex flex-1 flex-col pt-4" style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
            {step === 'joined' && partner && (
              <>
                <div className="flex flex-1 flex-col items-center justify-center">
                  <StringsConnected myEmoji={emoji} theirEmoji={partner.emoji} theirName={partner.displayName} />
                </div>
                <Button size="lg" block onClick={() => go('you')}>
                  lovely. a couple of quick things →
                </Button>
              </>
            )}

            {step === 'you' && (
              <>
                <h1 className="font-display font-soft text-[30px] leading-[1.1] text-ink">what should your person call you?</h1>
                <p className="mt-2 text-[15px] text-muted">a name and a little emoji. you can change both later.</p>
                <div className="mt-6 flex items-center gap-4">
                  <Avatar emoji={emoji} name={name} size="xl" who="you" />
                  <Input
                    label="your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={30}
                    autoComplete="nickname"
                    enterKeyHint="next"
                    className="flex-1"
                    error={name ? (nameErr ?? undefined) : undefined}
                  />
                </div>
                <div className="mt-6">
                  <EmojiPicker value={emoji} onChange={setEmoji} />
                </div>
                <div className="mt-auto flex flex-col gap-3 pt-8">
                  {error && (
                    <p role="alert" className="text-center text-[14px] text-you-ink">
                      {error}
                    </p>
                  )}
                  <Button size="lg" block disabled={!!nameErr} onClick={() => go('where')}>
                    that&apos;s me →
                  </Button>
                </div>
              </>
            )}

            {step === 'where' && (
              <>
                <h1 className="font-display font-soft text-[30px] leading-[1.1] text-ink">where are you right now?</h1>
                <p className="mt-2 text-[15px] text-muted">so your person knows if it&apos;s breakfast or bedtime for you.</p>
                <div className="mt-6 flex flex-col gap-3">
                  {detected && detected !== tz && (
                    <button type="button" onClick={() => setTz(detected)} className="self-start rounded-full bg-surface-2 px-4 py-2 text-[14px] text-ink tap">
                      use {prettyZone(detected)} (detected)
                    </button>
                  )}
                  {detected && detected === tz && <p className="text-[14px] text-ok">✓ detected from this device</p>}
                  <TimezoneSelect value={tz} onChange={setTz} />
                </div>
                <div className="mt-auto flex flex-col gap-3 pt-8">
                  {error && (
                    <p role="alert" className="text-center text-[14px] text-you-ink">
                      {error}
                    </p>
                  )}
                  <Button size="lg" block loading={saving} onClick={() => saveProfile(afterWhere)}>
                    {partner ? 'all set, take me home →' : 'looks right →'}
                  </Button>
                </div>
              </>
            )}

            {step === 'invite' && (
              <>
                <h1 className="font-display font-soft text-[30px] leading-[1.1] text-ink">invite your person</h1>
                <p className="mt-2 text-[15px] text-muted">tincan is for exactly two. send them your code or link.</p>
                <InvitePanel
                  className="mt-6"
                  userId={me.id}
                  myName={name.trim() || me.displayName}
                  initialInvite={invite}
                  startWithCode={withCode}
                  onPaired={(p) => {
                    setPartner(p);
                    setStep('connected');
                  }}
                />
                <div className="mt-auto pt-6 text-center">
                  <Link href="/games/path" className="inline-flex h-11 items-center px-3 text-[14px] text-muted tap">
                    skip for now · solo puzzles are always open
                  </Link>
                </div>
              </>
            )}

            {step === 'connected' && (
              <>
                <div className="flex flex-1 flex-col items-center justify-center">
                  <StringsConnected myEmoji={emoji} theirEmoji={partner?.emoji ?? '🌷'} theirName={partner?.displayName ?? 'your person'} />
                </div>
                <Button size="lg" block onClick={finish}>
                  go home together →
                </Button>
              </>
            )}
          </m.section>
        </AnimatePresence>
      </div>
    </div>
  );
}
