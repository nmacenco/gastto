// LAYER: Infrastructure
import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import type { ChatCompletion } from 'openai/resources/chat/completions';
import type { LLMProviderConfiguration } from './provider-models';
import {
  StructuredSemanticRouterAdapter,
  DECISION_RESPONSE_FORMAT,
  ROUTER_PROMPT,
  type CompletionTransport,
} from './StructuredSemanticRouterAdapter';

export interface SemanticRouterLimits {
  readonly timeoutMs: number;
  readonly maxOutputTokens: number;
}

/** Translates provider protocols at the infrastructure boundary, retaining one strict proposal contract. */
export function createConfiguredSemanticRouter(
  config: LLMProviderConfiguration,
  limits: SemanticRouterLimits,
): StructuredSemanticRouterAdapter {
  let transport: CompletionTransport;
  if (config.provider === 'anthropic') {
    const client = new Anthropic({
      apiKey: config.apiKey,
      maxRetries: 0,
      timeout: limits.timeoutMs,
    });
    transport = async (body, options) => {
      const userMessage = body.messages[1]?.content;
      if (typeof userMessage !== 'string') throw new Error('INVALID_ROUTER_INPUT');
      const message = await client.messages.create(
        {
          model: config.model,
          max_tokens: limits.maxOutputTokens,
          system: ROUTER_PROMPT,
          messages: [{ role: 'user', content: userMessage }],
          tools: [
            {
              name: 'semantic_decision',
              description: 'Return one typed conversational proposal only.',
              input_schema: { ...DECISION_RESPONSE_FORMAT.json_schema.schema, type: 'object' },
            },
          ],
          tool_choice: { type: 'tool', name: 'semantic_decision', disable_parallel_tool_use: true },
        },
        { signal: options?.signal, timeout: limits.timeoutMs, maxRetries: 0 },
      );
      const block = message.content.length === 1 ? message.content[0] : undefined;
      const output =
        message.stop_reason === 'tool_use' &&
        block?.type === 'tool_use' &&
        block.name === 'semantic_decision'
          ? JSON.stringify(block.input)
          : null;
      // Normalize the vendor response before the shared validator; no tool is executed here.
      return {
        id: message.id,
        object: 'chat.completion',
        created: 0,
        model: message.model,
        choices: [
          {
            index: 0,
            logprobs: null,
            finish_reason: message.stop_reason === 'max_tokens' ? 'length' : 'stop',
            message: {
              role: 'assistant',
              content: output,
              refusal: message.stop_reason === 'refusal' ? 'provider_refusal' : null,
            },
          },
        ],
        usage: {
          prompt_tokens: message.usage.input_tokens,
          completion_tokens: message.usage.output_tokens,
          total_tokens: message.usage.input_tokens + message.usage.output_tokens,
        },
      } satisfies ChatCompletion;
    };
  } else {
    const baseURL =
      config.provider === 'groq'
        ? 'https://api.groq.com/openai/v1'
        : config.provider === 'nvidia'
          ? 'https://integrate.api.nvidia.com/v1'
          : 'https://api.openai.com/v1';
    const client = new OpenAI({
      apiKey: config.apiKey,
      baseURL,
      maxRetries: 0,
      timeout: limits.timeoutMs,
    });
    transport = (body, options) => {
      // NVIDIA uses JSON mode; the same strict schema is validated locally for every provider.
      if (config.provider === 'nvidia') {
        const { max_completion_tokens: maxTokens, store: _store, ...rest } = body;
        return client.chat.completions.create(
          {
            ...rest,
            model: config.model,
            max_tokens: maxTokens ?? limits.maxOutputTokens,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content:
                  ROUTER_PROMPT +
                  '\nReturn JSON matching this schema: ' +
                  JSON.stringify(DECISION_RESPONSE_FORMAT.json_schema.schema),
              },
              body.messages[1]!,
            ],
          },
          options,
        );
      }
      // Groq's compatible API does not accept OpenAI's storage option.
      if (config.provider === 'groq') {
        const { store: _store, ...request } = body;
        const gptOss = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'].includes(config.model);
        // GPT-OSS spends completion tokens on reasoning as well as the small JSON
        // decision. Bound reasoning without overriding the configured token cap.
        return client.chat.completions.create(
          { ...request, ...(gptOss ? { reasoning_effort: 'low' as const } : {}) },
          options,
        );
      }
      return client.chat.completions.create(body, options);
    };
  }
  return new StructuredSemanticRouterAdapter(
    transport,
    { model: config.model, ...limits },
    config.provider,
    undefined,
    'semantic-router-v12',
  );
}
