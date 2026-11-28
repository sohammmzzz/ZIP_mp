import { OpenAiCompatProvider, type LlmProvider, type ReasoningEffort } from './provider';

export const NIM_BASE_URL = 'https://integrate.api.nvidia.com/v1';
/** Verified 2026-11-29: both respond in ~1–2s for tiny calls and accept json_schema response_format. */
export const NIM_DEFAULT_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';
export const NIM_ALT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

/**
 * Nemotron ignores `reasoning_effort` and, with thinking on, reasons until max_tokens (measured: 4000
 * reasoning tokens, 45–85s, no answer). Thinking is controlled via chat_template_kwargs instead:
 *   low    → thinking off (≈60 completion tokens, ~1.5s)
 *   medium → thinking on, reasoning_budget 1500 (~18s)
 *   high   → thinking on, reasoning_budget 3000
 */
export function nimReasoning(effort: ReasoningEffort): Record<string, unknown> {
  if (effort === 'low') return { chat_template_kwargs: { enable_thinking: false } };
  const budget = effort === 'medium' ? 1500 : 3000;
  return { chat_template_kwargs: { enable_thinking: true, reasoning_budget: budget }, reasoning_budget: budget };
}

/**
 * NVIDIA NIM (fallback). Accepts `response_format: json_schema` (enforcement not guaranteed —
 * always parse defensively). Reasoning is returned separately from content.
 */
export function createNimProvider(opts: { apiKey?: string; model?: string; timeoutMs?: number } = {}): LlmProvider {
  const apiKey = opts.apiKey ?? process.env.NVIDIA_NIM_API_KEY;
  if (!apiKey) throw new Error('NVIDIA_NIM_API_KEY is not set');
  return new OpenAiCompatProvider({
    id: 'nim',
    baseURL: NIM_BASE_URL,
    apiKey,
    model: opts.model ?? process.env.NVIDIA_MODEL ?? NIM_DEFAULT_MODEL,
    jsonMode: 'json_schema',
    supportsReasoningEffort: false,
    mapReasoning: nimReasoning,
    defaultTimeoutMs: opts.timeoutMs ?? 90_000,
  });
}
