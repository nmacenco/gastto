import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConfiguredSemanticRouter } from './createConfiguredSemanticRouter';
import { DEFAULT_LLM_MODELS, type LLMProvider } from './provider-models';
import {
  buildRouterCompletion,
  buildSemanticInput,
} from '../../../__tests__/factories/semantic-router';

const providers: LLMProvider[] = ['openai', 'groq', 'nvidia', 'anthropic'];
const limits = { timeoutMs: 1000, maxOutputTokens: 256 };
afterEach(() => vi.unstubAllGlobals());
function response(
  provider: LLMProvider,
  decision: unknown = { action: 'list_expense_categories' },
) {
  if (provider === 'anthropic')
    return {
      id: 'msg-test',
      type: 'message',
      role: 'assistant',
      model: DEFAULT_LLM_MODELS.anthropic,
      stop_reason: 'tool_use',
      content: [
        { type: 'tool_use', id: 'tool-test', name: 'semantic_decision', input: { decision } },
      ],
      usage: { input_tokens: 10, output_tokens: 5 },
    };
  const result = buildRouterCompletion();
  result.choices[0]!.message.content = JSON.stringify({ decision });
  return result;
}
function input() {
  return {
    ...buildSemanticInput(),
    rawMessage: 'cuales son mis categorias?',
    state: 'EXPENSE_REVIEW' as const,
    allowedActions: ['list_expense_categories' as const, 'request_clarification' as const],
  };
}

describe('configured semantic provider transport', () => {
  it.each(providers)(
    'validates parameterless destination queries on %s without provider-supplied names',
    async (provider) => {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(JSON.stringify(response(provider, { action: 'get_current_destination' })), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetch);
      const router = createConfiguredSemanticRouter(
        { provider, model: DEFAULT_LLM_MODELS[provider], apiKey: 'test-key' },
        limits,
      );
      const query = {
        ...input(),
        state: 'IDLE' as const,
        rawMessage: '¿Qué hoja estoy usando?',
        allowedActions: ['get_current_destination' as const],
      };
      expect(await router.decide(query)).toMatchObject({
        status: 'proposed',
        decision: { action: 'get_current_destination' },
      });
      fetch.mockResolvedValue(
        new Response(
          JSON.stringify(
            response(provider, { action: 'get_current_destination', fileName: 'Invented' }),
          ),
          {
            headers: { 'content-type': 'application/json' },
          },
        ),
      );
      expect(await router.decide(query)).toMatchObject({
        status: 'failed',
        code: 'INVALID_OUTPUT',
      });
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );
  it.each(['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile'])(
    'bounds reasoning only for supported Groq GPT-OSS models (%s)',
    async (model) => {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(JSON.stringify(response('groq')), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetch);
      await createConfiguredSemanticRouter(
        { provider: 'groq', model, apiKey: 'test-key' },
        limits,
      ).decide(input());
      const body = JSON.parse(fetch.mock.calls[0]![1]!.body as string) as Record<string, unknown>;
      if (model.startsWith('openai/gpt-oss-'))
        expect(body).toHaveProperty('reasoning_effort', 'low');
      else expect(body).not.toHaveProperty('reasoning_effort');
      expect(body).toMatchObject({
        max_completion_tokens: limits.maxOutputTokens,
        response_format: { json_schema: { strict: true } },
      });
      expect(fetch).toHaveBeenCalledOnce();
    },
  );

  it.each([
    [400, 'json_validate_failed', 'INVALID_OUTPUT'],
    [400, 'tool_use_failed', 'INVALID_OUTPUT'],
    [400, 'invalid_request_error', 'UNSUPPORTED_CONFIGURATION'],
    [404, 'model_not_found', 'UNSUPPORTED_CONFIGURATION'],
    [429, 'rate_limit_exceeded', 'PROVIDER_ERROR'],
  ])(
    'classifies HTTP %s / %s without retrying or salvaging failed output',
    async (status, code, expected) => {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code,
              message: 'test provider rejection',
              failed_generation: '{"decision":{"action":"register_expense"}}',
            },
          }),
          { status: Number(status), headers: { 'content-type': 'application/json' } },
        ),
      );
      vi.stubGlobal('fetch', fetch);
      expect(
        await createConfiguredSemanticRouter(
          { provider: 'groq', model: 'openai/gpt-oss-20b', apiKey: 'test-key' },
          limits,
        ).decide(input()),
      ).toMatchObject({ status: 'failed', code: expected });
      expect(fetch).toHaveBeenCalledOnce();
    },
  );
  it.each(providers)(
    'validates the contextual mapping proposal through the shared %s transport',
    async (provider) => {
      const decision = {
        action: 'edit_settings_mapping',
        field: 'medio_pago',
        columnReference: '1',
      };
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(JSON.stringify(response(provider, decision)), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetch);
      const router = createConfiguredSemanticRouter(
        { provider, model: DEFAULT_LLM_MODELS[provider], apiKey: 'shared-test-key' },
        limits,
      );
      const request = {
        ...input(),
        state: 'SETTINGS_MAPPING' as const,
        substep: 'settings-mapping',
        rawMessage: 'Medio de pago culumna 1',
        allowedActions: ['edit_settings_mapping' as const],
        context: {
          ...input().context,
          settingsMapping: {
            fields: [
              { field: 'monto' as const, label: 'Monto' },
              { field: 'moneda' as const, label: 'Moneda' },
              { field: 'categoria' as const, label: 'Categoría' },
              { field: 'subcategoria' as const, label: 'Subcategoría' },
              { field: 'fecha' as const, label: 'Fecha' },
              { field: 'concepto' as const, label: 'Descripción' },
              { field: 'medio_pago' as const, label: 'Medio de pago' },
            ],
            columns: [{ position: 1, header: 'Pago' }],
          },
        },
      };
      expect(await router.decide(request)).toMatchObject({ status: 'proposed', decision });
      expect(JSON.stringify(fetch.mock.calls[0]![1]!.body)).toContain('columnReference');
      fetch.mockResolvedValue(
        new Response(JSON.stringify(response(provider, { ...decision, fileId: 'invented' })), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      expect(await router.decide(request)).toMatchObject({
        status: 'failed',
        code: 'INVALID_OUTPUT',
      });
    },
  );

  it.each(providers)(
    'validates closed help topics through the shared %s transport',
    async (provider) => {
      const decision = { action: 'request_contextual_help', topic: 'change_sheet' };
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(JSON.stringify(response(provider, decision)), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetch);
      const router = createConfiguredSemanticRouter(
        { provider, model: DEFAULT_LLM_MODELS[provider], apiKey: 'shared-test-key' },
        limits,
      );
      expect(
        await router.decide({
          ...input(),
          rawMessage: '¿Cómo cambio de hoja?',
          allowedActions: ['request_contextual_help'],
          context: { ...input().context, help: { topics: ['change_sheet'] } },
        }),
      ).toMatchObject({
        status: 'proposed',
        decision,
        metadata: { provider, promptVersion: 'semantic-router-v15' },
      });
      expect(JSON.stringify(fetch.mock.calls[0]![1]!.body)).toContain('change_sheet');
      fetch.mockResolvedValue(
        new Response(JSON.stringify(response(provider, { ...decision, topic: 'invented' })), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      expect(await router.decide(input())).toMatchObject({
        status: 'failed',
        code: 'INVALID_OUTPUT',
      });
      expect(fetch).toHaveBeenCalledTimes(2);
    },
  );
  it.each(providers)(
    'uses the shared %s model and credential and validates a category proposal',
    async (provider) => {
      const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(JSON.stringify(response(provider)), {
          headers: { 'content-type': 'application/json' },
        }),
      );
      vi.stubGlobal('fetch', fetch);
      const router = createConfiguredSemanticRouter(
        { provider, model: DEFAULT_LLM_MODELS[provider], apiKey: 'shared-test-key' },
        limits,
      );
      expect(await router.decide(input())).toMatchObject({
        status: 'proposed',
        decision: { action: 'list_expense_categories' },
        metadata: { provider, model: DEFAULT_LLM_MODELS[provider] },
      });
      expect(fetch).toHaveBeenCalledOnce();
      const [url, options] = fetch.mock.calls[0]!;
      const body = JSON.parse(options!.body as string) as Record<string, unknown>;
      expect(body.model).toBe(DEFAULT_LLM_MODELS[provider]);
      const endpoint = {
        openai: 'api.openai.com',
        groq: 'api.groq.com',
        nvidia: 'integrate.api.nvidia.com',
        anthropic: 'api.anthropic.com',
      };
      const requestUrl = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      expect(requestUrl).toContain(endpoint[provider]);
      const headers = new Headers(options?.headers);
      expect(headers.get('authorization')).toBe('Bearer shared-test-key');
      if (provider === 'anthropic')
        expect(body.tool_choice).toMatchObject({
          type: 'tool',
          name: 'semantic_decision',
          disable_parallel_tool_use: true,
        });
      else
        expect(body.response_format).toMatchObject({
          type: provider === 'nvidia' ? 'json_object' : 'json_schema',
        });
      if (provider === 'groq' || provider === 'nvidia') expect(body).not.toHaveProperty('store');
      expect(JSON.stringify(body)).toContain(input().rawMessage);
    },
  );

  it.each(providers)('rejects fabricated identifiers from %s', async (provider) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          new Response(
            JSON.stringify(
              response(provider, { action: 'list_expense_categories', userId: 'invented' }),
            ),
            { headers: { 'content-type': 'application/json' } },
          ),
        ),
    );
    expect(
      await createConfiguredSemanticRouter(
        { provider, model: DEFAULT_LLM_MODELS[provider], apiKey: 'test-key' },
        limits,
      ).decide(input()),
    ).toMatchObject({ status: 'failed', code: 'INVALID_OUTPUT' });
  });

  it.each(providers)(
    'keeps a %s failure on that provider without silently using OpenAI',
    async (provider) => {
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ error: { message: 'test failure', type: 'authentication_error' } }),
            { status: 401, headers: { 'content-type': 'application/json' } },
          ),
        );
      vi.stubGlobal('fetch', fetch);
      expect(
        await createConfiguredSemanticRouter(
          { provider, model: DEFAULT_LLM_MODELS[provider], apiKey: 'test-key' },
          limits,
        ).decide(input()),
      ).toMatchObject({ status: 'failed', code: 'PROVIDER_ERROR', metadata: { provider } });
      expect(fetch).toHaveBeenCalledOnce();
    },
  );
});

it.each([
  ['multiple_tools', 'INVALID_OUTPUT'],
  ['wrong_tool', 'INVALID_OUTPUT'],
  ['truncated', 'OUTPUT_TOO_LARGE'],
  ['refused', 'MODEL_REFUSAL'],
] as const)('rejects Anthropic %s without dispatch authority', async (kind, code) => {
  const body = response('anthropic') as { content: Array<{ name?: string }>; stop_reason: string };
  if (kind === 'multiple_tools') body.content.push({ ...body.content[0] });
  if (kind === 'wrong_tool') body.content[0]!.name = 'save_expense';
  if (kind === 'truncated') body.stop_reason = 'max_tokens';
  if (kind === 'refused') body.stop_reason = 'refusal';
  vi.stubGlobal(
    'fetch',
    vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }),
      ),
  );
  expect(
    await createConfiguredSemanticRouter(
      { provider: 'anthropic', model: DEFAULT_LLM_MODELS.anthropic, apiKey: 'test-key' },
      limits,
    ).decide(input()),
  ).toMatchObject({ status: 'failed', code });
});
