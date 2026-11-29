// LAYER: Bootstrap
import type { Env } from '../config/env.schema';
import {
  DEFAULT_LLM_MODELS,
  type LLMProviderConfiguration,
  type LLMProvider,
} from '../infrastructure/adapters/llm/provider-models';

export function configuredLLMKeys(env: Env): Record<LLMProvider, string | undefined> {
  return {
    nvidia: env.NVIDIA_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
    openai: env.OPENAI_API_KEY,
    groq: env.GROQ_API_KEY,
  };
}

export function resolvePrimaryLLM(env: Env): LLMProviderConfiguration {
  const keys = configuredLLMKeys(env);
  // Preserve the established auto precedence; Groq is an explicit opt-in.
  const provider =
    env.LLM_PROVIDER === 'auto'
      ? (['nvidia', 'anthropic', 'openai'] as const).find((candidate) => keys[candidate]?.trim())
      : env.LLM_PROVIDER;
  if (!provider)
    throw new Error(
      'At least one LLM provider API key must be configured: NVIDIA_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY, or GROQ_API_KEY.',
    );
  const apiKey = keys[provider];
  if (!apiKey?.trim())
    throw new Error(`LLM_PROVIDER=${provider} requires ${provider.toUpperCase()}_API_KEY`);
  const model =
    provider === 'nvidia'
      ? env.NVIDIA_MODEL
      : provider === 'groq'
        ? env.GROQ_MODEL
        : DEFAULT_LLM_MODELS[provider];
  return { provider, model, apiKey };
}
