// LAYER: Infrastructure
// Groq Chat Completions adapter with an independent credential.

import { DEFAULT_LLM_MODELS } from './provider-models';
import OpenAI from 'openai';
import { LLMCorrectionError } from '../../../domain/errors/LLMCorrectionError';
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

// GPT-OSS supports constrained decoding. Keep every field required and nullable
// where the shared extraction contract permits an unknown value.
const STRICT_EXPENSE_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'gastto_expense',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        monto: { type: ['number', 'null'] },
        moneda: {
          type: ['string', 'null'],
          enum: ['ARS', 'EUR', 'USD', 'MXN', 'GBP', 'BRL', null],
        },
        categoria_raw: { type: ['string', 'null'] },
        subcategoria_raw: { type: ['string', 'null'] },
        fecha_raw: { type: ['string', 'null'] },
        medio_pago: { type: ['string', 'null'] },
        confianza_categoria: { type: 'string', enum: ['alta', 'baja', 'nula'] },
        confianza_subcategoria: { type: 'string', enum: ['alta', 'baja', 'nula'] },
      },
      required: [
        'monto',
        'moneda',
        'categoria_raw',
        'subcategoria_raw',
        'fecha_raw',
        'medio_pago',
        'confianza_categoria',
        'confianza_subcategoria',
      ],
      additionalProperties: false,
    },
  },
};

const STRICT_CORRECTION_RESPONSE_FORMAT = {
  type: 'json_schema' as const,
  json_schema: {
    name: 'gastto_expense_correction',
    strict: true,
    schema: {
      type: 'object',
      properties: {
        intent: { type: 'string', enum: ['correction', 'new_expense', 'unrelated'] },
        changed_fields: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['monto', 'moneda', 'categoria', 'subcategoria', 'fecha', 'medio_pago'],
          },
        },
        monto: { type: ['number', 'null'] },
        moneda: {
          type: ['string', 'null'],
          enum: ['ARS', 'EUR', 'USD', 'MXN', 'GBP', 'BRL', null],
        },
        categoria_raw: { type: ['string', 'null'] },
        subcategoria_raw: { type: ['string', 'null'] },
        fecha_raw: { type: ['string', 'null'] },
        medio_pago: { type: ['string', 'null'] },
      },
      required: [
        'intent',
        'changed_fields',
        'monto',
        'moneda',
        'categoria_raw',
        'subcategoria_raw',
        'fecha_raw',
        'medio_pago',
      ],
      additionalProperties: false,
    },
  },
};

export class GroqAdapter implements LLMPort {
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string = DEFAULT_LLM_MODELS.groq,
    private readonly extractionSettings: ExtractionSettings = {},
  ) {
    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://api.groq.com/openai/v1',
      maxRetries: 0,
      fetch: globalThis.fetch,
    });
  }

  async extractExpense(
    userMessage: string,
    userContext: UserContext,
    options?: ExtractionExecutionOptions,
  ): Promise<ExtractedExpense> {
    return runExtraction('groq', this.model, this.extractionSettings, options, async (signal) => {
      const strictModel =
        this.model === DEFAULT_LLM_MODELS.groq || this.model === 'openai/gpt-oss-120b';
      const completion = await this.client.chat.completions.create(
        {
          model: this.model,
          temperature: 0,
          max_completion_tokens: strictModel ? 1024 : 512,
          ...(strictModel ? { reasoning_effort: 'low' as const } : {}),
          response_format: strictModel ? STRICT_EXPENSE_RESPONSE_FORMAT : { type: 'json_object' },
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
    });
  }

  async interpretCorrection(
    rawMessage: string,
    currentExtracted: ExtractedExpense,
    userContext: UserContext,
  ): Promise<ExpenseCorrectionSuggestion> {
    const started = Date.now();
    let responseMetadata: Record<string, unknown> = {};
    try {
      const strictModel =
        this.model === DEFAULT_LLM_MODELS.groq || this.model === 'openai/gpt-oss-120b';
      const completion = await this.client.chat.completions.create(
        {
          model: this.model,
          temperature: 0,
          max_completion_tokens: strictModel ? 1024 : 512,
          ...(strictModel ? { reasoning_effort: 'low' as const } : {}),
          response_format: strictModel
            ? STRICT_CORRECTION_RESPONSE_FORMAT
            : { type: 'json_object' },
          messages: [
            { role: 'system', content: buildCorrectionSystemPrompt() },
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
        },
        { timeout: 30_000, maxRetries: 0 },
      );

      const choice = completion.choices[0];
      const finishReason = choice?.finish_reason;
      const outputTokens = completion.usage?.completion_tokens;
      responseMetadata = {
        finishReason: ['stop', 'length', 'content_filter', 'tool_calls', 'function_call'].includes(
          finishReason ?? '',
        )
          ? finishReason
          : 'unknown',
        ...(typeof outputTokens === 'number' &&
        Number.isSafeInteger(outputTokens) &&
        outputTokens >= 0
          ? { outputTokens }
          : {}),
      };
      if (choice?.finish_reason === 'length')
        throw new LLMCorrectionError('LLM_CORRECTION_OUTPUT_TRUNCATED');
      if (
        completion.choices.length !== 1 ||
        choice?.finish_reason !== 'stop' ||
        choice.message.refusal ||
        choice.message.tool_calls?.length ||
        choice.message.function_call
      )
        throw new LLMCorrectionError('LLM_CORRECTION_INVALID_OUTPUT');
      const raw = choice.message.content;
      if (!raw?.trim()) throw new LLMCorrectionError('LLM_CORRECTION_EMPTY_RESPONSE');
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new LLMCorrectionError('LLM_CORRECTION_INVALID_JSON');
      }
      const validated = ExpenseCorrectionSuggestionSchema.safeParse(parsed);
      if (!validated.success) throw new LLMCorrectionError('LLM_CORRECTION_INVALID_SCHEMA');
      return toExpenseCorrectionSuggestion(validated.data);
    } catch (error) {
      const failure =
        error instanceof LLMCorrectionError
          ? error
          : new LLMCorrectionError(
              error instanceof Error && error.name === 'APIConnectionTimeoutError'
                ? 'LLM_CORRECTION_TIMEOUT'
                : 'LLM_CORRECTION_PROVIDER_ERROR',
            );
      try {
        this.extractionSettings.logger?.error({
          event: 'llm_correction_failed',
          profileVersion: 'groq-correction-v2',
          provider: 'groq',
          model: this.model,
          code: failure.code,
          durationMs: Date.now() - started,
          ...responseMetadata,
          ...(typeof error === 'object' &&
          error !== null &&
          'status' in error &&
          typeof error.status === 'number' &&
          Number.isInteger(error.status) &&
          error.status >= 100 &&
          error.status <= 599
            ? { httpStatus: error.status }
            : {}),
        });
      } catch {
        /* Telemetry failure cannot change the correction outcome. */
      }
      throw failure;
    }
  }

  async generateResponse(prompt: string, _context: ConversationContext): Promise<string> {
    const completion = await this.client.chat.completions.create({
      model: this.model,
      temperature: 0.3,
      max_completion_tokens: 1024,
      messages: [
        { role: 'system', content: UNTRUSTED_DATA_GUARD },
        { role: 'user', content: prompt },
      ],
    });
    return completion.choices[0]?.message?.content ?? '';
  }
}
