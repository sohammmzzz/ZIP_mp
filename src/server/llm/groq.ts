import { OpenAiCompatProvider, type LlmProvider } from './provider';

export const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
export const GROQ_DEFAULT_MODEL = 'openai/gpt-oss-120b';

/** Groq (primary). gpt-oss supports strict json_schema + reasoning_effort. */
export function createGroqProvider(opts: { apiKey?: string; model?: string; timeoutMs?: number } = {}): LlmProvider {
  const apiKey = opts.apiKey ?? process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY is not set');
  return new OpenAiCompatProvider({
    id: 'groq',
    baseURL: GROQ_BASE_URL,
    apiKey,
    model: opts.model ?? process.env.GROQ_MODEL ?? GROQ_DEFAULT_MODEL,
    jsonMode: 'json_schema',
    supportsReasoningEffort: true,
    defaultTimeoutMs: opts.timeoutMs ?? 90_000,
  });
}
