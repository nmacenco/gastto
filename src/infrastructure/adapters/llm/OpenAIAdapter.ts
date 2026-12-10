// LAYER: Infrastructure
// LLMPort implementation using OpenAI SDK (gpt-4o).
// Default implementation — swappable with ClaudeAdapter without modifying
// any use case (ADR-002, dependency inversion principle).

import { DEFAULT_LLM_MODELS } from './provider-models';
import OpenAI from 'openai';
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

export class OpenAIAdapter implements LLMPort {
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly extractionSettings: ExtractionSettings = {},
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async extractExpense(
    userMessage: string,
    userContext: UserContext,
    options?: ExtractionExecutionOptions,
  ): Promise<ExtractedExpense> {
    return runExtraction(
      'openai',
      DEFAULT_LLM_MODELS.openai,
      this.extractionSettings,
      options,
      async (signal) => {
        const completion = await this.client.chat.completions.create(
          {
            model: DEFAULT_LLM_MODELS.openai,
            temperature: 0, // maximum determinism for structured extraction
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: buildExtractionSystemPrompt() },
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

        return {
          content: completion.choices?.[0]?.message?.content,
          finishReason: completion.choices?.[0]?.finish_reason,
          inputTokens: completion.usage?.prompt_tokens,
          outputTokens: completion.usage?.completion_tokens,
        };
      },
    );
  }

  async interpretCorrection(
    rawMessage: string,
    currentExtracted: ExtractedExpense,
    userContext: UserContext,
  ): Promise<ExpenseCorrectionSuggestion> {
    const completion = await this.client.chat.completions.create({
      model: DEFAULT_LLM_MODELS.openai,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: buildCorrectionSystemPrompt(),
        },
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

    const raw = completion.choices[0]?.message?.content;
    if (!raw) throw new Error('LLM returned empty response');

    const parsed: unknown = JSON.parse(raw);
    const validated = ExpenseCorrectionSuggestionSchema.parse(parsed);

    return toExpenseCorrectionSuggestion(validated);
  }

  async generateResponse(prompt: string, _context: ConversationContext): Promise<string> {
    const completion = await this.client.chat.completions.create({
      model: DEFAULT_LLM_MODELS.openai,
      temperature: 0.3,
      messages: [
        { role: 'system', content: UNTRUSTED_DATA_GUARD },
        { role: 'user', content: prompt },
      ],
    });

    return completion.choices[0]?.message?.content ?? '';
  }
}
