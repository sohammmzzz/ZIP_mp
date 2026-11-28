/**
 * Seed the level pool (PLAN §6.5). Resumable: counts existing active levels per (size, difficulty)
 * and only fills what is missing.
 *
 *   npm run levels:seed -- [--per-difficulty 20] [--sizes 6,7] [--difficulties easy,medium,hard]
 *                          [--provider auto|groq|nim|engine] [--mode guided|freeform|mixed]
 *                          [--effort low|medium|high] [--min-seconds 30] [--groq-budget 170000]
 *                          [--engine-fallback] [--dry]
 *
 * --dry: no database access at all (in-memory duplicate set, nothing written); still calls the provider,
 *        so combine with `--provider engine` for a free run.
 */
import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import type { Difficulty } from '@/games/path/engine/types';
import { createProvidersFromEnv, type ProviderId, type ReasoningEffort } from '@/server/llm';
import { generateLevels, type GenModeSetting, type PipelineDeps } from '@/server/levels/pipeline';
import { countLevels, createJobRun, pipelinePersistence, updateJobRun, type Db } from '@/server/levels/store';

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : 'true';
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function main() {
  const perDifficulty = Number(arg('per-difficulty', '20'));
  const sizes = arg('sizes', '6,7')!.split(',').map(Number);
  const difficulties = arg('difficulties', 'easy,medium,hard')!.split(',') as Difficulty[];
  const providerArg = arg('provider', 'auto')!;
  const mode = arg('mode', 'guided') as GenModeSetting;
  const effort = arg('effort', 'low') as ReasoningEffort;
  const dry = arg('dry') === 'true';
  const groqBudget = Number(arg('groq-budget', '170000'));
  const engineOnly = providerArg === 'engine';
  const providerOrder: ProviderId[] = engineOnly ? [] : providerArg === 'auto' ? ['groq', 'nim'] : [providerArg as ProviderId];
  const minSeconds = arg('min-seconds') ? Number(arg('min-seconds')) : undefined;
  const engineFallback = engineOnly || arg('engine-fallback') === 'true';

  const providers = createProvidersFromEnv(providerOrder);
  for (const p of providerOrder) if (!providers[p]) throw new Error(`missing API key for ${p}`);

  let db: Db | null = null;
  if (!dry) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set (use --dry to run without the DB)');
    db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as Db;
  }

  // Targets: sizes alternate, so per-difficulty N splits as evenly as possible across sizes.
  type Bucket = { size: number; difficulty: Difficulty; target: number; have: number };
  const buckets: Bucket[] = [];
  for (const d of difficulties)
    sizes.forEach((s, i) => {
      const target = Math.floor(perDifficulty / sizes.length) + (i < perDifficulty % sizes.length ? 1 : 0);
      buckets.push({ size: s, difficulty: d, target, have: 0 });
    });
  for (const b of buckets) b.have = db ? await countLevels(db, b.size, b.difficulty) : 0;
  console.log('seed plan:', buckets.map((b) => `${b.difficulty[0].toUpperCase()}${b.size}: ${b.have}/${b.target}`).join('  '));

  const memHashes = new Set<string>();
  let groqTokens = 0;
  let backoff = 30;
  const groqUsable = () => groqTokens < groqBudget;

  // Round-robin over buckets, one level per pipeline call (clean resume, interleaved difficulties).
  for (;;) {
    const open = buckets.filter((b) => b.have < b.target);
    if (!open.length) break;
    for (const b of open) {
      let jobRunId: string | null = null;
      if (db) jobRunId = await createJobRun(db, { kind: 'seed', size: b.size, difficulty: b.difficulty, requested: 1 });
      const persistence: Pick<PipelineDeps, 'isDuplicate' | 'onAccepted' | 'onAttempt'> =
        db && jobRunId
          ? pipelinePersistence(db, jobRunId)
          : {
              isDuplicate: (h) => memHashes.has(h),
              onAccepted: async (l) => {
                memHashes.add(l.canonicalHash);
                return { id: `dry-${memHashes.size}`, code: `${l.difficulty[0].toUpperCase()}${l.size}-dry${memHashes.size}` };
              },
            };
      let rateLimited = false;
      const res = await generateLevels({
        size: b.size,
        difficulty: b.difficulty,
        count: 1,
        mode,
        providerOrder,
        maxAttempts: { groq: 3, nim: 2 },
        reasoningEffort: effort,
        maxTokens: 4000,
        minSecondsBetweenCalls: minSeconds ?? { groq: 30, nim: 3 },
        maxRateLimitWaitSeconds: 120,
        engineFallback,
        deps: {
          providers,
          ...persistence,
          // seeding fills exact buckets: only accept the requested band
          allowRelabel: () => false,
          canUseProvider: (p) => (p === 'groq' ? groqUsable() : true),
          onUsage: (p, t) => {
            if (p === 'groq') groqTokens += t;
          },
          onRateLimited: () => {
            rateLimited = true;
          },
          log: (m) => console.log(`  ${b.difficulty[0].toUpperCase()}${b.size} ${m}`),
        },
      });
      const lvl = res.levels[0];
      if (db && jobRunId) {
        await updateJobRun(db, jobRunId, {
          status: lvl ? 'succeeded' : 'failed',
          produced: res.levels.length,
          attempts: res.attempts.length,
          tokens: res.tokens,
          last_error: lvl ? null : (res.attempts.at(-1)?.error_detail ?? res.attempts.at(-1)?.outcome ?? 'no attempts'),
          finished_at: new Date().toISOString(),
        });
      }
      if (lvl) {
        (buckets.find((x) => x.size === lvl.size && x.difficulty === lvl.difficulty) ?? b).have++;
        backoff = 30;
        console.log(`+ ${lvl.code ?? ''} ${lvl.difficulty} ${lvl.size}x${lvl.size} src=${lvl.source} via ${lvl.provider} attempts=${lvl.attempts} tokens=${lvl.total_tokens}  [${b.have}/${b.target}]  groq today≈${groqTokens}`);
      } else {
        console.log(`- failed ${b.difficulty} ${b.size}x${b.size} (${res.attempts.map((a) => a.outcome).join(',') || 'no provider available'})`);
        if (rateLimited || res.attempts.length === 0) {
          if (!engineFallback && providerOrder.every((p) => p === 'groq') && !groqUsable()) {
            console.log('groq budget reached; stopping. Re-run tomorrow or with --provider nim.');
            return;
          }
          console.log(`  backing off ${backoff}s`);
          await sleep(backoff * 1000 * (0.8 + Math.random() * 0.4));
          backoff = Math.min(900, backoff * 2);
        }
      }
    }
  }
  console.log('seed complete:', buckets.map((b) => `${b.difficulty[0].toUpperCase()}${b.size}: ${b.have}/${b.target}`).join('  '));
}

main().catch((e) => {
  console.error('seed failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
