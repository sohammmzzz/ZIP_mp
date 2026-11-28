/**
 * Create or update an admin account (PLAN §7.1).
 *
 *   npm run admin:create -- --username boss            # prompts for the password
 *   npm run admin:create -- boss
 *   ADMIN_USERNAME=boss ADMIN_PASSWORD=… npm run admin:create
 *
 * Email: `${username}@admin.${AUTH_EMAIL_DOMAIN}`; app_metadata { role: 'admin' }; email confirmed.
 * Admins get NO profile row (the auth trigger skips role=admin), so they can't be partnered or play.
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (loaded from .env.local / .env).
 */
import { createClient, type User } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { createInterface } from 'node:readline';
import { PASSWORD_MAX, normalizeUsername, toAdminEmail, validateUsername } from '../src/lib/auth/username';

config({ path: ['.env.local', '.env'], quiet: true });

const ADMIN_PASSWORD_MIN = 10;

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  if (i >= 0) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`${flag}=`));
  return eq?.slice(flag.length + 1);
}

function positional(): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) {
      if (!args[i].includes('=')) i++; // skip flag value
      continue;
    }
    return args[i];
  }
  return undefined;
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    const rlAny = rl as unknown as { _writeToOutput?: (s: string) => void; output: NodeJS.WriteStream };
    let muted = false;
    rlAny._writeToOutput = (s: string) => {
      if (!muted) rlAny.output.write(s);
      else if (s.includes('\n') || s.includes('\r')) rlAny.output.write('\n');
    };
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
    muted = true;
  });
}

async function findUserByEmail(
  admin: ReturnType<typeof createClient>['auth']['admin'],
  email: string,
): Promise<User | null> {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === email);
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error('Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env');
    process.exit(1);
  }

  const username = normalizeUsername(argValue('--username') ?? positional() ?? process.env.ADMIN_USERNAME ?? '');
  const usernameErr = validateUsername(username);
  if (usernameErr) {
    console.error(`Invalid admin username "${username}": ${usernameErr}`);
    console.error('Usage: npm run admin:create -- --username <name>');
    process.exit(1);
  }

  let password = process.env.ADMIN_PASSWORD ?? '';
  if (!password) {
    if (!process.stdin.isTTY) {
      console.error('Set ADMIN_PASSWORD or run in an interactive terminal to be prompted.');
      process.exit(1);
    }
    password = await promptHidden(`Password for admin "${username}": `);
    const again = await promptHidden('Repeat password: ');
    if (password !== again) {
      console.error('Passwords did not match.');
      process.exit(1);
    }
  }
  if (password.length < ADMIN_PASSWORD_MIN || password.length > PASSWORD_MAX) {
    console.error(`Admin passwords must be ${ADMIN_PASSWORD_MIN}–${PASSWORD_MAX} characters.`);
    process.exit(1);
  }

  const email = toAdminEmail(username);
  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const admin = supabase.auth.admin;

  const existing = await findUserByEmail(admin, email);
  if (existing) {
    const { error } = await admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      app_metadata: { ...(existing.app_metadata ?? {}), role: 'admin' },
    });
    if (error) throw error;
    console.log(`Updated admin "${username}" (${email}), id ${existing.id}.`);
  } else {
    const { data, error } = await admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: 'admin' },
      user_metadata: { admin_username: username },
    });
    if (error) throw error;
    console.log(`Created admin "${username}" (${email}), id ${data.user?.id}.`);
  }
  console.log('Log in at /admin/login with the username (not the email).');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
