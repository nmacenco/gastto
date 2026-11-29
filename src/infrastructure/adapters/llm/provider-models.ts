// LAYER: Infrastructure
export const DEFAULT_LLM_MODELS = {
  openai: 'gpt-4o',
  anthropic: 'claude-sonnet-4-20250514',
  nvidia: 'z-ai/glm-5.3-flash',
  groq: 'openai/gpt-oss-20b',
} as const;
export type LLMProvider = keyof typeof DEFAULT_LLM_MODELS;
export interface LLMProviderConfiguration {
  readonly provider: LLMProvider;
  readonly model: string;
  readonly apiKey: string;
}
