/**
 * LLM acceptance probe (no DB).
 *   npm run llm:probe -- --n 3 --size 6 --d easy --mode guided --provider groq [--effort medium] [--attempts 3]
 *                        [--gap 0] [--model <id>] [--no-relabel] [--max-tokens 4000] [--verbose]
 */
import 'dotenv/config';
import type { Difficulty } from '@/games/path/engine/types';
import { createProvidersFromEnv, type ProviderId, type ReasoningEffort } from '@/server/llm';
import { generateLevels, type GenModeSetting } from '@/server/levels/pipeline';

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : 'true';
}

async function main() {
  const n = Number(arg('n', '3'));
  const size = Number(arg('size', '6'));
  const difficulty = (arg('d', 'easy') as Difficulty);
  const mode = (arg('mode', 'guided') as GenModeSetting);
  const providerArg = arg('provider', 'groq')!;
  const providerOrder = providerArg.split(',') as ProviderId[];
  const effort = arg('effort', 'medium') as ReasoningEffort;
  const attempts = Number(arg('attempts', '3'));
  const gap = Number(arg('gap', '0'));
  const maxTokens = Number(arg('max-tokens', '4000'));
  const model = arg('model');
  const verbose = arg('verbose') === 'true';
  const relabel = arg('no-relabel') !== 'true';

  const providers = createProvidersFromEnv(providerOrder, model ? Object.fromEntries(providerOrder.map((p) => [p, model])) : {});
  const missing = providerOrder.filter((p) => !providers[p]);
  if (missing.length) throw new Error(`missing API key for: ${missing.join(', ')}`);

  const seen = new Set<string>();
  const rl: string[] = [];
  const lastRl: Record<string, unknown> = {};
  console.log(`probe: n=${n} size=${size} d=${difficulty} mode=${mode} providers=${providerOrder.join('>')} effort=${effort} attempts=${attempts} relabel=${relabel}`);
  const t0 = Date.now();
  const res = await generateLevels({
    size,
    difficulty,
    count: n,
    mode,
    providerOrder,
    maxAttempts: attempts,
    reasoningEffort: effort,
    maxTokens,
    minSecondsBetweenCalls: gap,
    maxRateLimitWaitSeconds: 90,
    deps: {
      providers,
      isDuplicate: (h) => seen.has(h),
      allowRelabel: () => relabel,
      onAccepted: async (lvl) => {
        seen.add(lvl.canonicalHash);
        return { id: `mem-${seen.size}` };
      },
      onRateLimited: (p, s) => void rl.push(`${p}:${s}s`),
      onUsage: (p, _t, h) => { lastRl[p] = h; },
      log: (m) => console.log('  ' + m),
    },
  });

  console.log('\nattempts:');
  for (const a of res.attempts) {
    console.log(
      `  L${a.level_index} #${a.attempt_no} ${a.provider}/${a.gen_mode} ${a.outcome.padEnd(14)} p=${a.prompt_tokens ?? '-'} c=${a.completion_tokens ?? '-'} r=${a.reasoning_tokens ?? '-'} ${a.latency_ms ?? '-'}ms ${a.error_detail ?? ''}`,
    );
    if (verbose && a.raw_response) console.log('    raw: ' + a.raw_response.slice(0, 600).replace(/\n/g, ' '));
  }
  console.log('\nlast rate-limit headers: ' + JSON.stringify(lastRl));
  console.log('\nlevels:');
  for (const l of res.levels) {
    console.log(
      `  ${l.difficulty}${l.relabelled ? ` (asked ${l.requestedDifficulty})` : ''} src=${l.source} cps=${l.metrics.checkpoints} walls=${l.metrics.walls} logic=${l.metrics.logicRatio} guesses=${l.metrics.guesses} score=${l.metrics.score} attempts=${l.attempts} tokens=${l.total_tokens} repairs=${l.repairs.map((r) => r.type).join(',') || '-'}`,
    );
  }
  const calls = res.attempts.filter((a) => a.provider !== 'engine' && a.outcome !== 'rate_limited' && a.outcome !== 'provider_error');
  const accepted = res.attempts.filter((a) => a.outcome === 'accepted').length;
  const inBand = res.levels.filter((l) => !l.relabelled).length;
  const lat = calls.map((a) => a.latency_ms ?? 0);
  console.log(
    `\nsummary: levels ${res.levels.length}/${n} (in requested band ${inBand}), attempts ${res.attempts.length}, per-attempt acceptance ${calls.length ? ((100 * accepted) / calls.length).toFixed(0) : 0}%, tokens ${res.tokens}, tokens/accepted ${res.levels.length ? Math.round(res.tokens / res.levels.length) : '-'}, avg latency ${lat.length ? Math.round(lat.reduce((s, x) => s + x, 0) / lat.length) : '-'}ms, wall ${Math.round((Date.now() - t0) / 1000)}s${rl.length ? `, 429s: ${rl.join(' ')}` : ''}`,
  );
}


main().catch((e) => {
  console.error('probe failed:', e instanceof Error ? e.message : e);
  process.exit(1);
});
