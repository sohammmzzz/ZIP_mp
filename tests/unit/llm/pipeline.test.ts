import { describe, expect, it } from 'vitest';
import { generateLevels, type AttemptRecord } from '@/server/levels/pipeline';
import { InvalidOutputError, RateLimitedError, type CompleteRequest, type CompleteResult, type LlmProvider, type ProviderId } from '@/server/llm/provider';

function fakeProvider(id: ProviderId, replies: (string | Error | ((req: CompleteRequest) => string))[]): LlmProvider & { calls: CompleteRequest[] } {
  const calls: CompleteRequest[] = [];
  return {
    id,
    model: `${id}-fake`,
    calls,
    async complete(req): Promise<CompleteResult> {
      calls.push(req);
      const r = replies.shift() ?? '{}';
      if (r instanceof Error) throw r;
      const text = typeof r === 'function' ? r(req) : r;
      return { text, usage: { promptTokens: 100, completionTokens: 50, reasoningTokens: 10, totalTokens: 150 }, latencyMs: 5, provider: id, model: `${id}-fake`, rateLimit: {} };
    },
  };
}

/** Every step is a checkpoint → trivially unique. */
const allCheckpoints = (req: CompleteRequest) => {
  const n = Number(/1\.\.(\d+)\)/.exec(req.messages[1].content)?.[1] ?? 36);
  return JSON.stringify({ difficulty: 'easy', checkpoints: Array.from({ length: n }, (_, i) => i + 1), walls: [] });
};

describe('generateLevels', () => {
  it('retries with feedback after a bad reply, logs attempts, and returns provenance', async () => {
    const groq = fakeProvider('groq', ['not json at all', allCheckpoints]);
    const attempts: AttemptRecord[] = [];
    const res = await generateLevels({
      size: 5,
      difficulty: 'easy',
      count: 1,
      mode: 'guided',
      providerOrder: ['groq'],
      maxAttempts: 3,
      deps: { providers: { groq }, allowRelabel: () => true, onAttempt: (a) => void attempts.push(a), onAccepted: async () => ({ id: 'lvl-1', code: 'E5-0001' }), seed: 1 },
    });
    expect(res.levels).toHaveLength(1);
    expect(res.attempts.map((a) => a.outcome)).toEqual(['invalid_json', 'accepted']);
    expect(attempts).toHaveLength(2);
    expect(attempts[1].level_id).toBe('lvl-1');
    expect(groq.calls[1].messages.at(-1)?.content).toMatch(/validator rejected/);
    const lvl = res.levels[0];
    expect(lvl).toMatchObject({ provider: 'groq', model: 'groq-fake', prompt_version: 'v1.1', gen_mode: 'guided', attempts: 2, total_tokens: 300, id: 'lvl-1' });
    expect(res.tokens).toBe(300);
  });

  it('falls through to the next provider on 429 and records rate_limited', async () => {
    const groq = fakeProvider('groq', [new RateLimitedError('groq', 600, {}, 'tpm')]);
    const nim = fakeProvider('nim', [allCheckpoints]);
    const cooldowns: [string, number][] = [];
    const res = await generateLevels({
      size: 5,
      difficulty: 'easy',
      count: 1,
      mode: 'guided',
      providerOrder: ['groq', 'nim'],
      maxAttempts: { groq: 3, nim: 2 },
      deps: { providers: { groq, nim }, allowRelabel: () => true, onRateLimited: (p, s) => void cooldowns.push([p, s]), seed: 2 },
    });
    expect(res.attempts.map((a) => `${a.provider}:${a.outcome}`)).toEqual(['groq:rate_limited', 'nim:accepted']);
    expect(cooldowns).toEqual([['groq', 600]]);
    expect(res.levels[0].provider).toBe('nim');
  });

  it('gates the failed_generation of a provider-side JSON validation error', async () => {
    const text = JSON.stringify({ difficulty: 'easy', checkpoints: Array.from({ length: 25 }, (_, i) => i + 1), walls: [] });
    const groq = fakeProvider('groq', [new InvalidOutputError('groq', 'Failed to validate JSON', text, 10)]);
    const res = await generateLevels({ size: 5, difficulty: 'easy', count: 1, mode: 'guided', providerOrder: ['groq'], maxAttempts: 1, deps: { providers: { groq }, allowRelabel: () => true, seed: 5 } });
    expect(res.attempts.map((a) => a.outcome)).toEqual(['accepted']);
  });

  it('uses the engine fallback when providers fail', async () => {
    const groq = fakeProvider('groq', ['{}', '{}']);
    const res = await generateLevels({
      size: 5,
      difficulty: 'easy',
      count: 1,
      mode: 'guided',
      providerOrder: ['groq'],
      maxAttempts: 2,
      engineFallback: true,
      deps: { providers: { groq }, seed: 3 },
    });
    expect(res.levels).toHaveLength(1);
    expect(res.levels[0].source).toBe('engine');
    expect(res.attempts.at(-1)).toMatchObject({ provider: 'engine', outcome: 'accepted' });
  });

  it('counts a failure when everything is rejected', async () => {
    const groq = fakeProvider('groq', ['x', 'y']);
    const res = await generateLevels({ size: 5, difficulty: 'easy', count: 1, mode: 'guided', providerOrder: ['groq'], maxAttempts: 2, deps: { providers: { groq }, seed: 4 } });
    expect(res.failed).toBe(1);
    expect(res.levels).toHaveLength(0);
  });
});
