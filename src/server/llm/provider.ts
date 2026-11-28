/**
 * Unified LLM provider layer (OpenAI-compatible endpoints via the `openai` package).
 * Server-side only: never import from client components. (No `server-only` import here so
 * that tsx scripts — probe / seed — can reuse it.)
 */
import OpenAI, { APIConnectionTimeoutError, APIError } from 'openai';

export type ProviderId = 'groq' | 'nim';
export type ReasoningEffort = 'low' | 'medium' | 'high';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CompleteRequest {
  messages: ChatMessage[];
  /** JSON Schema for structured output (provider uses it if supported). */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  reasoningEffort?: ReasoningEffort;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  totalTokens: number;
}

export interface RateLimitInfo {
  limitRequests?: number;
  remainingRequests?: number;
  resetRequests?: string;
  limitTokens?: number;
  remainingTokens?: number;
  resetTokens?: string;
  retryAfterSeconds?: number;
}

export interface CompleteResult {
  text: string;
  /** Reasoning text if the provider returned it separately (not used for parsing). */
  reasoning?: string;
  finishReason?: string | null;
  usage: Usage;
  latencyMs: number;
  provider: ProviderId;
  model: string;
  rateLimit: RateLimitInfo;
}

export interface LlmProvider {
  id: ProviderId;
  model: string;
  complete(req: CompleteRequest): Promise<CompleteResult>;
}

// ── Typed errors ───────────────────────────────────────────────────────────────

export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: 'rate_limited' | 'server_error' | 'timeout' | 'client_error' | 'network' | 'invalid_output',
    readonly provider: ProviderId,
    readonly status?: number,
    readonly latencyMs?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
/** Provider-side structured-output validation failed (Groq 400 json_validate_failed). Carries the raw generation if returned. */
export class InvalidOutputError extends LlmError {
  constructor(provider: ProviderId, message: string, readonly failedGeneration: string, latencyMs: number) {
    super(message, 'invalid_output', provider, 400, latencyMs);
    this.name = 'InvalidOutputError';
  }
}
export class RateLimitedError extends LlmError {
  constructor(provider: ProviderId, readonly retryAfterSeconds: number, readonly rateLimit: RateLimitInfo, message: string) {
    super(message, 'rate_limited', provider, 429);
    this.name = 'RateLimitedError';
  }
}
export class ProviderServerError extends LlmError {
  constructor(provider: ProviderId, status: number, message: string) {
    super(message, 'server_error', provider, status);
    this.name = 'ProviderServerError';
  }
}
export class ProviderTimeoutError extends LlmError {
  constructor(provider: ProviderId, latencyMs: number) {
    super(`${provider} request timed out after ${latencyMs}ms`, 'timeout', provider, undefined, latencyMs);
    this.name = 'ProviderTimeoutError';
  }
}

// ── Header parsing ─────────────────────────────────────────────────────────────

/** Parse durations like "2m59.56s", "7.66s", "120ms", "1h2m" or plain seconds into seconds. */
export function parseDurationSeconds(v: string | null | undefined): number | undefined {
  if (v == null || v === '') return undefined;
  const plain = Number(v);
  if (Number.isFinite(plain)) return plain;
  let total = 0;
  let matched = false;
  const re = /(\d+(?:\.\d+)?)(ms|h|m|s)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(v))) {
    matched = true;
    const n = Number(m[1]);
    total += m[2] === 'h' ? n * 3600 : m[2] === 'm' ? n * 60 : m[2] === 's' ? n : n / 1000;
  }
  return matched ? total : undefined;
}

function num(h: Headers | undefined, k: string): number | undefined {
  const v = h?.get(k);
  if (v == null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function parseRateLimitHeaders(h: Headers | undefined): RateLimitInfo {
  if (!h) return {};
  const info: RateLimitInfo = {
    limitRequests: num(h, 'x-ratelimit-limit-requests'),
    remainingRequests: num(h, 'x-ratelimit-remaining-requests'),
    resetRequests: h.get('x-ratelimit-reset-requests') ?? undefined,
    limitTokens: num(h, 'x-ratelimit-limit-tokens'),
    remainingTokens: num(h, 'x-ratelimit-remaining-tokens'),
    resetTokens: h.get('x-ratelimit-reset-tokens') ?? undefined,
    retryAfterSeconds: parseDurationSeconds(h.get('retry-after')),
  };
  for (const k of Object.keys(info) as (keyof RateLimitInfo)[]) if (info[k] === undefined) delete info[k];
  return info;
}

/** Best guess of how long to wait after a 429. */
export function retryAfterFrom(info: RateLimitInfo, fallbackSeconds = 30): number {
  const cands = [
    info.retryAfterSeconds,
    info.remainingTokens === 0 ? parseDurationSeconds(info.resetTokens) : undefined,
    info.remainingRequests === 0 ? parseDurationSeconds(info.resetRequests) : undefined,
  ].filter((x): x is number => typeof x === 'number' && x > 0);
  return cands.length ? Math.ceil(Math.max(...cands)) : fallbackSeconds;
}

// ── Base OpenAI-compatible provider ────────────────────────────────────────────

export interface OpenAiCompatOptions {
  id: ProviderId;
  baseURL: string;
  apiKey: string;
  model: string;
  /** How to request structured output. */
  jsonMode: 'json_schema' | 'json_object' | 'none';
  supportsReasoningEffort: boolean;
  /** Provider-specific reasoning controls (replaces reasoning_effort when given). */
  mapReasoning?: (effort: ReasoningEffort) => Record<string, unknown>;
  /** Extra body fields merged into every request. */
  extraBody?: Record<string, unknown>;
  defaultTimeoutMs?: number;
}

export class OpenAiCompatProvider implements LlmProvider {
  readonly id: ProviderId;
  readonly model: string;
  private client: OpenAI;
  constructor(private opts: OpenAiCompatOptions) {
    this.id = opts.id;
    this.model = opts.model;
    this.client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseURL, maxRetries: 0, timeout: opts.defaultTimeoutMs ?? 90_000 });
  }

  async complete(req: CompleteRequest): Promise<CompleteResult> {
    const timeoutMs = req.timeoutMs ?? this.opts.defaultTimeoutMs ?? 90_000;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const onOuterAbort = () => ac.abort();
    req.signal?.addEventListener('abort', onOuterAbort);
    const t0 = Date.now();

    const body: Record<string, unknown> = {
      model: this.model,
      messages: req.messages,
      max_completion_tokens: req.maxTokens ?? 4000,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      ...(this.opts.extraBody ?? {}),
    };
    if (req.jsonSchema && this.opts.jsonMode === 'json_schema') {
      body.response_format = { type: 'json_schema', json_schema: { name: req.jsonSchema.name, strict: true, schema: req.jsonSchema.schema } };
    } else if (req.jsonSchema && this.opts.jsonMode === 'json_object') {
      body.response_format = { type: 'json_object' };
    }
    if (req.reasoningEffort && this.opts.mapReasoning) Object.assign(body, this.opts.mapReasoning(req.reasoningEffort));
    else if (req.reasoningEffort && this.opts.supportsReasoningEffort) body.reasoning_effort = req.reasoningEffort;

    try {
      const { data, response } = await this.client.chat.completions
        .create(body as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming, { signal: ac.signal, timeout: timeoutMs })
        .withResponse();
      const latencyMs = Date.now() - t0;
      const choice = data.choices?.[0];
      const msg = choice?.message as (OpenAI.Chat.Completions.ChatCompletionMessage & { reasoning?: string; reasoning_content?: string }) | undefined;
      const u = data.usage as (OpenAI.CompletionUsage & { completion_tokens_details?: { reasoning_tokens?: number } }) | undefined;
      return {
        text: msg?.content ?? '',
        reasoning: msg?.reasoning ?? msg?.reasoning_content ?? undefined,
        finishReason: choice?.finish_reason ?? null,
        usage: {
          promptTokens: u?.prompt_tokens ?? 0,
          completionTokens: u?.completion_tokens ?? 0,
          reasoningTokens: u?.completion_tokens_details?.reasoning_tokens ?? 0,
          totalTokens: u?.total_tokens ?? (u?.prompt_tokens ?? 0) + (u?.completion_tokens ?? 0),
        },
        latencyMs,
        provider: this.id,
        model: this.model,
        rateLimit: parseRateLimitHeaders(response.headers),
      };
    } catch (e) {
      const latencyMs = Date.now() - t0;
      if (e instanceof APIConnectionTimeoutError || ac.signal.aborted || (e instanceof Error && e.name === 'AbortError')) {
        throw new ProviderTimeoutError(this.id, latencyMs);
      }
      if (e instanceof APIError) {
        const status = e.status ?? 0;
        if (status === 429) {
          const rl = parseRateLimitHeaders(e.headers ?? undefined);
          throw new RateLimitedError(this.id, retryAfterFrom(rl), rl, truncate(e.message, 300));
        }
        if (status >= 500) throw new ProviderServerError(this.id, status, truncate(e.message, 300));
        const body = e.error as { code?: string; failed_generation?: string; error?: { code?: string; failed_generation?: string } } | undefined;
        const code = body?.code ?? body?.error?.code;
        if (status === 400 && (code === 'json_validate_failed' || /failed to validate json/i.test(e.message))) {
          throw new InvalidOutputError(this.id, truncate(e.message, 300), body?.failed_generation ?? body?.error?.failed_generation ?? '', latencyMs);
        }
        if (status === 0) throw new LlmError(truncate(e.message, 300), 'network', this.id, undefined, latencyMs);
        throw new LlmError(truncate(e.message, 300), 'client_error', this.id, status, latencyMs);
      }
      throw new LlmError(truncate(e instanceof Error ? e.message : String(e), 300), 'network', this.id, undefined, latencyMs);
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', onOuterAbort);
    }
  }
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n) + '…' : s;
}
