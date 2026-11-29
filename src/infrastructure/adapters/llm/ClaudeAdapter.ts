// LAYER: Infrastructure
// Alternative LLMPort implementation using Anthropic SDK with the shared model default.
// Swappable with OpenAIAdapter without modifying any use case (ADR-002).

import { DEFAULT_LLM_MODELS } from './provider-models';
import Anthropic from '@anthropic-ai/sdk';
import type {
  LLMPort,
  ExtractionExecutionOptions,
  UserContext,
  ConversationContext,
  ExpenseCorrectionSuggestion,
} from '../../../domain/ports/services';
import type { ExtractedExpense } from '../../../domain/entities/ExpenseRecord';
import { serializeUntrustedData, UNTRUSTED_DATA_GUARD } from './untrustedData';
import { buildExtractionSystemPrompt } from './expenseExtraction';
import { runExtraction, type ExtractionSettings } from './extractionRuntime';
import {
  buildCorrectionSystemPrompt,
  ExpenseCorrectionSuggestionSchema,
  toExpenseCorrectionSuggestion,
} from './expenseCorrection';

export class ClaudeAdapter implements LLMPort {
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly extractionSettings: ExtractionSettings = {},
  ) {
    this.client = new Anthropic({ apiKey });
  }

  async extractExpense(
    userMessage: string,
    userContext: UserContext,
    options?: ExtractionExecutionOptions,
  ): Promise<ExtractedExpense> {
    return runExtraction(
      'anthropic',
      DEFAULT_LLM_MODELS.anthropic,
      this.extractionSettings,
      options,
      async (signal) => {
        const message = await this.client.messages.create(
          {
            model: DEFAULT_LLM_MODELS.anthropic,
            max_tokens: 512,
            system: buildExtractionSystemPrompt(),
            messages: [
              {
                role: 'user',
                content: serializeUntrustedData({
                  userMessage,
                  defaultCurrency: userContext.defaultCurrency,
                  categories: userContext.categories,
                  categoryHierarchy: userContext.categoryHierarchy,
                  subcategoryEnabled: userContext.subcategoryEnabled,
                  paymentMethods: userContext.paymentMethods ?? [],
                  paymentCatalogConfigured: userContext.paymentCatalogConfigured ?? false,
                }),
              },
            ],
          },
          {
            signal,
            maxRetries: 0,
            timeout: options?.timeoutMs ?? this.extractionSettings.timeoutMs ?? 30_000,
          },
        );

        const block = message.content?.find((b) => b.type === 'text');
        return {
          content: block?.type === 'text' ? block.text : undefined,
          finishReason: message.stop_reason,
          inputTokens: message.usage?.input_tokens,
          outputTokens: message.usage?.output_tokens,
        };
      },
    );
  }

  async interpretCorrection(
    rawMessage: string,
    currentExtracted: ExtractedExpense,
    userContext: UserContext,
  ): Promise<ExpenseCorrectionSuggestion> {
    const message = await this.client.messages.create({
      model: DEFAULT_LLM_MODELS.anthropic,
      max_tokens: 512,
      system: buildCorrectionSystemPrompt(),
      messages: [
        {
          role: 'user',
          content: serializeUntrustedData({
            userMessage: rawMessage,
            currentExtracted,
            defaultCurrency: userContext.defaultCurrency,
            categories: userContext.categories,
            categoryHierarchy: userContext.categoryHierarchy,
            subcategoryEnabled: userContext.subcategoryEnabled,
            paymentMethods: userContext.paymentMethods ?? [],
            paymentCatalogConfigured: userContext.paymentCatalogConfigured ?? false,
          }),
        },
      ],
    });

    const block = message.content.find((b) => b.type === 'text');
    if (!block || block.type !== 'text') throw new Error('Claude returned no text block');

    const cleaned = block.text.replace(/```json|```/g, '').trim();
    const parsed: unknown = JSON.parse(cleaned);
    const validated = ExpenseCorrectionSuggestionSchema.parse(parsed);

    return toExpenseCorrectionSuggestion(validated);
  }

  async generateResponse(prompt: string, _context: ConversationContext): Promise<string> {
    const message = await this.client.messages.create({
      model: DEFAULT_LLM_MODELS.anthropic,
      max_tokens: 1024,
      system: UNTRUSTED_DATA_GUARD,
      messages: [{ role: 'user', content: prompt }],
    });

    const block = message.content.find((b) => b.type === 'text');
    return block?.type === 'text' ? block.text : '';
  }
}
