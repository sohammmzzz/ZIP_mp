/**
 * Username rules + synthetic email mapping. Pure (safe for client and server).
 * Players:  `${username}@${AUTH_EMAIL_DOMAIN}`
 * Admins:   `${username}@admin.${AUTH_EMAIL_DOMAIN}`
 */

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 72;
export const DISPLAY_NAME_MAX = 30;

const DEFAULT_DOMAIN = 'users.tincan.invalid';

/** Trim, strip a leading "@", lowercase. */
export function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

/** Returns a friendly error message, or null when valid. Expects a normalized username. */
export function validateUsername(username: string): string | null {
  if (username.length < USERNAME_MIN) return `usernames need at least ${USERNAME_MIN} characters`;
  if (username.length > USERNAME_MAX) return `usernames can be at most ${USERNAME_MAX} characters`;
  if (!USERNAME_RE.test(username)) return 'use only letters, numbers and _';
  return null;
}

export function isValidUsername(username: string): boolean {
  return USERNAME_RE.test(username);
}

function emailDomain(domain?: string): string {
  return (domain || process.env.AUTH_EMAIL_DOMAIN || DEFAULT_DOMAIN).trim().toLowerCase();
}

/** Synthetic email for a player. */
export function toEmail(username: string, domain?: string): string {
  return `${normalizeUsername(username)}@${emailDomain(domain)}`;
}

/** Synthetic email for an admin (separate namespace, can never collide with a player). */
export function toAdminEmail(username: string, domain?: string): string {
  return `${normalizeUsername(username)}@admin.${emailDomain(domain)}`;
}
