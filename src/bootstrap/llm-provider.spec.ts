import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.schema';
import { resolvePrimaryLLM } from './llm-provider';

const base = {
  LLM_PROVIDER: 'groq',
  GROQ_API_KEY: 'groq-key',
  GROQ_MODEL: 'openai/gpt-oss-120b',
  NVIDIA_MODEL: 'custom/nvidia',
  SEMANTIC_ROUTER_PROVIDER: 'openai',
  SEMANTIC_ROUTER_MODEL: 'old-model',
} as Env;
describe('shared LLM selection', () => {
  it('ignores deprecated per-feature selectors and needs no OpenAI key for Groq', () => {
    expect(resolvePrimaryLLM(base)).toEqual({
      provider: 'groq',
      model: 'openai/gpt-oss-120b',
      apiKey: 'groq-key',
    });
  });
  it.each([
    ['openai', 'OPENAI_API_KEY', 'gpt-4o'],
    ['anthropic', 'ANTHROPIC_API_KEY', 'claude-sonnet-4-20250514'],
    ['nvidia', 'NVIDIA_API_KEY', 'custom/nvidia'],
  ] as const)('selects %s with its established shared model', (provider, key, model) => {
    expect(resolvePrimaryLLM({ ...base, LLM_PROVIDER: provider, [key]: 'selected-key' })).toEqual({
      provider,
      model,
      apiKey: 'selected-key',
    });
  });
  it('retains auto precedence and rejects missing selected credentials', () => {
    expect(
      resolvePrimaryLLM({
        ...base,
        LLM_PROVIDER: 'auto',
        NVIDIA_API_KEY: 'nvidia',
        OPENAI_API_KEY: 'openai',
      }).provider,
    ).toBe('nvidia');
    expect(() => resolvePrimaryLLM({ ...base, LLM_PROVIDER: 'openai' })).toThrow(
      'LLM_PROVIDER=openai requires OPENAI_API_KEY',
    );
  });
});
