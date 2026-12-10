// OpenAI-only standalone evaluator. Runtime routing uses the shared provider configuration.
import { z } from 'zod';
import {
  StructuredSemanticRouterAdapter,
  type CompletionTransport,
} from './StructuredSemanticRouterAdapter';
export {
  PROMPT_VERSION,
  DECISION_RESPONSE_FORMAT,
  ROUTER_PROMPT,
} from './StructuredSemanticRouterAdapter';
export type { CompletionTransport } from './StructuredSemanticRouterAdapter';
export const OpenAIRouterSettingsSchema = z
  .object({
    model: z.enum(['gpt-4o-mini-2024-07-18', 'gpt-4o-2024-08-06', 'gpt-4o-2024-11-20']),
    timeoutMs: z.number().int().min(1).max(60000),
    maxOutputTokens: z.number().int().min(64).max(4096),
  })
  .strict();
export type OpenAIRouterSettings = z.infer<typeof OpenAIRouterSettingsSchema>;
export class OpenAISemanticRouterAdapter extends StructuredSemanticRouterAdapter {
  constructor(transport: CompletionTransport, settings: OpenAIRouterSettings) {
    super(transport, settings, 'openai', OpenAIRouterSettingsSchema);
  }
}
