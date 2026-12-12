import { describe, expect, it, vi } from 'vitest';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import { ObserveSemanticRouting } from './ObserveSemanticRouting';
import { ProjectSemanticRouterInput } from './ProjectSemanticRouterInput';

const state: ConversationState = {
  userId: 'user-1',
  revision: '4',
  currentState: 'IDLE',
  statePayload: { privateField: 'not projected' },
  enteredAt: new Date('2026-09-14T10:00:00Z'),
  expiresAt: null,
  updatedAt: new Date('2026-09-14T10:00:00Z'),
};

function buildDeps() {
  return {
    queryActionAvailable: true,
    policy: {
      admitsForObservation: vi.fn().mockReturnValue(true),
      resolve: vi.fn().mockReturnValue({ mode: 'shadow', cohortBucket: 1, sampleBucket: 2 }),
    },
    projector: new ProjectSemanticRouterInput(),
    router: {
      decide: vi.fn().mockResolvedValue({
        status: 'proposed',
        decision: { action: 'register_expense' },
        metadata: {
          provider: 'openai',
          model: 'gpt-4o-mini-2024-07-18',
          promptVersion: 'semantic-openai-v14',
          contractVersion: 'semantic-contract-v12',
          latencyMs: 12,
          inputTokens: 10,
          outputTokens: 3,
        },
      }),
    },
    snapshotValidator: { execute: vi.fn().mockResolvedValue({ status: 'current', state }) },
    telemetry: { record: vi.fn() },
  };
}

describe('ProjectSemanticRouterInput', () => {
  it('projects only bounded IDLE/EXPENSE_RECEIVING context', () => {
    const result = new ProjectSemanticRouterInput().execute({
      rawMessage: 'Compra confirmada',
      conversationState: state,
    });
    expect(result).toMatchObject({
      status: 'supported',
      input: {
        rawMessage: 'Compra confirmada',
        state: 'IDLE',
        substep: null,
        context: { pendingQuestion: null, missingFields: [], expense: null, options: [] },
      },
    });
    expect(JSON.stringify(result)).not.toContain('privateField');
  });
});

describe('ObserveSemanticRouting', () => {
  it('requires an available router, wired choice handler and policy capability before offering natural examples', () => {
    const deps = {
      ...buildDeps(),
      policy: { ...buildDeps().policy, canOfferFreeText: vi.fn().mockReturnValue(true) },
      expenseChoiceSelectionAvailable: true,
    };
    const observer = new ObserveSemanticRouting(deps);
    expect(observer.canOfferExpenseChoiceSelection('owner')).toBe(true);
    expect(observer.canOfferExpenseChoiceSelection('owner', 'subcategory')).toBe(true);
    expect(deps.policy.canOfferFreeText).toHaveBeenLastCalledWith({
      userId: 'owner',
      state: 'EXPENSE_CORRECTING',
      substep: 'subcategory-choice',
    });
    expect(new ObserveSemanticRouting(buildDeps()).canOfferExpenseChoiceSelection('owner')).toBe(
      false,
    );
    expect(deps.router.decide).not.toHaveBeenCalled();
    expect(
      new ObserveSemanticRouting({ ...deps, router: null }).canOfferExpenseChoiceSelection('owner'),
    ).toBe(false);
    expect(
      new ObserveSemanticRouting({
        ...deps,
        expenseChoiceSelectionAvailable: false,
      }).canOfferExpenseChoiceSelection('owner'),
    ).toBe(false);
    deps.policy.canOfferFreeText.mockReturnValue(false);
    expect(observer.canOfferExpenseChoiceSelection('owner')).toBe(false);
  });

  it('does not offer or dispatch queries when their handler is unavailable', async () => {
    const deps = buildDeps();
    deps.queryActionAvailable = false;
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    const observer = new ObserveSemanticRouting(deps);
    await observer.execute({
      userId: state.userId,
      externalMessageId: 'unavailable-query',
      rawMessage: '¿Qué categorías tengo?',
      channel: 'telegram',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });
    const supplied = deps.router.decide.mock.calls[0]?.[0] as { allowedActions: string[] };
    expect(supplied.allowedActions).not.toContain('list_expense_categories');
    expect(supplied.allowedActions).not.toContain('get_current_destination');
  });
  it('hands a category query to one read-only owner and records dispatch separately', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'list_expense_categories' },
      metadata: {
        provider: 'openai',
        model: 'test',
        promptVersion: 'test',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 1,
        inputTokens: 1,
        outputTokens: 1,
      },
    });
    const observer = new ObserveSemanticRouting(deps);
    const turn = await observer.execute({
      userId: state.userId,
      externalMessageId: 'query',
      rawMessage: '¿Qué categorías tengo?',
      channel: 'telegram',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });
    expect(turn.status).toBe('query_action');
    expect(deps.telemetry.record).not.toHaveBeenCalled();
    if (turn.status !== 'query_action') throw new Error('Expected query');
    observer.recordQueryDispatch(turn, { code: 'available' }, 'failure');
    observer.recordQueryDispatch(turn, { code: 'available' }, 'success');
    expect(deps.telemetry.record).toHaveBeenCalledOnce();
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({
        proposedAction: 'list_expense_categories',
        toolDispatched: true,
        toolResultCode: 'available',
        deliveryOutcome: 'failure',
      }),
    );
  });
  it('records an allowed shadow proposal and performs no business effect', async () => {
    const deps = buildDeps();
    const observer = new ObserveSemanticRouting(deps);
    const result = await observer.execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Compra confirmada',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });

    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({
        policyOutcome: 'allowed_shadow',
        deterministicDecision: 'expense_guidance',
        proposedAction: 'register_expense',
      }),
    );
    expect(deps.router.decide).toHaveBeenCalledTimes(1);
  });

  it('returns one validated enabled expense action bound to the captured snapshot', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });

    const observer = new ObserveSemanticRouting(deps);
    const result = await observer.execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Mercadona 16,55 EUR',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });

    expect(result).toEqual({
      status: 'expense_action',
      decision: { action: 'register_expense' },
      expected: { revision: '4', currentState: 'IDLE', expiry: 'unexpired' },
    });
    expect(deps.router.decide).toHaveBeenCalledOnce();
    expect(deps.snapshotValidator.execute).toHaveBeenCalledOnce();
    expect(deps.telemetry.record).not.toHaveBeenCalled();
    if (result.status !== 'expense_action') throw new Error('Expected expense action');
    observer.recordExpenseDispatch(result, { status: 'review_required' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'enabled', policyOutcome: 'allowed_enabled' }),
    );
  });

  it('returns one enabled control action with application-owned provenance and finalizes telemetry once', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'undo_last_expense' },
      metadata: {
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 12,
        inputTokens: 10,
        outputTokens: 3,
      },
    });

    const observer = new ObserveSemanticRouting({ ...deps, controlActionAvailable: true });
    const turn = await observer.execute({
      userId: 'user-1',
      externalMessageId: 'message-undo',
      rawMessage: 'me arrepentí del último gasto',
      conversationState: state,
      deterministicDecision: { kind: 'fsm_handler' },
    });

    expect(turn).toEqual({
      status: 'control_action',
      decision: { action: 'undo_last_expense' },
      expected: { revision: '4', currentState: 'IDLE', expiry: 'unexpired' },
      provenance: { kind: 'semantic_proposal', sourceMessageId: 'message-undo' },
    });
    expect(deps.telemetry.record).not.toHaveBeenCalled();
    if (turn.status !== 'control_action') throw new Error('Expected control action');
    observer.recordControlDispatch(turn, { status: 'undo_confirmation_presented' });
    observer.recordControlDispatch(turn, { status: 'undo_confirmation_presented' });
    expect(deps.telemetry.record).toHaveBeenCalledOnce();
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({
        policyOutcome: 'allowed_enabled',
        proposedAction: 'undo_last_expense',
      }),
    );
  });

  it('fails closed before dispatch when the enabled control dispatcher is unavailable', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'undo_last_expense' },
      metadata: {
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 12,
        inputTokens: 10,
        outputTokens: 3,
      },
    });

    await expect(
      new ObserveSemanticRouting({ ...deps, controlActionAvailable: false }).execute({
        userId: 'user-1',
        externalMessageId: 'message-undo',
        rawMessage: 'borrá lo último',
        conversationState: state,
        deterministicDecision: { kind: 'fsm_handler' },
      }),
    ).resolves.toEqual({ status: 'clarification', reason: 'unsupported_action' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'enabled_capability_unavailable' }),
    );
  });

  it.each([
    {
      currentState: 'EXPENSE_CLARIFYING' as const,
      statePayload: {
        _type: 'ExpenseClarificationState',
        missingField: 'moneda',
        partialExtracted: {
          monto: 16.55,
          moneda: null,
          categoriaRaw: 'Mercadona',
          subcategoriaRaw: null,
          fechaRaw: '2026-09-11',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
        rawMessage: 'Mercadona 16,55',
      },
      rawMessage: 'euros',
      decision: { action: 'provide_missing_expense_data' as const },
    },
    {
      currentState: 'EXPENSE_REVIEW' as const,
      statePayload: {
        extracted: {
          monto: 16.55,
          moneda: 'EUR',
          categoriaRaw: 'Mercadona',
          subcategoriaRaw: null,
          fechaRaw: '2026-09-11',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
        rawMessage: 'Mercadona 16,55 EUR',
        resolvedDate: '2026-09-11',
        resolvedCategory: null,
        resolvedCategoryId: null,
        categoryStatus: 'none',
        reviewBinding: {
          operationId: 'abcdefghijklmnopqrstuv',
          revision: 1,
          presentedAt: '2026-09-14T10:00:00.000Z',
        },
      },
      rawMessage: 'sí, pero cambia el importe a 25',
      decision: { action: 'correct_expense' as const },
    },
    {
      currentState: 'EXPENSE_REVIEW' as const,
      statePayload: {
        extracted: {
          monto: 16.55,
          moneda: 'EUR',
          categoriaRaw: 'Mercadona',
          subcategoriaRaw: null,
          fechaRaw: '2026-09-11',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
        rawMessage: 'Mercadona 16,55 EUR',
        resolvedDate: '2026-09-11',
        resolvedCategory: null,
        resolvedCategoryId: null,
        categoryStatus: 'none',
        reviewBinding: {
          operationId: 'abcdefghijklmnopqrstuv',
          revision: 1,
          presentedAt: '2026-09-14T10:00:00.000Z',
        },
      },
      rawMessage: 'Taxi 12 EUR',
      decision: { action: 'register_expense' as const },
    },
  ])(
    'returns enabled $decision.action for $currentState with the state-bound precondition',
    async ({ currentState, statePayload, rawMessage, decision }) => {
      const deps = buildDeps();
      const statefulState: ConversationState = {
        ...state,
        currentState,
        statePayload,
        expiresAt: new Date('2099-01-01T00:00:00.000Z'),
      };
      deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
      deps.router.decide.mockResolvedValue({
        status: 'proposed',
        decision,
        metadata: {
          provider: 'openai',
          model: 'gpt-4o-mini-2024-07-18',
          promptVersion: 'semantic-openai-v14',
          contractVersion: 'semantic-contract-v12',
          latencyMs: 12,
          inputTokens: 10,
          outputTokens: 3,
        },
      });
      deps.snapshotValidator.execute.mockResolvedValue({ status: 'current', state: statefulState });

      const observer = new ObserveSemanticRouting(deps);
      const turn = await observer.execute({
        userId: 'user-1',
        externalMessageId: 'message-1',
        rawMessage,
        conversationState: statefulState,
        deterministicDecision: { kind: 'fsm_handler' },
      });
      expect(turn).toEqual({
        status: 'expense_action',
        decision,
        expected: { revision: '4', currentState, expiry: 'unexpired' },
      });
      expect(deps.router.decide).toHaveBeenCalledOnce();
      expect(deps.telemetry.record).not.toHaveBeenCalled();
      if (turn.status !== 'expense_action') throw new Error('Expected expense action');
      observer.recordExpenseDispatch(turn, { status: 'review_required' });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({
          policyOutcome: 'allowed_enabled',
          proposedAction: decision.action,
        }),
      );
    },
  );

  it.each([
    ['successful dispatch', { status: 'review_required' }, 'allowed_enabled'],
    [
      'rejected dispatch',
      { status: 'clarification_required', reason: 'stale_context' },
      'dispatch_rejected',
    ],
    [
      'failed dispatch',
      { status: 'clarification_required', reason: 'dispatch_failed' },
      'dispatch_failed',
    ],
  ])(
    'records exactly one finalized enabled event for %s',
    async (_name, outcome, policyOutcome) => {
      const deps = buildDeps();
      deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
      const observer = new ObserveSemanticRouting(deps);
      const turn = await observer.execute({
        userId: 'user-1',
        externalMessageId: 'message-1',
        rawMessage: 'Mercadona 16,55 EUR',
        conversationState: state,
        deterministicDecision: { kind: 'expense_guidance' },
      });
      if (turn.status !== 'expense_action') throw new Error('Expected expense action');

      observer.recordExpenseDispatch(turn, outcome);
      observer.recordExpenseDispatch(turn, outcome);

      expect(deps.telemetry.record).toHaveBeenCalledOnce();
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({ mode: 'enabled', policyOutcome }),
      );
    },
  );

  it('keeps an enabled mixed intent as controlled clarification without an expense action', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'request_clarification', reason: 'mixed_intents' },
      metadata: {
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 12,
        inputTokens: 10,
        outputTokens: 3,
      },
    });

    await expect(
      new ObserveSemanticRouting(deps).execute({
        userId: 'user-1',
        externalMessageId: 'message-1',
        rawMessage: 'sí, y agrega también otro gasto',
        conversationState: state,
        deterministicDecision: { kind: 'fsm_handler' },
      }),
    ).resolves.toEqual({ status: 'clarification', reason: 'mixed_intents' });
  });

  describe('written correction in the default EXPENSE_CORRECTING substep', () => {
    const correcting: ConversationState = {
      ...state,
      currentState: 'EXPENSE_CORRECTING',
      expiresAt: new Date('2099-09-14T10:10:00.000Z'),
      statePayload: {
        _type: 'ExpenseCorrectionState',
        payload: {
          extracted: {
            monto: 25,
            moneda: 'EUR',
            categoriaRaw: 'Comida',
            subcategoriaRaw: null,
            fechaRaw: '2026-09-14',
            medioPago: null,
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'nula',
          },
          rawMessage: 'cena',
          resolvedDate: '2026-09-14',
          resolvedCategory: 'Comida',
          resolvedCategoryId: 'category-id',
          categoryStatus: 'confirmed',
          resolvedSubcategory: null,
          resolvedSubcategoryId: null,
          subcategoryStatus: 'none',
          subcategoryEnabled: false,
        },
        correctionCycles: 1,
        pendingHighAmountConfirmation: false,
      },
    };
    const metadata = {
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      promptVersion: 'semantic-router-v15',
      contractVersion: 'semantic-contract-v12',
      latencyMs: 5,
      inputTokens: 10,
      outputTokens: 3,
    };

    function enabledDeps(decision: Record<string, unknown>) {
      const deps = buildDeps();
      deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
      deps.router.decide.mockResolvedValue({ status: 'proposed', decision, metadata });
      return deps;
    }

    function observe(deps: ReturnType<typeof buildDeps>, rawMessage: string) {
      return new ObserveSemanticRouting(deps).execute({
        userId: 'user-1',
        externalMessageId: `correction-${rawMessage}`,
        rawMessage,
        channel: 'telegram',
        conversationState: correcting,
        deterministicDecision: { kind: 'fsm_handler' },
      });
    }

    it.each([
      ['la categoria es regalos', { action: 'request_clarification', reason: 'ambiguous_intent' }],
      ['lo pague con tarjeta de credito', { action: 'out_of_scope' }],
      [
        'no, fueron 15 y es transporte',
        { action: 'request_clarification', reason: 'mixed_intents' },
      ],
    ])('defers guidance for "%s" to the deterministic correction parser', async (raw, decision) => {
      const deps = enabledDeps(decision);

      await expect(observe(deps, raw)).resolves.toEqual({
        status: 'deterministic',
        reason: 'written_correction',
      });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'enabled',
          state: 'EXPENSE_CORRECTING',
          substep: null,
          proposedAction: decision.action,
          policyOutcome: 'deferred_to_deterministic',
        }),
      );
    });

    it('defers a forbidden proposal instead of answering with guidance', async () => {
      const deps = enabledDeps({
        action: 'register_expense',
      });

      await expect(observe(deps, 'la categoria es regalos')).resolves.toEqual({
        status: 'deterministic',
        reason: 'written_correction',
      });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({
          proposedAction: 'register_expense',
          policyOutcome: 'deferred_to_deterministic',
        }),
      );
    });

    it('records an unavailable allowed capability as handed to the correction parser', async () => {
      const deps = enabledDeps({ action: 'cancel_current_flow' });

      await expect(
        new ObserveSemanticRouting({ ...deps, controlActionAvailable: false }).execute({
          userId: 'user-1',
          externalMessageId: 'correction-unavailable',
          rawMessage: 'la categoria es regalos',
          channel: 'telegram',
          conversationState: correcting,
          deterministicDecision: { kind: 'fsm_handler' },
        }),
      ).resolves.toEqual({ status: 'deterministic', reason: 'written_correction' });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({
          policyOutcome: 'deferred_to_deterministic',
          errorCode: 'ENABLED_CAPABILITY_UNAVAILABLE',
        }),
      );
    });

    it('lets the deterministic parser handle the correction when the router fails', async () => {
      const deps = enabledDeps({ action: 'out_of_scope' });
      deps.router.decide.mockRejectedValue(new Error('provider down'));

      await expect(observe(deps, 'fue ayer')).resolves.toEqual({
        status: 'deterministic',
        reason: 'written_correction',
      });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({ policyOutcome: 'router_failure' }),
      );
    });

    it('keeps a stale snapshot as clarification', async () => {
      const deps = enabledDeps({ action: 'out_of_scope' });
      deps.snapshotValidator.execute.mockResolvedValue({ status: 'stale' });

      await expect(observe(deps, 'fue ayer')).resolves.toEqual({
        status: 'clarification',
        reason: 'stale_context',
      });
    });

    it('still dispatches an allowed cancellation', async () => {
      const deps = enabledDeps({ action: 'cancel_current_flow' });

      const turn = await observe(deps, 'mejor dejalo, cancelá');

      expect(turn.status).not.toBe('deterministic');
      expect(turn.status).not.toBe('clarification');
    });

    it('keeps guidance as clarification outside the default correcting substep', async () => {
      const deps = enabledDeps({ action: 'out_of_scope' });

      await expect(
        new ObserveSemanticRouting(deps).execute({
          userId: 'user-1',
          externalMessageId: 'review-guidance',
          rawMessage: '¿qué clima hace?',
          channel: 'telegram',
          conversationState: state,
          deterministicDecision: { kind: 'expense_guidance' },
        }),
      ).resolves.toEqual({ status: 'clarification', reason: 'unsupported_action' });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({ policyOutcome: 'allowed_enabled' }),
      );
    });
  });

  it('fails closed with controlled clarification when enabled output is stale', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    deps.snapshotValidator.execute.mockResolvedValue({ status: 'stale' });

    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Mercadona 16,55 EUR',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });

    expect(result).toEqual({ status: 'clarification', reason: 'stale_context' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'stale_context', errorCode: 'STALE_CONTEXT' }),
    );
  });

  it.each([
    { kind: 'typed_callback' as const },
    { kind: 'sensitive_command' as const, command: 'undo' as const },
  ])(
    'skips the router for deterministic bypass $kind and tolerates telemetry failure',
    async (decision) => {
      const deps = buildDeps();
      deps.policy.resolve.mockReturnValue({ mode: 'off', reason: 'deterministic_bypass' });
      deps.telemetry.record.mockImplementation(() => {
        throw new Error('telemetry unavailable');
      });
      const result = await new ObserveSemanticRouting(deps).execute({
        userId: 'user-1',
        externalMessageId: 'message-1',
        rawMessage: '',
        conversationState: state,
        deterministicDecision: decision,
      });
      expect(result).toEqual({ status: 'deterministic', reason: 'deterministic_bypass' });
      expect(deps.router.decide).not.toHaveBeenCalled();
    },
  );

  it('rejects a proposal after the captured snapshot becomes stale', async () => {
    const deps = buildDeps();
    deps.snapshotValidator.execute.mockResolvedValue({ status: 'stale' });
    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Compra confirmada',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });
    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'stale_context', errorCode: 'STALE_CONTEXT' }),
    );
  });

  it('maps router failure without suppressing the caller', async () => {
    const deps = buildDeps();
    deps.router.decide.mockRejectedValue(new Error('provider down'));
    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Compra confirmada',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });
    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'router_failure', errorCode: 'PROVIDER_ERROR' }),
    );
  });

  it('records malformed provider output as INVALID_OUTPUT without exposing its body', async () => {
    const deps = buildDeps();
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'register_expense' },
      providerBody: 'raw private response',
    });

    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Compra confirmada',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });

    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'router_failure', errorCode: 'INVALID_OUTPUT' }),
    );
    expect(deps.telemetry.record).toHaveBeenCalledOnce();
    expect(JSON.stringify(deps.telemetry.record.mock.calls)).not.toContain('providerBody');
  });

  it.each([
    ['MODEL_REFUSAL', 'MODEL_REFUSAL'],
    ['TIMEOUT', 'TIMEOUT'],
    ['INVALID_OUTPUT', 'INVALID_OUTPUT'],
    ['PROVIDER_ERROR', 'PROVIDER_ERROR'],
  ] as const)('records one sanitized failed outcome for %s', async (_name, code) => {
    const deps = buildDeps();
    deps.router.decide.mockResolvedValue({
      status: 'failed',
      code,
      metadata: {
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 12,
        inputTokens: 10,
        outputTokens: 3,
      },
    });

    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'Compra confirmada',
      conversationState: state,
      deterministicDecision: { kind: 'expense_guidance' },
    });

    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'router_failure', errorCode: code }),
    );
    expect(deps.snapshotValidator.execute).toHaveBeenCalledTimes(1);
    expect(deps.telemetry.record).toHaveBeenCalledOnce();
  });

  it('records forbidden proposals without exposing authorization evidence', async () => {
    const deps = buildDeps();
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'request_save_retry' },
      metadata: {
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 12,
        inputTokens: 10,
        outputTokens: 3,
      },
    });

    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-private',
      externalMessageId: 'message-private',
      rawMessage: 'guardalo',
      conversationState: state,
      deterministicDecision: { kind: 'fsm_handler' },
    });

    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({ policyOutcome: 'forbidden_action' }),
    );
    expect(JSON.stringify(result)).not.toContain('user-private');
    expect(JSON.stringify(result)).not.toContain('message-private');
  });

  it.each([
    [{ mode: 'off' as const, reason: 'state_off' as const }, 'disabled'],
    [{ mode: 'off' as const, reason: 'not_sampled' as const }, 'not_sampled'],
  ])(
    'records skipped outcomes without projecting or calling the router',
    async (resolution, outcome) => {
      const deps = buildDeps();
      deps.policy.resolve.mockReturnValue(resolution);
      const execute = vi.spyOn(deps.projector, 'execute');

      const result = await new ObserveSemanticRouting(deps).execute({
        userId: 'user-1',
        externalMessageId: 'message-1',
        rawMessage: 'hola',
        conversationState: state,
        deterministicDecision: { kind: 'fsm_handler' },
      });

      expect(result).toEqual({ status: 'deterministic', reason: resolution.reason });
      expect(deps.telemetry.record).toHaveBeenCalledWith(
        expect.objectContaining({ policyOutcome: outcome }),
      );
      expect(execute).not.toHaveBeenCalled();
      expect(deps.router.decide).not.toHaveBeenCalled();
      expect(deps.telemetry.record).toHaveBeenCalledOnce();
    },
  );

  it('records invalid state context once and never calls the router', async () => {
    const deps = buildDeps();
    const invalidReview: ConversationState = {
      ...state,
      currentState: 'EXPENSE_REVIEW',
      statePayload: { legacy: true },
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    };
    const result = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'corregir',
      conversationState: invalidReview,
      deterministicDecision: { kind: 'fsm_handler' },
    });

    expect(result).toEqual({ status: 'deterministic', reason: 'shadow_only' });
    expect(deps.telemetry.record).toHaveBeenCalledWith(
      expect.objectContaining({
        policyOutcome: 'invalid_context',
        errorCode: 'INVALID_STATE_CONTEXT',
      }),
    );
    expect(deps.router.decide).not.toHaveBeenCalled();
    expect(deps.telemetry.record).toHaveBeenCalledOnce();
  });

  it('uses the validated runtime substep for policy resolution and telemetry', async () => {
    const deps = buildDeps();
    const idkState: ConversationState = {
      ...state,
      currentState: 'ONBOARDING_SHEET',
      statePayload: {
        selectedFileId: 'file-1',
        sheetList: [{ name: 'Gastos', index: 0 }],
        step: 'idk',
      },
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    };
    await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'la primera',
      conversationState: idkState,
      deterministicDecision: { kind: 'fsm_handler' },
    });

    expect(deps.policy.resolve).toHaveBeenCalledWith(expect.objectContaining({ substep: 'idk' }));
    expect(deps.telemetry.record).toHaveBeenCalledWith(expect.objectContaining({ substep: 'idk' }));
  });

  it('returns one snapshot-bound enabled file option turn and finalizes its telemetry once', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
    deps.router.decide.mockResolvedValue({
      status: 'proposed',
      decision: { action: 'select_option', userReference: 'el de gastos' },
      metadata: {
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        latencyMs: 12,
        inputTokens: 10,
        outputTokens: 3,
      },
    });
    const fileState: ConversationState = {
      ...state,
      revision: '8',
      currentState: 'ONBOARDING_FILE',
      statePayload: {
        fileList: [
          {
            id: 'provider-file-1',
            name: 'Gastos 2026',
            mimeType: 'application/vnd.google-apps.spreadsheet',
            modifiedAt: '2026-09-17T10:00:00.000Z',
          },
        ],
      },
    };

    const turn = await new ObserveSemanticRouting(deps).execute({
      userId: 'user-1',
      externalMessageId: 'message-1',
      rawMessage: 'el de gastos',
      conversationState: fileState,
      deterministicDecision: { kind: 'fsm_handler' },
    });
    expect(turn).toMatchObject({
      status: 'option_selection',
      expected: { revision: '8', currentState: 'ONBOARDING_FILE' },
      snapshot: { options: [{ position: 1, label: 'Gastos 2026' }] },
    });
    if (turn.status !== 'option_selection') throw new Error('Expected option selection');
    const observer = new ObserveSemanticRouting(deps);
    const secondTurn = await observer.execute({
      userId: 'user-1',
      externalMessageId: 'message-2',
      rawMessage: 'el de gastos',
      conversationState: fileState,
      deterministicDecision: { kind: 'fsm_handler' },
    });
    if (secondTurn.status !== 'option_selection') throw new Error('Expected option selection');
    observer.recordOptionDispatch(secondTurn, { status: 'selected' });
    observer.recordOptionDispatch(secondTurn, { status: 'selected' });
    expect(deps.telemetry.record).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, 'idk'] as const)(
    'returns a snapshot-bound enabled sheet option turn in the %s substep',
    async (step) => {
      const deps = buildDeps();
      deps.policy.resolve.mockReturnValue({ mode: 'enabled', cohortBucket: 1, sampleBucket: 2 });
      deps.router.decide.mockResolvedValue({
        status: 'proposed',
        decision: { action: 'select_option', userReference: 'la hoja de gastos' },
        metadata: {
          provider: 'openai',
          model: 'gpt-4o-mini-2024-07-18',
          promptVersion: 'semantic-openai-v14',
          contractVersion: 'semantic-contract-v12',
          latencyMs: 12,
          inputTokens: 10,
          outputTokens: 3,
        },
      });
      const sheetState: ConversationState = {
        ...state,
        revision: '9',
        currentState: 'ONBOARDING_SHEET',
        statePayload: {
          selectedFileId: 'provider-file-1',
          selectedFileName: 'Gastos 2026',
          provider: 'google',
          sheetList: [{ name: 'Gastos', index: 0 }],
          ...(step === undefined ? {} : { step }),
        },
      };

      await expect(
        new ObserveSemanticRouting(deps).execute({
          userId: 'user-1',
          externalMessageId: 'message-sheet',
          rawMessage: 'la hoja de gastos',
          conversationState: sheetState,
          deterministicDecision: { kind: 'fsm_handler' },
        }),
      ).resolves.toMatchObject({
        status: 'option_selection',
        expected: { revision: '9', currentState: 'ONBOARDING_SHEET' },
        snapshot: {
          state: 'ONBOARDING_SHEET',
          substep: step ?? null,
          options: [{ position: 1, label: 'Gastos' }],
        },
      });
    },
  );

  it('bypasses the semantic provider for existing numbered, search and direct URL file paths', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'off', reason: 'deterministic_bypass' });
    const fileState: ConversationState = {
      ...state,
      currentState: 'ONBOARDING_FILE',
      statePayload: {
        fileList: [
          {
            id: 'file-1',
            name: 'Gastos',
            mimeType: 'application/vnd.google-apps.spreadsheet',
            modifiedAt: '2026-09-17T10:00:00.000Z',
          },
        ],
      },
    };
    const observer = new ObserveSemanticRouting(deps);
    for (const rawMessage of [
      '1',
      'ninguno de estos',
      'https://drive.google.com/file/d/a/view',
      'https://docs.google.com/spreadsheets/d/a/edit',
      'https://evil.example/spreadsheets/d/a/edit',
    ]) {
      await observer.execute({
        userId: 'user-1',
        externalMessageId: rawMessage,
        rawMessage,
        conversationState: fileState,
        deterministicDecision: { kind: 'fsm_handler' },
      });
      expect(deps.policy.resolve).toHaveBeenLastCalledWith(
        expect.objectContaining({ messageKind: 'sensitive_command' }),
      );
    }
    expect(deps.router.decide).not.toHaveBeenCalled();
  });

  it.each([
    { label: 'empty list', payload: { provider: 'google', fileList: [] }, rawMessage: 'Gastos' },
    {
      label: 'active search',
      payload: { provider: 'google', step: 'searching' },
      rawMessage: 'Gastos',
    },
    {
      label: 'search link',
      payload: { provider: 'google', step: 'searching' },
      rawMessage: 'https://docs.google.com/spreadsheets/d/abc/edit',
    },
  ])(
    'keeps $label in deterministic file routing before semantic selection',
    async ({ payload, rawMessage }) => {
      const deps = buildDeps();
      deps.policy.resolve.mockReturnValue({ mode: 'off', reason: 'deterministic_bypass' });
      const result = await new ObserveSemanticRouting(deps).execute({
        userId: 'user-1',
        externalMessageId: 'message-1',
        rawMessage,
        conversationState: { ...state, currentState: 'ONBOARDING_FILE', statePayload: payload },
        deterministicDecision: { kind: 'fsm_handler' },
      });
      expect(result).toEqual({ status: 'deterministic', reason: 'deterministic_bypass' });
      expect(deps.policy.resolve).toHaveBeenCalledWith(
        expect.objectContaining({ messageKind: 'sensitive_command' }),
      );
      expect(deps.router.decide).not.toHaveBeenCalled();
    },
  );

  it('bypasses the semantic provider for numbered, IDK and empty-confirm sheet paths', async () => {
    const deps = buildDeps();
    deps.policy.resolve.mockReturnValue({ mode: 'off', reason: 'deterministic_bypass' });
    const observer = new ObserveSemanticRouting(deps);
    const baseSheetState: ConversationState = {
      ...state,
      currentState: 'ONBOARDING_SHEET',
      statePayload: {
        selectedFileId: 'file-1',
        selectedFileName: 'Gastos 2026',
        provider: 'google',
        sheetList: [{ name: 'Gastos', index: 0 }],
      },
    };
    for (const rawMessage of ['1', 'no sé', 'no tengo idea']) {
      await observer.execute({
        userId: 'user-1',
        externalMessageId: rawMessage,
        rawMessage,
        conversationState: baseSheetState,
        deterministicDecision: { kind: 'fsm_handler' },
      });
      expect(deps.policy.resolve).toHaveBeenLastCalledWith(
        expect.objectContaining({ messageKind: 'sensitive_command' }),
      );
    }
    await observer.execute({
      userId: 'user-1',
      externalMessageId: 'confirm',
      rawMessage: 'sí',
      conversationState: {
        ...baseSheetState,
        statePayload: {
          ...baseSheetState.statePayload,
          selectedSheetName: 'Gastos',
          step: 'empty-sheet-confirm',
        },
      },
      deterministicDecision: { kind: 'fsm_handler' },
    });
    expect(deps.policy.resolve).toHaveBeenLastCalledWith(
      expect.objectContaining({ messageKind: 'sensitive_command' }),
    );
    expect(deps.router.decide).not.toHaveBeenCalled();
  });
});
