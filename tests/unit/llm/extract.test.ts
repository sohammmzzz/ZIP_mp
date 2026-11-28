import { describe, expect, it } from 'vitest';
import { extractJson } from '@/server/llm/schema';
import { parseDurationSeconds, parseRateLimitHeaders, retryAfterFrom } from '@/server/llm/provider';

describe('extractJson', () => {
  it('parses plain JSON', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
  });
  it('strips code fences', () => {
    expect(extractJson('Here you go:\n```json\n{"a":[1,2]}\n```\nthanks')).toEqual({ a: [1, 2] });
  });
  it('strips <think> blocks (including braces inside them)', () => {
    expect(extractJson('<think>maybe {"a":0} or {b}</think>\n{"a":2}')).toEqual({ a: 2 });
  });
  it('handles an unterminated-open think block that only has a closing tag', () => {
    expect(extractJson('reasoning {x} ...</think>{"ok":true}')).toEqual({ ok: true });
  });
  it('extracts the first balanced object from surrounding prose', () => {
    expect(extractJson('Sure! {"s":"has } brace","n":{"m":1}} trailing {"other":1}')).toEqual({ s: 'has } brace', n: { m: 1 } });
  });
  it('tolerates trailing commas', () => {
    expect(extractJson('{"a":[1,2,],}')).toEqual({ a: [1, 2] });
  });
  it('returns null for garbage, arrays and truncated JSON', () => {
    expect(extractJson('no json here')).toBeNull();
    expect(extractJson('')).toBeNull();
    expect(extractJson('[1,2,3]')).toBeNull();
    expect(extractJson('{"a": [1, 2')).toBeNull();
  });
});

describe('rate-limit header parsing', () => {
  it('parses Groq-style durations', () => {
    expect(parseDurationSeconds('2m59.56s')).toBeCloseTo(179.56);
    expect(parseDurationSeconds('7.66s')).toBeCloseTo(7.66);
    expect(parseDurationSeconds('120ms')).toBeCloseTo(0.12);
    expect(parseDurationSeconds('30')).toBe(30);
    expect(parseDurationSeconds(undefined)).toBeUndefined();
  });
  it('derives retry-after from headers', () => {
    const h = new Headers({ 'x-ratelimit-remaining-tokens': '0', 'x-ratelimit-reset-tokens': '22.9s', 'x-ratelimit-limit-tokens': '8000' });
    const info = parseRateLimitHeaders(h);
    expect(info.limitTokens).toBe(8000);
    expect(retryAfterFrom(info)).toBe(23);
    expect(retryAfterFrom(parseRateLimitHeaders(new Headers({ 'retry-after': '5' })))).toBe(5);
    expect(retryAfterFrom({}, 30)).toBe(30);
  });
});
