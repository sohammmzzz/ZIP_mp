/**
 * PWA helpers (PLAN §8.6): platform detection, install prompt capture, install-card eligibility,
 * and the service-worker update flow (no skipWaiting by default; refresh toast; deferral in matches).
 */
import { KEYS, local } from './storage';

/* ───────────────────────── platform ───────────────────────── */

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const nav = navigator as Navigator & { standalone?: boolean };
    return nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // iPadOS 13+ reports itself as Mac; detect touch.
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && navigator.maxTouchPoints > 1);
}

export function isIPad(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iPad/.test(ua) || (ua.includes('Mac') && navigator.maxTouchPoints > 1);
}

/** Instagram, Facebook, WhatsApp, Line, TikTok, etc. They can't install PWAs. */
export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /FBAN|FBAV|Instagram|WhatsApp|Line\/|TikTok|Snapchat|Twitter|LinkedInApp|GSA\//i.test(navigator.userAgent);
}

export function isIOSSafari(): boolean {
  if (!isIOS() || isInAppBrowser()) return false;
  const ua = navigator.userAgent;
  // Chrome/Firefox/Edge on iOS identify as CriOS/FxiOS/EdgiOS and can't add-to-home-screen the same way (iOS < 16.4).
  return /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

/* ───────────────────────── install prompt ───────────────────────── */

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<() => void>();
let captureStarted = false;

/** Call once at app start (PwaProvider does). Keeps the `beforeinstallprompt` event for later. */
export function captureInstallPrompt(): () => void {
  if (typeof window === 'undefined' || captureStarted) return () => {};
  captureStarted = true;
  const onPrompt = (e: Event) => {
    e.preventDefault();
    deferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((l) => l());
  };
  const onInstalled = () => {
    deferredPrompt = null;
    local.set(KEYS.installed, Date.now());
    promptListeners.forEach((l) => l());
  };
  window.addEventListener('beforeinstallprompt', onPrompt);
  window.addEventListener('appinstalled', onInstalled);
  return () => {
    captureStarted = false;
    window.removeEventListener('beforeinstallprompt', onPrompt);
    window.removeEventListener('appinstalled', onInstalled);
  };
}

export function hasInstallPrompt(): boolean {
  return deferredPrompt !== null;
}

export function onInstallPromptChange(cb: () => void): () => void {
  promptListeners.add(cb);
  return () => promptListeners.delete(cb);
}

/** Shows the native install dialog. Must be called from a user gesture. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const p = deferredPrompt;
  if (!p) return 'unavailable';
  deferredPrompt = null;
  try {
    await p.prompt();
    const { outcome } = await p.userChoice;
    if (outcome === 'accepted') local.set(KEYS.installed, Date.now());
    promptListeners.forEach((l) => l());
    return outcome;
  } catch {
    return 'unavailable';
  }
}

/* ───────────────────────── install card eligibility ───────────────────────── */

const DAY = 24 * 60 * 60 * 1000;

/** Mark the user as eligible for the install card (after the first finished game, or after pairing). */
export function markInstallEligible(): void {
  if (!local.get<number | null>(KEYS.installEligible, null)) local.set(KEYS.installEligible, Date.now());
}

export function isInstallEligible(): boolean {
  return local.get<number | null>(KEYS.installEligible, null) !== null;
}

export function snoozeInstall(days = 14): void {
  local.set(KEYS.installSnoozeUntil, Date.now() + days * DAY);
}

export function isInstallSnoozed(): boolean {
  return local.get<number>(KEYS.installSnoozeUntil, 0) > Date.now();
}

export type InstallMode = 'prompt' | 'ios' | 'in-app' | null;

/** Which install affordance (if any) should be offered right now. */
export function installMode(): InstallMode {
  if (typeof window === 'undefined' || isStandalone()) return null;
  if (isInAppBrowser()) return 'in-app';
  if (deferredPrompt) return 'prompt';
  if (isIOSSafari()) return 'ios';
  return null;
}

/* ───────────────────────── update flow ───────────────────────── */

let updateReady = false;
let updateDeferred = false;
let applyFn: (() => void) | null = null;
const updateListeners = new Set<() => void>();

function emitUpdate() {
  updateListeners.forEach((l) => l());
}

/** Called by the PWA provider when a new service worker is waiting. */
export function setUpdateReady(apply: () => void): void {
  updateReady = true;
  applyFn = apply;
  emitUpdate();
}

/** True when the refresh toast should be visible. */
export function shouldShowUpdate(): boolean {
  return updateReady && !updateDeferred;
}

/** During a match: `deferUpdates(true)`; the toast waits until `deferUpdates(false)`. */
export function deferUpdates(deferred: boolean): void {
  updateDeferred = deferred;
  emitUpdate();
}

export function onUpdateChange(cb: () => void): () => void {
  updateListeners.add(cb);
  return () => updateListeners.delete(cb);
}

/** Activate the waiting worker (SKIP_WAITING) and reload when it takes control. */
export function applyUpdate(): void {
  if (applyFn) applyFn();
  else if (typeof location !== 'undefined') location.reload();
}

/* ───────────────────────── version gate ───────────────────────── */

export const APP_VERSION: string = process.env.NEXT_PUBLIC_APP_VERSION || '0.1.0';

/** Semver-ish compare: returns true if `APP_VERSION` < `minClientVersion`. */
export function isClientOutdated(minClientVersion: string | null | undefined, current = APP_VERSION): boolean {
  if (!minClientVersion) return false;
  const a = current.split('.').map((n) => parseInt(n, 10) || 0);
  const b = minClientVersion.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}

/** Force the update toast (e.g. when /api/time says this client is too old). */
export function forceUpdatePrompt(): void {
  if (!updateReady) setUpdateReady(() => location.reload());
}
