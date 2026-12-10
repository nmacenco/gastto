import { tryNormalizeExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import type { IConversationStateRepository } from '../../../domain/ports/repositories';
import { TransitionConversationState } from '../conversation/TransitionConversationState';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { createExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';
import { GenerateExpenseSummaryUseCase } from './GenerateExpenseSummaryUseCase';
import { RequestExpenseReviewControls } from './RequestExpenseReviewControls';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { ResolveExpenseSummaryActionUseCase } from './ResolveExpenseSummaryActionUseCase';
import type { RegisterExpenseUseCase } from './RegisterExpense';
import { CancelExpenseRegistrationUseCase } from './CancelExpenseRegistrationUseCase';

function harness(presented = true, capable = true) {
  const payload: ExpenseReviewPayload = {
    rawMessage: 'Restaurante 10 EUR',
    extracted: {
      monto: 10,
      moneda: 'EUR',
      categoriaRaw: null,
      subcategoriaRaw: null,
      fechaRaw: null,
      medioPago: null,
      confianzaCategoria: 'nula',
      confianzaSubcategoria: 'nula',
    },
    resolvedDate: '2026-12-01',
    resolvedCategory: null,
    resolvedCategoryId: null,
    categoryStatus: 'none',
    reviewBinding: {
      ...createExpenseReviewBinding(),
      presentedAt: presented ? new Date().toISOString() : null,
    },
  };
  let state: ConversationState = {
    userId: 'owner',
    revision: '1',
    currentState: 'EXPENSE_REVIEW',
    statePayload: { ...payload },
    enteredAt: new Date(),
    updatedAt: new Date(),
    expiresAt: new Date(Date.now() + 600_000),
  };
  const write = vi.fn<IConversationStateRepository['transition']>((input) => {
    if (
      state.revision !== input.expected.revision ||
      state.currentState !== input.expected.currentState
    )
      return Promise.resolve({ status: 'stale' as const });
    state = {
      ...state,
      revision: String(Number(state.revision) + 1),
      currentState: input.nextState,
      statePayload: input.payload,
      expiresAt: input.expiresAt,
      updatedAt: new Date(),
    };
    return Promise.resolve({ status: 'updated' as const, state: structuredClone(state) });
  });
  const repository: IConversationStateRepository = {
    findByUserId: vi.fn(() => Promise.resolve(structuredClone(state))),
    create: vi.fn(() => Promise.resolve(structuredClone(state))),
    findExpired: vi.fn(() => Promise.resolve([])),
    transition: write,
  };
  const transition = new TransitionConversationState(repository);
  let owned = true;
  const run = <T>(operation: () => Promise<T>) =>
    transition.runWithState(structuredClone(state), operation, () => Promise.resolve(owned));
  const snapshot = new ValidateConversationSnapshot(repository, (id) =>
    transition.isExecutionCurrent(id),
  );
  const present = vi.fn().mockResolvedValue({ status: 'success' });
  const generator = new GenerateExpenseSummaryUseCase(
    { findAverageAmountByUserId: vi.fn().mockResolvedValue(null) },
    transition,
  );
  const controls = new RequestExpenseReviewControls({
    users: { findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: 'owner' }) },
    snapshotValidator: snapshot,
    generateSummary: generator,
    presenter: () =>
      capable
        ? {
            presentSummary: present,
            requestHighAmountConfirmation: present,
            showTimeoutWarning: vi.fn(),
            notifyCancellation: vi.fn(),
          }
        : null,
  });
  const messaging = { sendMessage: vi.fn().mockResolvedValue({ status: 'success' }) };
  const cancel = new CancelExpenseRegistrationUseCase({
    transitionState: transition,
    messagingPort: messaging,
  });
  const save = vi.fn().mockResolvedValue({ sheetName: 'Test' });
  const actions = new ResolveExpenseSummaryActionUseCase({
    registerExpense: { save } as unknown as RegisterExpenseUseCase,
    transitionState: transition,
    messagingPort: messaging,
    cancelExpenseRegistration: cancel,
    operationLogRepo: { create: vi.fn() },
  });
  const request = (intent: 'show' | 'confirm' | 'cancel') =>
    controls.execute({
      userId: 'owner',
      externalId: 'chat',
      channel: 'telegram',
      expected: transition.precondition(state, 'unexpired'),
      intent,
      sourceMessageId: 'message',
    });
  const callback = () => ({
    version: 1 as const,
    action: 'confirm' as const,
    operationId: payload.reviewBinding!.operationId,
    reviewRevision: payload.reviewBinding!.revision,
  });
  return {
    run,
    request,
    transition,
    controls,
    present,
    state: () => structuredClone(state),
    repository,
    write,
    payload,
    callback,
    actions,
    save,
    cancel,
    loseLease: () => {
      owned = false;
    },
  };
}

describe('normal review controls with real application state and authorization', () => {
  it.each(['confirm', 'cancel'] as const)(
    'requesting %s preserves the presented review without execution',
    async (intent) => {
      const h = harness();
      const before = h.state();
      await h.run(async () =>
        expect(await h.request(intent)).toEqual({ status: 'current_controls' }),
      );
      expect(h.state()).toEqual(before);
      expect(h.present).not.toHaveBeenCalled();
      expect(h.save).not.toHaveBeenCalled();
    },
  );
  it('does not disclose or present a review from another identity', async () => {
    const h = harness();
    const before = h.state();
    await h.run(async () =>
      expect(
        await h.controls.execute({
          userId: 'intruder',
          externalId: 'chat',
          channel: 'telegram',
          expected: h.transition.precondition(before),
          intent: 'show',
          sourceMessageId: 'foreign',
        }),
      ).toEqual({ status: 'invalid' }),
    );
    expect(h.state()).toEqual(before);
    expect(h.present).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });

  it('an expired review cannot recover buttons or execute its earlier confirmation', async () => {
    const h = harness();
    await h.run(async () => {
      const current = h.transition.currentState('owner')!;
      await h.transition.execute({
        userId: 'owner',
        targetState: 'EXPENSE_REVIEW',
        payload: current.statePayload,
        expiresAt: new Date(Date.now() - 1000),
      });
      const before = h.state();
      expect(await h.request('show')).toEqual({ status: 'expired' });
      expect(
        await h.actions.execute({
          userId: 'owner',
          chatId: 'chat',
          channel: 'telegram',
          authorization: {
            kind: 'callback',
            callbackData: h.callback(),
            receivedAt: new Date().toISOString(),
            sourceMessageId: 'expired',
          },
        }),
      ).toEqual({ status: 'expired' });
      expect(h.state()).toEqual(before);
    });
    expect(h.present).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });

  it('does not replace missing keyboard capability with text authorization', async () => {
    const h = harness(false, false);
    await h.run(async () => expect(await h.request('show')).toEqual({ status: 'unavailable' }));
    expect(h.present).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });

  it('explicit recovery supersedes controls while preserving draft and deadline', async () => {
    const h = harness();
    const before = h.state();
    await h.run(async () => expect(await h.request('show')).toMatchObject({ status: 'presented' }));
    expect(h.state().expiresAt).toEqual(before.expiresAt);
    expect(h.state().statePayload?.rawMessage).toEqual(before.statePayload?.rawMessage);
    expect(h.state().statePayload?.reviewBinding).toMatchObject({
      revision: 2,
    });
    expect(
      tryNormalizeExpenseReviewPayload(h.state().statePayload)?.reviewBinding?.presentedAt,
    ).toEqual(expect.any(String));
    await h.run(async () =>
      expect(
        await h.actions.execute({
          userId: 'owner',
          chatId: 'chat',
          channel: 'telegram',
          authorization: {
            kind: 'callback',
            callbackData: h.callback(),
            receivedAt: new Date().toISOString(),
            sourceMessageId: 'old',
          },
        }),
      ).toEqual({ status: 'stale' }),
    );
    expect(h.save).not.toHaveBeenCalled();
  });
  it('a resolved failed send never marks its new binding presented', async () => {
    const h = harness();
    h.present.mockResolvedValue({ status: 'failure', errorCode: 'DELIVERY' });
    await h.run(async () => expect(await h.request('show')).toEqual({ status: 'delivery_failed' }));
    expect(h.state().statePayload?.reviewBinding).toMatchObject({ revision: 2, presentedAt: null });
    expect(h.save).not.toHaveBeenCalled();
  });
  it('does not overwrite a newer review changed while a message is in flight', async () => {
    const h = harness();
    h.present.mockImplementation(async () => {
      const current = h.transition.currentState('owner')!;
      await h.transition.execute({
        userId: 'owner',
        targetState: 'EXPENSE_REVIEW',
        payload: { ...current.statePayload, rawMessage: 'new corrected review' },
        expiresAt: current.expiresAt,
      });
      return { status: 'success' };
    });
    await h.run(async () => expect(await h.request('show')).toEqual({ status: 'stale' }));
    expect(h.state().statePayload?.rawMessage).toBe('new corrected review');
    expect(h.state().statePayload?.reviewBinding).toMatchObject({ presentedAt: null });
  });
  it('a delivered message without a committed presentation cannot authorize a click', async () => {
    const h = harness();
    h.present.mockImplementation(() => {
      h.write.mockResolvedValueOnce({ status: 'stale' });
      return Promise.resolve({ status: 'success' });
    });
    await h.run(async () => expect(await h.request('show')).toEqual({ status: 'stale' }));
    expect(h.state().statePayload?.reviewBinding).toMatchObject({ presentedAt: null });
    expect(h.save).not.toHaveBeenCalled();
  });

  it('lease loss while delivering prevents presentation authorization and a nested scope cannot restore it', async () => {
    const h = harness();
    h.present.mockImplementation(() => {
      h.loseLease();
      return Promise.resolve({ status: 'success' });
    });
    await h.run(async () => {
      expect(await h.request('show')).toEqual({ status: 'stale' });
      await expect(
        h.transition.runWithState(h.state(), () => Promise.resolve(undefined)),
      ).rejects.toThrow();
    });
    expect(h.state().statePayload?.reviewBinding).toMatchObject({ presentedAt: null });
  });
  it.each(['confirm', 'cancel'] as const)(
    'rejects direct written %s authorization',
    async (action) => {
      const h = harness();
      const before = h.state();
      await h.run(async () =>
        expect(
          await h.actions.execute({
            userId: 'owner',
            chatId: 'chat',
            channel: 'telegram',
            action,
            authorization: {
              kind: 'text',
              receivedAt: new Date(Date.now() + 1000).toISOString(),
              sourceMessageId: 'text',
            },
          }),
        ).toEqual({ status: 'invalid' }),
      );
      expect(h.state()).toEqual(before);
      expect(h.save).not.toHaveBeenCalled();
    },
  );
  it('rejects semantic/text cancellation at its use case and permits only an exact formal escape', async () => {
    const h = harness();
    await h.run(async () => {
      const base = {
        userId: 'owner',
        chatId: 'chat',
        channel: 'telegram' as const,
        currentState: 'EXPENSE_REVIEW' as const,
      };
      expect(
        await h.cancel.execute({
          ...base,
          source: 'semantic',
          expected: h.transition.precondition(h.state()),
        }),
      ).toEqual({ status: 'not_requested' });
      expect(await h.cancel.execute({ ...base, source: 'text' })).toEqual({
        status: 'not_requested',
      });
      expect(
        await h.cancel.execute({
          ...base,
          source: 'formal',
          rawMessage: '/cancelar ahora',
          expected: h.transition.precondition(h.state()),
        }),
      ).toEqual({ status: 'not_requested' });
      expect(
        await h.cancel.execute({
          ...base,
          source: 'formal',
          rawMessage: '/cancelar',
          expected: h.transition.precondition(h.state()),
        }),
      ).toEqual({ status: 'cancelled' });
    });
    expect(h.state().currentState).toBe('IDLE');
    expect(h.save).not.toHaveBeenCalled();
  });
  it('a valid current button saves once; its duplicate cannot authorize another effect', async () => {
    const h = harness();
    const input = {
      userId: 'owner',
      chatId: 'chat',
      channel: 'telegram' as const,
      authorization: {
        kind: 'callback' as const,
        callbackData: h.callback(),
        receivedAt: new Date().toISOString(),
        sourceMessageId: 'click',
      },
    };
    await h.run(async () =>
      expect(await h.actions.execute(input)).toMatchObject({ status: 'handled' }),
    );
    await h.run(async () => expect(await h.actions.execute(input)).toEqual({ status: 'stale' }));
    expect(h.save).toHaveBeenCalledOnce();
  });
});
