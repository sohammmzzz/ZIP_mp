export * from './provider';
export { createGroqProvider, GROQ_BASE_URL, GROQ_DEFAULT_MODEL } from './groq';
export { createNimProvider, NIM_BASE_URL, NIM_DEFAULT_MODEL, NIM_ALT_MODEL } from './nim';
export * from './schema';
export * as promptV1 from './prompts/v1';
import type { LlmProvider, ProviderId } from './provider';
import { createGroqProvider } from './groq';
import { createNimProvider } from './nim';

/** Build providers whose API keys are present in env (missing ones are omitted). */
export function createProvidersFromEnv(ids: ProviderId[] = ['groq', 'nim'], models: Partial<Record<ProviderId, string>> = {}): Partial<Record<ProviderId, LlmProvider>> {
  const out: Partial<Record<ProviderId, LlmProvider>> = {};
  if (ids.includes('groq') && process.env.GROQ_API_KEY) out.groq = createGroqProvider({ model: models.groq });
  if (ids.includes('nim') && process.env.NVIDIA_NIM_API_KEY) out.nim = createNimProvider({ model: models.nim });
  return out;
}
