'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { AppBar } from '@/components/shell/AppBar';
import { PageTransition } from '@/components/shell/PageTransition';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { canVibrate, haptic } from '@/lib/haptics';
import { APP_VERSION } from '@/lib/pwa';
import { clearPack } from '@/lib/offline-pack';
import type { ThemePref } from '@/lib/storage';
import { spring, t } from '@/styles/motion';
import { EmojiPicker } from '../EmojiPicker';
import { TimezoneSelect, detectTimezone, prettyZone } from '../TimezoneSelect';
import { portalApi } from '../lib/api';
import { clink } from '../lib/clink';
import { getPortalPrefs, setPortalPrefs, type PortalPrefs } from '../lib/prefs';
import { formatDay } from '../lib/time';

export interface SettingsScreenProps {
  me: { username: string; displayName: string; emoji: string; timezone: string };
  partner: { displayName: string; emoji: string } | null;
  pairedAt: string | null;
}

/** /settings: profile, look & feel, your person (unpair), log out. */
export function SettingsScreen({ me, partner, pairedAt }: SettingsScreenProps) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(me.displayName);
  const [emoji, setEmoji] = useState(me.emoji);
  const [tz, setTz] = useState(me.timezone);
  const [saved, setSaved] = useState({ name: me.displayName, emoji: me.emoji, tz: me.timezone });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [prefs, setPrefsState] = useState<PortalPrefs | null>(null);
  const [unpairOpen, setUnpairOpen] = useState(false);
  const [unpairing, setUnpairing] = useState(false);
  const [unpairErr, setUnpairErr] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [detected, setDetected] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read browser prefs once
    setPrefsState(getPortalPrefs());
    setDetected(detectTimezone());
  }, []);

  const dirty = name.trim() !== saved.name || emoji !== saved.emoji || tz !== saved.tz;
  const nameErr = !name.trim() ? 'what should your person call you?' : name.trim().length > 30 ? 'keep it under 31 characters' : null;

  const save = async () => {
    if (nameErr) return;
    setSaving(true);
    setErr(null);
    try {
      const r = await portalApi.patchProfile({ displayName: name.trim(), emoji, timezone: tz });
      setSaved({ name: r.profile.displayName, emoji: r.profile.emoji, tz: r.profile.timezone });
      haptic('press');
      toast.show({ id: 'profile', title: 'saved', leading: emoji, tone: 'ok', duration: 2200 });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const update = (patch: Partial<PortalPrefs>) => setPrefsState(setPortalPrefs(patch));

  const unpair = async () => {
    setUnpairing(true);
    setUnpairErr(null);
    try {
      await portalApi.unpair();
      setUnpairOpen(false);
      toast.show({ title: 'unpaired', description: 'your history stays safe in "history".', leading: '🪡' });
      router.replace('/home');
      router.refresh();
    } catch (e) {
      setUnpairErr((e as Error).message);
      setUnpairing(false);
    }
  };

  const logout = async () => {
    setLoggingOut(true);
    try {
      await portalApi.logout();
    } catch {
      /* clear locally anyway */
    }
    void clearPack();
    router.replace('/');
    router.refresh();
  };

  return (
    <div className="flex min-h-screen-d flex-col">
      <AppBar back="/us" title="settings" />
      <PageTransition className="flex flex-1 flex-col gap-6 px-4 pb-8">
        {/* profile */}
        <Section title="you">
          <Card className="flex flex-col gap-4">
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => setEmojiOpen(true)} className="relative rounded-full tap" aria-label={`change emoji (now ${emoji})`}>
                <Avatar emoji={emoji} name={name} size="xl" who="you" />
                <span className="absolute -bottom-1 -right-1 rounded-full bg-surface px-2 py-0.5 text-[11px] text-muted shadow-soft ring-1 ring-line">edit</span>
              </button>
              <Input label="display name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} className="flex-1" error={nameErr ?? undefined} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="px-1 text-[14px] font-medium text-ink" htmlFor="tz">
                timezone
              </label>
              <TimezoneSelect id="tz" value={tz} onChange={setTz} />
              {detected && detected !== tz && (
                <button type="button" onClick={() => setTz(detected)} className="self-start px-1 text-[13px] text-them-ink underline decoration-them/40 underline-offset-4 tap">
                  this device says {prettyZone(detected)}. use that?
                </button>
              )}
            </div>
            <AnimatePresence initial={false}>
              {(dirty || err) && (
                <m.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={t.base} className="flex flex-col gap-2 overflow-hidden">
                  {err && (
                    <p role="alert" className="text-[14px] text-you-ink">
                      {err}
                    </p>
                  )}
                  <Button block loading={saving} disabled={!!nameErr || !dirty} onClick={save}>
                    save changes
                  </Button>
                </m.div>
              )}
            </AnimatePresence>
            <p className="px-1 text-[13px] text-muted">@{me.username}</p>
          </Card>
        </Section>

        {/* look & feel */}
        <Section title="look & feel">
          <Card className="flex flex-col gap-4">
            <Row label="theme">
              <Segmented<ThemePref>
                className="w-[210px]"
                label="theme"
                value={prefs?.theme ?? 'system'}
                onChange={(v) => update({ theme: v })}
                options={[
                  { value: 'system', label: 'auto' },
                  { value: 'light', label: 'light' },
                  { value: 'dark', label: 'dark' },
                ]}
              />
            </Row>
            <Row label="motion" hint="calm turns movement into gentle fades">
              <Segmented<'system' | 'reduce'>
                className="w-[160px]"
                label="motion"
                value={prefs?.motion ?? 'system'}
                onChange={(v) => update({ motion: v })}
                options={[
                  { value: 'system', label: 'auto' },
                  { value: 'reduce', label: 'calm' },
                ]}
              />
            </Row>
            <Row label="sounds" hint="tiny ticks and a clink. off by default">
              <Switch
                label="sounds"
                on={!!prefs?.sound}
                onChange={(v) => {
                  update({ sound: v });
                  if (v) setTimeout(clink, 50);
                }}
              />
            </Row>
            <Row label="vibration" hint={canVibrateSafe() ? 'little taps while you play' : "your phone doesn't support it, but sounds can stand in"}>
              <Switch
                label="vibration"
                on={!!prefs?.haptics}
                onChange={(v) => {
                  update({ haptics: v });
                  if (v) setTimeout(() => haptic('checkpoint'), 50);
                }}
              />
            </Row>
          </Card>
        </Section>

        {/* your person */}
        <Section title="your person">
          <Card className="flex flex-col gap-3">
            {partner ? (
              <>
                <div className="flex items-center gap-3">
                  <Avatar emoji={partner.emoji} name={partner.displayName} who="them" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[17px] font-medium text-ink">{partner.displayName}</p>
                    <p className="text-[13px] text-muted">{pairedAt ? `connected since ${formatDay(pairedAt)}` : 'connected'}</p>
                  </div>
                </div>
                <Button variant="quiet" className="self-start px-0 text-[15px] underline" onClick={() => setUnpairOpen(true)}>
                  unpair…
                </Button>
              </>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <p className="text-[15px] text-muted">no one yet.</p>
                <Link href="/us" className="rounded-full bg-surface-2 px-4 py-2.5 text-[15px] font-medium text-ink tap">
                  invite
                </Link>
              </div>
            )}
          </Card>
        </Section>

        <div className="flex flex-col gap-2">
          <Button variant="secondary" size="lg" block loading={loggingOut} onClick={logout}>
            log out
          </Button>
          <p className="text-center text-[12px] text-faint">tincan {APP_VERSION}</p>
        </div>
      </PageTransition>

      <Sheet open={emojiOpen} onClose={() => setEmojiOpen(false)} title="pick your emoji">
        <div className="pb-2">
          <EmojiPicker
            value={emoji}
            onChange={(e) => {
              setEmoji(e);
              setTimeout(() => setEmojiOpen(false), 180);
            }}
          />
        </div>
      </Sheet>

      <Sheet
        open={unpairOpen}
        onClose={() => !unpairing && setUnpairOpen(false)}
        dismissible={!unpairing}
        title={`unpair from ${partner?.displayName ?? 'your person'}?`}
        description="the string gets untied. your race history stays, and you can pair again with a new code anytime."
      >
        <div className="flex flex-col gap-3 pb-2 pt-2">
          {unpairErr && (
            <p role="alert" className="text-center text-[14px] text-you-ink">
              {unpairErr}
            </p>
          )}
          <Button size="lg" block variant="secondary" onClick={() => setUnpairOpen(false)} disabled={unpairing}>
            keep us connected
          </Button>
          <Button size="lg" block variant="ghost" className="text-you-ink" loading={unpairing} onClick={unpair}>
            yes, unpair
          </Button>
        </div>
      </Sheet>
    </div>
  );
}

function canVibrateSafe() {
  try {
    return canVibrate();
  } catch {
    return false;
  }
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-[13px] uppercase tracking-[0.16em] text-muted">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[16px] text-ink">{label}</p>
        {hint && <p className="text-[12px] leading-snug text-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={cx('relative flex h-11 w-[60px] items-center rounded-full px-1 tap transition-colors duration-150', on ? 'bg-ok' : 'bg-surface-2 ring-1 ring-line')}
    >
      <m.span className="block size-[34px] rounded-full bg-surface shadow-soft" animate={{ x: on ? 18 : 0 }} transition={spring.snappy} />
    </button>
  );
}
