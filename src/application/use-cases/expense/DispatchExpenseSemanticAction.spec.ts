import { describe, expect, it, vi } from 'vitest';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { ListExpenseCategories } from './ListExpenseCategories';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { createExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';
import { DispatchExpenseSemanticAction } from './DispatchExpenseSemanticAction';
import { ExpenseDateInvalidError } from '../../services/ExpenseDateInvalidError';

const state: ConversationState = {
  userId: 'user-1',
  revision: '7',
  currentState: 'IDLE',
  statePayload: null,
  enteredAt: new Date('2026-09-15T10:00:00.000Z'),
  expiresAt: null,
  updatedAt: new Date('2026-09-15T10:00:00.000Z'),
};

const payload = {
  extracted: {
    monto: 16.55,
    moneda: 'EUR',
    categoriaRaw: 'Mercadona',
    subcategoriaRaw: null,
    fechaRaw: '2026-09-11',
    medioPago: 'CREDITO SANTANDER',
    confianzaCategoria: 'alta',
    confianzaSubcategoria: 'nula',
  },
  rawMessage: 'Mercadona 16,55 EUR',
  resolvedDate: '2026-09-11',
  resolvedCategory: null,
  resolvedCategoryId: null,
  categoryStatus: 'none',
} satisfies ExpenseReviewPayload;

function buildTransitionState() {
  return {
    execute: vi.fn().mockResolvedValue({ status: 'updated' }),
    currentState: vi.fn().mockReturnValue(null),
  };
}

function input(overrides: Partial<Parameters<DispatchExpenseSemanticAction['execute']>[0]> = {}) {
  return {
    userId: 'user-1',
    externalId: 'chat-1',
    externalMessageId: 'message-1',
    receivedAt: '2026-09-15T10:00:00.000Z',
    channel: 'telegram' as const,
    rawMessage: payload.rawMessage,
    conversationState: state,
    expected: { revision: '7', currentState: 'IDLE', expiry: 'unexpired' as const },
    decision: { action: 'register_expense' as const },
    ...overrides,
  };
}

describe('DispatchExpenseSemanticAction', () => {
  it('propagates date validation to the worker without generic recovery', async () => {
    const error = new ExpenseDateInvalidError('unsupported-format');
    const transitionState = buildTransitionState();
    const useCase = new DispatchExpenseSemanticAction({
      snapshotValidator: { execute: vi.fn().mockResolvedValue({ status: 'current', state }) },
      transitionState,
      registerExpense: { interpret: vi.fn().mockRejectedValue(error) },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });
    await expect(useCase.execute(input())).rejects.toBe(error);
    expect(transitionState.execute).toHaveBeenCalledTimes(1);
    expect(transitionState.execute).toHaveBeenCalledWith(
      expect.objectContaining({ targetState: 'EXPENSE_RECEIVING' }),
    );
  });
  it('revalidates the snapshot and passes the unchanged original message to interpretation', async () => {
    const interpret = vi.fn().mockResolvedValue({ status: 'ready_for_review', payload });
    const snapshotValidator = {
      execute: vi.fn().mockResolvedValue({ status: 'current', state }),
    };
    const useCase = new DispatchExpenseSemanticAction({
      snapshotValidator,
      transitionState: buildTransitionState(),
      registerExpense: { interpret },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(useCase.execute(input())).resolves.toEqual({
      status: 'review_required',
      payload,
    });
    expect(snapshotValidator.execute).toHaveBeenCalledWith({
      userId: 'user-1',
      expected: input().expected,
    });
    expect(interpret).toHaveBeenCalledWith({
      userId: 'user-1',
      rawMessage: payload.rawMessage,
      channel: 'telegram',
    });
  });

  it('maps missing data and zero-amount review without adding a save capability', async () => {
    const interpret = vi
      .fn()
      .mockResolvedValueOnce({ status: 'needs_clarification', missingField: 'moneda' })
      .mockResolvedValueOnce({
        status: 'needs_zero_confirmation',
        payload: { ...payload, awaitingZeroConfirmation: true },
      });
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: { execute: vi.fn().mockResolvedValue({ status: 'current', state }) },
      registerExpense: { interpret },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(useCase.execute(input())).resolves.toEqual({
      status: 'missing_data',
      field: 'moneda',
    });
    await expect(useCase.execute(input())).resolves.toMatchObject({
      status: 'review_required',
      payload: { awaitingZeroConfirmation: true },
    });
    expect(Object.keys(useCase)).not.toContain('save');
  });

  it.each(['stale', 'expired', 'missing', 'operation_in_progress'] as const)(
    'rejects a %s snapshot before interpretation',
    async (status) => {
      const interpret = vi.fn();
      const useCase = new DispatchExpenseSemanticAction({
        transitionState: buildTransitionState(),
        snapshotValidator: { execute: vi.fn().mockResolvedValue({ status }) },
        registerExpense: { interpret },
        completeClarification: { execute: vi.fn() },
        correctExpense: { execute: vi.fn() },
        queuePendingExpense: { execute: vi.fn() },
      });

      await expect(useCase.execute(input())).resolves.toEqual({
        status: 'clarification_required',
        reason: 'stale_context',
      });
      expect(interpret).not.toHaveBeenCalled();
    },
  );

  it('propagates interpretation persistence failures without generic recovery', async () => {
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: { execute: vi.fn().mockResolvedValue({ status: 'current', state }) },
      registerExpense: { interpret: vi.fn().mockRejectedValue(new Error('extractor failed')) },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(useCase.execute(input())).rejects.toThrow('extractor failed');
  });

  it('completes clarification through the dedicated boundary with the persisted payload', async () => {
    const clarifying = {
      ...state,
      currentState: 'EXPENSE_CLARIFYING' as const,
      statePayload: {
        _type: 'ExpenseClarificationState',
        missingField: 'moneda',
        partialExtracted: { ...payload.extracted, moneda: null },
        rawMessage: 'Mercadona 16,55',
        queueRegisteredCount: 1,
      },
    };
    const complete = vi.fn().mockResolvedValue({ status: 'ready_for_review', payload });
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: clarifying }),
      },
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: complete },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: clarifying,
          expected: {
            revision: '7',
            currentState: 'EXPENSE_CLARIFYING',
            expiry: 'unexpired',
          },
          rawMessage: 'euros',
          decision: { action: 'provide_missing_expense_data' },
        }),
      ),
    ).resolves.toEqual({ status: 'review_required', payload });
    expect(complete).toHaveBeenCalledWith({
      userId: 'user-1',
      rawReply: 'euros',
      channel: 'telegram',
      statePayload: clarifying.statePayload,
    });
  });

  it('queues a semantic new expense during review without correction interpretation', async () => {
    const review = { ...state, currentState: 'EXPENSE_REVIEW' as const, statePayload: payload };
    const queue = vi.fn().mockResolvedValue({ status: 'queued', pendingCount: 1 });
    const correct = vi.fn();
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: review }),
      },
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: vi.fn() },
      queuePendingExpense: { execute: queue },
      correctExpense: { execute: correct },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: review,
          expected: { revision: '7', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
        }),
      ),
    ).resolves.toEqual({ status: 'expense_queued', pendingCount: 1 });
    expect(queue).toHaveBeenCalledOnce();
    expect(correct).not.toHaveBeenCalled();
  });

  it('uses validated correction mode and returns a fresh review', async () => {
    const review = { ...state, currentState: 'EXPENSE_REVIEW' as const, statePayload: payload };
    const corrected = { ...payload, extracted: { ...payload.extracted, monto: 25 } };
    const correct = vi.fn().mockResolvedValue({ status: 'corrected', payload: corrected });
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: review }),
      },
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: correct },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: review,
          expected: { revision: '7', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
          rawMessage: 'sí, pero cambia el importe a 25',
          decision: { action: 'correct_expense' },
        }),
      ),
    ).resolves.toEqual({ status: 'review_required', payload: corrected });
    expect(correct).toHaveBeenCalledWith(
      expect.objectContaining({
        rawMessage: 'sí, pero cambia el importe a 25',
        intentMode: 'validated_correction',
      }),
    );
  });

  it('replaces a clarification with only the new original message and preserves queue progress', async () => {
    const clarifying = {
      ...state,
      currentState: 'EXPENSE_CLARIFYING' as const,
      statePayload: {
        _type: 'ExpenseClarificationState',
        missingField: 'monto',
        partialExtracted: { ...payload.extracted, monto: null },
        rawMessage: 'Borrador anterior',
        queueRegisteredCount: 2,
      },
    };
    const interpret = vi.fn().mockResolvedValue({ status: 'ready_for_review', payload });
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: clarifying }),
      },
      registerExpense: { interpret },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: clarifying,
          expected: {
            revision: '7',
            currentState: 'EXPENSE_CLARIFYING',
            expiry: 'unexpired',
          },
          rawMessage: 'Taxi 25 EUR',
        }),
      ),
    ).resolves.toEqual({ status: 'review_required', payload });
    expect(interpret).toHaveBeenCalledOnce();
    expect(interpret).toHaveBeenCalledWith({
      userId: 'user-1',
      rawMessage: 'Taxi 25 EUR',
      channel: 'telegram',
      queueRegisteredCount: 2,
    });
  });

  it('does not report a clarification replacement when extraction fails', async () => {
    const clarifying = {
      ...state,
      currentState: 'EXPENSE_CLARIFYING' as const,
      statePayload: {
        _type: 'ExpenseClarificationState',
        missingField: 'monto',
        partialExtracted: { ...payload.extracted, monto: null },
        rawMessage: 'Borrador anterior',
      },
    };
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: clarifying }),
      },
      registerExpense: { interpret: vi.fn().mockRejectedValue(new Error('extractor failed')) },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: clarifying,
          expected: {
            revision: '7',
            currentState: 'EXPENSE_CLARIFYING',
            expiry: 'unexpired',
          },
          rawMessage: 'Taxi 25 EUR',
        }),
      ),
    ).rejects.toThrow('extractor failed');
  });

  it('reports review queue overflow without invoking correction interpretation', async () => {
    const review = { ...state, currentState: 'EXPENSE_REVIEW' as const, statePayload: payload };
    const correct = vi.fn();
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: review }),
      },
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: correct },
      queuePendingExpense: {
        execute: vi.fn().mockResolvedValue({ status: 'full', pendingCount: 2 }),
      },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: review,
          expected: { revision: '7', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
          rawMessage: 'Taxi 25 EUR',
        }),
      ),
    ).resolves.toEqual({ status: 'queue_full', pendingCount: 2 });
    expect(correct).not.toHaveBeenCalled();
  });

  it.each([
    ['invalid_subcategory', 'invalid_subcategory'],
    ['cycle_limit', 'correction_cycle_limit'],
    ['not_interpretable', 'correction_not_interpretable'],
  ] as const)('maps %s correction outcomes to bounded guidance', async (status, reason) => {
    const review = { ...state, currentState: 'EXPENSE_REVIEW' as const, statePayload: payload };
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: review }),
      },
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn().mockResolvedValue({ status }) },
      queuePendingExpense: { execute: vi.fn() },
    });

    await expect(
      useCase.execute(
        input({
          conversationState: review,
          expected: { revision: '7', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
          decision: { action: 'correct_expense' },
        }),
      ),
    ).resolves.toEqual({ status: 'clarification_required', reason });
  });

  it('normalizes a legacy review before one validated correction call', async () => {
    const review = {
      ...state,
      currentState: 'EXPENSE_REVIEW' as const,
      statePayload: payload,
    };
    const correct = vi.fn().mockResolvedValue({ status: 'corrected', payload });
    const useCase = new DispatchExpenseSemanticAction({
      transitionState: buildTransitionState(),
      snapshotValidator: {
        execute: vi.fn().mockResolvedValue({ status: 'current', state: review }),
      },
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: correct },
      queuePendingExpense: { execute: vi.fn() },
    });

    await useCase.execute(
      input({
        conversationState: review,
        expected: { revision: '7', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
        decision: { action: 'correct_expense' },
      }),
    );

    expect(correct).toHaveBeenCalledOnce();
    const correctionInput = correct.mock.calls[0]?.[0] as {
      intentMode: string;
      state: { payload: ExpenseReviewPayload };
    };
    expect(correctionInput.intentMode).toBe('validated_correction');
    expect(correctionInput.state.payload).toMatchObject({
      resolvedSubcategory: null,
      resolvedSubcategoryId: null,
      subcategoryStatus: 'none',
      subcategoryEnabled: false,
    });
  });
});

describe('read-only category tool dispatch', () => {
  function harness() {
    const review: ConversationState = {
      ...state,
      currentState: 'EXPENSE_REVIEW',
      expiresAt: new Date(Date.now() + 600000),
      statePayload: {
        ...payload,
        reviewBinding: { ...createExpenseReviewBinding(), presentedAt: new Date().toISOString() },
      },
    };
    const repository = { findByUserId: vi.fn(() => Promise.resolve(review)) };
    const users = { findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: state.userId }) };
    const configs = {
      findByUserId: vi
        .fn()
        .mockResolvedValue({ id: 'sheet-1', userId: state.userId, isActive: true }),
    };
    const categories = {
      findActiveBySpreadsheetId: vi.fn().mockResolvedValue([
        { spreadsheetId: 'sheet-1', isActive: true, rawValue: 'Comida' },
        { spreadsheetId: 'sheet-1', isActive: true, rawValue: 'Transporte' },
        { spreadsheetId: 'sheet-1', isActive: false, rawValue: 'Archivada' },
        { spreadsheetId: 'foreign', isActive: true, rawValue: 'Privada' },
      ]),
    };
    const writes = {
      transitionState: buildTransitionState(),
      registerExpense: { interpret: vi.fn() },
      completeClarification: { execute: vi.fn() },
      correctExpense: { execute: vi.fn() },
      queuePendingExpense: { execute: vi.fn() },
    };
    const snapshotValidator = new ValidateConversationSnapshot(repository as never);
    const dispatch = new DispatchExpenseSemanticAction({
      ...writes,
      snapshotValidator,
      listCategories: new ListExpenseCategories({
        users,
        configs,
        categories,
        logger: { error: vi.fn() },
      }),
    });
    const turn = input({
      conversationState: review,
      expected: { revision: review.revision, currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
      decision: { action: 'list_expense_categories' },
    });
    return { review, repository, users, configs, categories, writes, dispatch, turn };
  }

  it('returns only current active labels and preserves the entire review', async () => {
    const h = harness();
    const before = structuredClone(h.review);
    expect(await h.dispatch.execute(h.turn)).toEqual({
      status: 'categories_result',
      result: { code: 'available', labels: ['Comida', 'Transporte'] },
    });
    expect(h.users.findByMessagingIdentity).toHaveBeenCalledWith('telegram', 'chat-1');
    expect(h.categories.findActiveBySpreadsheetId).toHaveBeenCalledExactlyOnceWith('sheet-1');
    expect(h.review).toEqual(before);
    expect(h.writes.transitionState.execute).not.toHaveBeenCalled();
    expect(h.writes.registerExpense.interpret).not.toHaveBeenCalled();
    expect(h.writes.correctExpense.execute).not.toHaveBeenCalled();
    expect(h.writes.queuePendingExpense.execute).not.toHaveBeenCalled();
  });

  it.each(['empty', 'missing_configuration', 'unavailable'] as const)(
    'returns typed %s results without mutating review',
    async (code) => {
      const h = harness();
      if (code === 'empty') h.categories.findActiveBySpreadsheetId.mockResolvedValue([]);
      if (code === 'missing_configuration') h.configs.findByUserId.mockResolvedValue(null);
      if (code === 'unavailable')
        h.categories.findActiveBySpreadsheetId.mockRejectedValue(new Error('db'));
      const before = structuredClone(h.review);
      expect(await h.dispatch.execute(h.turn)).toEqual({
        status: 'categories_result',
        result: { code },
      });
      expect(h.review).toEqual(before);
    },
  );

  it.each(['expired', 'outdated', 'unpresented', 'foreign_identity'] as const)(
    'rejects %s authority before catalog lookup',
    async (kind) => {
      const h = harness();
      if (kind === 'expired') h.review.expiresAt = new Date(0);
      if (kind === 'outdated') h.review.revision = '8';
      if (kind === 'unpresented') h.review.statePayload = { ...payload };
      if (kind === 'foreign_identity')
        h.users.findByMessagingIdentity.mockResolvedValue({ userId: 'other' });
      const outcome = await h.dispatch.execute(h.turn);
      expect(
        outcome.status === 'clarification_required' ||
          (outcome.status === 'categories_result' && outcome.result.code === 'unavailable'),
      ).toBe(true);
      expect(h.categories.findActiveBySpreadsheetId).not.toHaveBeenCalled();
    },
  );

  it('discards labels if a newer review arrives while reading the catalog', async () => {
    const h = harness();
    h.categories.findActiveBySpreadsheetId.mockImplementation(() => {
      h.review.revision = '8';
      return Promise.resolve([{ spreadsheetId: 'sheet-1', isActive: true, rawValue: 'Comida' }]);
    });
    expect(await h.dispatch.execute(h.turn)).toEqual({
      status: 'clarification_required',
      reason: 'stale_context',
      toolDispatched: true,
    });
  });

  it('discards labels if the configured destination changes while reading', async () => {
    const h = harness();
    h.configs.findByUserId
      .mockResolvedValueOnce({ id: 'sheet-1', userId: state.userId, isActive: true })
      .mockResolvedValueOnce({ id: 'sheet-2', userId: state.userId, isActive: true });
    expect(await h.dispatch.execute(h.turn)).toEqual({
      status: 'categories_result',
      result: { code: 'unavailable' },
    });
  });
});
