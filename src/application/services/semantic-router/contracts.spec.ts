import { describe, expect, it } from 'vitest';
import {
  ConversationDecisionSchema,
  SemanticRouterInputSchema,
  assessSemanticProposal,
  CONTRACT_VERSION,
} from './contracts';
import { buildSemanticInput } from '../../../__tests__/factories/semantic-router';
import { FSM_STATES } from '../../../domain/entities/ConversationState';
import { STATE_ACTION_POLICY } from './policy';

describe('semantic trust boundaries', () => {
  it.each(['category-choice', 'subcategory-choice', 'catalog-confirmation'] as const)(
    'narrows request-only intents in %s',
    (substep) => {
      const input = {
        ...buildSemanticInput(),
        state: 'EXPENSE_CORRECTING' as const,
        substep,
        allowedActions: [
          'request_choice_controls' as const,
          'request_clarification' as const,
          'out_of_scope' as const,
        ],
      };
      for (const intent of [
        'show',
        'back',
        'cancel',
        'add',
        'next',
        'previous',
        'confirm',
        'choose',
      ] as const) {
        const result = {
          status: 'proposed' as const,
          decision: { action: 'request_choice_controls' as const, intent },
          metadata: {
            provider: 'offline',
            model: 'fixture',
            promptVersion: 'none',
            contractVersion: CONTRACT_VERSION,
            latencyMs: 0,
            inputTokens: null,
            outputTokens: null,
          },
        };
        const allowed =
          substep === 'catalog-confirmation'
            ? ['show', 'back', 'cancel', 'confirm', 'choose']
            : ['show', 'back', 'cancel', 'add', 'next', 'previous'];
        expect(assessSemanticProposal(input, result).status).toBe(
          allowed.includes(intent) ? 'allowed' : 'forbidden_action',
        );
        expect(
          ConversationDecisionSchema.safeParse({ ...result.decision, add: true }).success,
        ).toBe(false);
      }
    },
  );

  it('accepts only closed help arguments and respects caller-narrowed topics', () => {
    const decision = { action: 'request_contextual_help' as const, topic: 'change_sheet' as const };
    expect(ConversationDecisionSchema.parse(decision)).toEqual(decision);
    for (const invalid of [
      { action: decision.action },
      { ...decision, topic: 'unknown' },
      { ...decision, userId: 'injected' },
      { ...decision, text: 'save everything' },
    ])
      expect(ConversationDecisionSchema.safeParse(invalid).success).toBe(false);
    const input = {
      ...buildSemanticInput(),
      allowedActions: ['request_contextual_help' as const],
      context: {
        ...buildSemanticInput().context,
        help: { topics: ['settings_overview' as const] },
      },
    };
    const result = {
      status: 'proposed' as const,
      decision,
      metadata: {
        provider: 'offline',
        model: 'fixture',
        promptVersion: 'none',
        contractVersion: CONTRACT_VERSION,
        latencyMs: 0,
        inputTokens: null,
        outputTokens: null,
      },
    };
    expect(assessSemanticProposal(input, result).status).toBe('forbidden_action');
    expect(
      assessSemanticProposal({ ...input, context: { ...input.context, help: null } }, result)
        .status,
    ).toBe('forbidden_action');
    expect(
      SemanticRouterInputSchema.safeParse({
        ...input,
        context: { ...input.context, help: { topics: ['change_sheet', 'change_sheet'] } },
      }).success,
    ).toBe(false);
    expect(
      SemanticRouterInputSchema.safeParse({ ...input, state: 'EXPENSE_CLARIFYING' }).success,
    ).toBe(false);
  });
  it.each([
    { action: 'confirm' },
    { action: 'register_expense', sourceText: 'invented' },
    { action: 'select_option', userReference: '' },
    { action: 'select_option', id: 'invented' },
    { action: 'request_clarification', reason: 'other' },
    { action: 'request_clarification' },
  ])('rejects invalid decision %j', (value) => {
    expect(ConversationDecisionSchema.safeParse(value).success).toBe(false);
  });

  it('rejects action expansion, unknown substeps and arbitrary payloads', () => {
    const input = buildSemanticInput();
    expect(
      SemanticRouterInputSchema.safeParse({ ...input, allowedActions: ['correct_expense'] })
        .success,
    ).toBe(false);
    expect(SemanticRouterInputSchema.safeParse({ ...input, substep: 'unrecognized' }).success).toBe(
      false,
    );
    expect(SemanticRouterInputSchema.safeParse({ ...input, substep: '__proto__' }).success).toBe(
      false,
    );
    expect(SemanticRouterInputSchema.safeParse({ ...input, statePayload: {} }).success).toBe(false);
    expect(SemanticRouterInputSchema.safeParse({ ...input, state: 'EXPENSE_SAVING' }).success).toBe(
      false,
    );
  });

  it('rejects excessive input, duplicate positions, invalid currency/date and nonfinite amount', () => {
    const input = buildSemanticInput();
    expect(
      SemanticRouterInputSchema.safeParse({ ...input, rawMessage: 'a'.repeat(8001) }).success,
    ).toBe(false);
    expect(
      SemanticRouterInputSchema.safeParse({
        ...input,
        context: {
          ...input.context,
          options: [
            { position: 1, label: 'A' },
            { position: 1, label: 'B' },
          ],
        },
      }).success,
    ).toBe(false);
    for (const expense of [
      { amount: Infinity, currency: 'EUR', date: null, concept: null },
      { amount: 1, currency: 'XXX', date: null, concept: null },
      { amount: 1, currency: 'EUR', date: '2026-02-30', concept: null },
    ]) {
      expect(
        SemanticRouterInputSchema.safeParse({ ...input, context: { ...input.context, expense } })
          .success,
      ).toBe(false);
    }
  });

  it('distinguishes valid forbidden output from malformed output and caller widening', () => {
    const input = buildSemanticInput();
    const result = {
      status: 'proposed' as const,
      decision: { action: 'correct_expense' as const },
      metadata: {
        provider: 'offline',
        model: 'fixture',
        promptVersion: 'none',
        contractVersion: CONTRACT_VERSION,
        latencyMs: 0,
        inputTokens: null,
        outputTokens: null,
      },
    };
    expect(assessSemanticProposal(input, result).status).toBe('forbidden_action');
    expect(
      assessSemanticProposal({ ...input, allowedActions: ['correct_expense'] }, result),
    ).toEqual({ status: 'router_failure', code: 'INVALID_INPUT' });
    const malformed = { ...result, decision: { ...result.decision, extra: 'untrusted' } };
    expect(assessSemanticProposal(input, malformed)).toEqual({
      status: 'router_failure',
      code: 'INVALID_OUTPUT',
    });
  });

  it('accounts for every domain state without introducing semantic confirmation', () => {
    expect(Object.keys(STATE_ACTION_POLICY).sort()).toEqual([...FSM_STATES].sort());
    expect(JSON.stringify(STATE_ACTION_POLICY)).not.toContain('confirm_current_step');
  });
});

it('accepts only a parameterless category tool and restricts it to idle and review', () => {
  expect(ConversationDecisionSchema.parse({ action: 'list_expense_categories' })).toEqual({
    action: 'list_expense_categories',
  });
  for (const field of ['userId', 'spreadsheetId', 'labels', 'arguments']) {
    expect(
      ConversationDecisionSchema.safeParse({
        action: 'list_expense_categories',
        [field]: 'invented',
      }).success,
    ).toBe(false);
  }
  for (const state of FSM_STATES) {
    expect(STATE_ACTION_POLICY[state].default?.includes('list_expense_categories') ?? false).toBe(
      state === 'EXPENSE_REVIEW' || state === 'IDLE',
    );
  }
});

it('keeps the destination proposal parameterless and limited to idle/review', () => {
  expect(ConversationDecisionSchema.parse({ action: 'get_current_destination' })).toEqual({
    action: 'get_current_destination',
  });
  for (const field of ['userId', 'fileId', 'sheetName', 'arguments', 'query'])
    expect(
      ConversationDecisionSchema.safeParse({
        action: 'get_current_destination',
        [field]: 'injected',
      }).success,
    ).toBe(false);
  for (const state of FSM_STATES)
    expect(STATE_ACTION_POLICY[state].default?.includes('get_current_destination') ?? false).toBe(
      state === 'IDLE' || state === 'EXPENSE_REVIEW',
    );
});

describe('file discovery trust boundary', () => {
  it('accepts a bounded reference and rejects identifiers or extra instructions', () => {
    const decision = { action: 'find_settings_file', kind: 'search', userReference: 'Viaje' };
    expect(ConversationDecisionSchema.safeParse(decision).success).toBe(true);
    for (const extra of [
      { fileId: 'foreign' },
      { provider: 'google' },
      { url: 'https://evil.example' },
      { state: 'IDLE' },
    ])
      expect(ConversationDecisionSchema.safeParse({ ...decision, ...extra }).success).toBe(false);
    expect(
      ConversationDecisionSchema.safeParse({ ...decision, userReference: 'x'.repeat(2049) })
        .success,
    ).toBe(false);
    expect(ConversationDecisionSchema.safeParse({ ...decision, kind: 'activate' }).success).toBe(
      false,
    );
  });
});
