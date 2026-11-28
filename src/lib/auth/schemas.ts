import { z } from 'zod';
import {
  DISPLAY_NAME_MAX,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_RE,
  normalizeUsername,
} from './username';

export const usernameSchema = z
  .string({ error: 'pick a username' })
  .transform(normalizeUsername)
  .pipe(
    z
      .string()
      .min(USERNAME_MIN, `usernames need at least ${USERNAME_MIN} characters`)
      .max(USERNAME_MAX, `usernames can be at most ${USERNAME_MAX} characters`)
      .regex(USERNAME_RE, 'use only letters, numbers and _'),
  );

export const passwordSchema = z
  .string({ error: 'enter a password' })
  .min(PASSWORD_MIN, `passwords need at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `passwords can be at most ${PASSWORD_MAX} characters`);

export const displayNameSchema = z
  .string({ error: 'what should your person call you?' })
  .trim()
  .min(1, 'what should your person call you?')
  .max(DISPLAY_NAME_MAX, `keep it under ${DISPLAY_NAME_MAX + 1} characters`);

export const signupSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
  displayName: displayNameSchema.optional(),
});

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string({ error: 'enter your password' }).min(1, 'enter your password').max(PASSWORD_MAX),
});

export const inviteCodeSchema = z.object({
  code: z
    .string({ error: 'enter the code' })
    .transform((s) => s.toUpperCase().replace(/[^A-Z0-9]/g, ''))
    .pipe(z.string().length(6, 'codes are 6 characters')),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

/** First zod issue message, for `{ error }` responses. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'invalid input';
}
