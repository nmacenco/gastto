import { ConversationDecisionSchema } from '../../services/semantic-router/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import type { SpreadsheetConfig } from '../../../domain/entities/SpreadsheetConfig';
import type { IConversationStateRepository } from '../../../domain/ports/repositories';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import type { ExpenseCategoryChoiceCommit } from '../../ports/ExpenseCategoryChoiceCommit';
import type { VocabularySnapshot } from '../../ports/SettingsVocabularyCommit';
import type { ExpenseChoicePresenter } from '../../ports/output/expense-choice.presenter';
import {
  ResolveOptionReference,
  projectOptionSelectionSnapshot,
} from '../../services/semantic-router/ResolveOptionReference';
import { ProjectSemanticRouterInput } from '../../services/semantic-router/ProjectSemanticRouterInput';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { parseChoiceRecoveryCommand } from '../../services/expense-choice-controls';
import { TransitionConversationState } from '../conversation/TransitionConversationState';
import { CancelExpenseRegistrationUseCase } from './CancelExpenseRegistrationUseCase';
import { ResolveExpenseCategoryChoice } from './ResolveExpenseCategoryChoice';
import { RequestExpenseChoiceControls } from './RequestExpenseChoiceControls';
import { DispatchExpenseChoiceSelection } from './DispatchExpenseChoiceSelection';
import {
  parseExpenseCategoryChoice,
  type ExpenseCategoryChoiceState,
} from './ExpenseCategoryChoiceState';
import {
  encodeExpenseChoiceCallback,
  parseExpenseChoiceCallback,
} from '../../../domain/value-objects/expense-choice-callback';

function harness(
  count = 2,
  capable = true,
  naturalSelectionAvailable = true,
  kind: 'category' | 'subcategory' = 'category',
) {
  const original: ExpenseReviewPayload = {
    rawMessage: 'Café 12 EUR',
    extracted: {
      monto: 12,
      moneda: 'EUR',
      categoriaRaw: null,
      subcategoriaRaw: null,
      fechaRaw: null,
      medioPago: null,
      confianzaCategoria: 'nula',
      confianzaSubcategoria: 'nula',
    },
    resolvedDate: '2026-12-04',
    resolvedCategory: null,
    resolvedCategoryId: null,
    categoryStatus: 'none',
    reviewBinding: {
      operationId: 'abcdefghijklmnopqrstuv',
      revision: 1,
      presentedAt: '2026-12-04T00:00:00.000Z',
    },
    queueRegisteredCount: 2,
  };
  const baseline: VocabularySnapshot = {
    categories: Array.from({ length: count }, (_, index) => ({
      id: `category-${index}`,
      name: `Categoría ${String(index + 1).padStart(2, '0')}`,
      normalizedName: `categoría ${String(index + 1).padStart(2, '0')}`,
      isActive: true,
    })),
    subcategories: [],
  };
  if (kind === 'subcategory') {
    original.resolvedCategory = 'Comida';
    original.resolvedCategoryId = 'parent';
    original.categoryStatus = 'confirmed';
    original.extracted.categoriaRaw = 'Comida';
    baseline.subcategories = baseline.categories.map((row) => ({
      ...row,
      id: row.id.replace('category', 'child'),
      categoryId: 'parent',
      name: row.name.replace('Categoría', 'Hija'),
      normalizedName: row.normalizedName.replace('categoría', 'hija'),
    }));
    baseline.categories = [
      { id: 'parent', name: 'Comida', normalizedName: 'comida', isActive: true },
      { id: 'other-parent', name: 'Viajes', normalizedName: 'viajes', isActive: true },
    ];
    baseline.subcategories.push({
      id: 'foreign',
      categoryId: 'other-parent',
      name: 'Hija 01',
      normalizedName: 'hija 01',
      isActive: true,
    });
  }
  const choice: ExpenseCategoryChoiceState = {
    _type: 'ExpenseCategoryChoice',
    kind,
    choiceId: 'choice',
    stage: 'choose',
    attemptedName: 'Mascotas',
    suggestedName: baseline.categories[0]?.name ?? null,
    parentCategoryId: kind === 'subcategory' ? 'parent' : null,
    parentCategoryName: kind === 'subcategory' ? 'Comida' : null,
    subcategoryColumnMapped: false,
    sourceConfigId: 'config',
    baseline: structuredClone(baseline),
    original,
    proposed: original,
    correctionCycles: 2,
  };
  let state: ConversationState = {
    userId: 'owner',
    revision: '1',
    currentState: 'EXPENSE_CORRECTING',
    statePayload: { ...choice },
    expiresAt: new Date(Date.now() + 600_000),
    enteredAt: new Date(),
    updatedAt: new Date(),
  };
  const write = vi.fn<IConversationStateRepository['transition']>((input) => {
    if (
      input.expected.revision !== state.revision ||
      input.expected.currentState !== state.currentState ||
      state.expiresAt!.getTime() <= Date.now() ||
      state.statePayload?.executionClaim
    )
      return Promise.resolve({ status: 'stale' });
    state = {
      ...state,
      revision: String(Number(state.revision) + 1),
      currentState: input.nextState,
      statePayload: input.payload,
      expiresAt: input.expiresAt,
      updatedAt: new Date(),
    };
    return Promise.resolve({ status: 'updated', state: structuredClone(state) });
  });
  const repo: IConversationStateRepository = {
    transition: write,
    findByUserId: vi.fn(() => Promise.resolve(structuredClone(state))),
    create: vi.fn(() => Promise.resolve(structuredClone(state))),
    findExpired: vi.fn(() => Promise.resolve([])),
  };
  const transition = new TransitionConversationState(repo);
  let owned = true;
  const run = <T>(fn: () => Promise<T>) =>
    transition.runWithState(structuredClone(state), fn, () => Promise.resolve(owned));
  const validator = new ValidateConversationSnapshot(repo, (id) =>
    transition.isExecutionCurrent(id),
  );
  const config: SpreadsheetConfig = {
    id: 'config',
    userId: 'owner',
    isActive: true,
    provider: 'google',
    fileId: 'file',
    fileName: 'Gastos',
    sheetName: 'Hoja',
    headerRowIndex: 0,
    accessVerifiedAt: new Date(),
    categoriesConfirmedAt: new Date(),
    updatedAt: new Date(),
    createdAt: new Date(),
  };
  const configs = { findByUserId: vi.fn(() => Promise.resolve(config)) };
  const users = {
    findByMessagingIdentity: vi.fn(() =>
      Promise.resolve({
        userId: 'owner',
        status: 'active' as const,
        defaultCurrency: 'EUR' as const,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ),
  };
  const commit = {
    load: vi.fn(() => Promise.resolve(structuredClone(baseline))),
    execute: vi.fn<ExpenseCategoryChoiceCommit['execute']>(async (input) => {
      await input.assertExecutionCurrent?.();
      const result = await write({
        userId: input.userId,
        expected: input.expected,
        nextState: 'EXPENSE_REVIEW',
        payload: { ...input.next },
        expiresAt: state.expiresAt,
      });
      return result.status === 'updated' ? result : { status: 'stale' };
    }),
  };
  const resolve = new ResolveExpenseCategoryChoice({
    transitionState: transition,
    commit,
    configs,
    snapshotValidator: validator,
  });
  const messaging = { sendMessage: vi.fn(() => Promise.resolve({ status: 'success' as const })) };
  const advance = { execute: vi.fn(() => Promise.resolve({ status: 'empty' as const })) };
  const cancel = new CancelExpenseRegistrationUseCase({
    transitionState: transition,
    messagingPort: messaging,
  });
  const present = vi.fn<ExpenseChoicePresenter['present']>(() =>
    Promise.resolve({ status: 'success' }),
  );
  const controls = new RequestExpenseChoiceControls({
    transitionState: transition,
    commit,
    configs,
    users,
    snapshotValidator: validator,
    presenter: capable ? { present } : null,
    resolveChoice: resolve,
    cancelExpense: cancel,
    naturalSelectionAvailable: () => naturalSelectionAvailable,
  });
  const dispatch = new DispatchExpenseChoiceSelection({
    users,
    snapshotValidator: validator,
    resolver: new ResolveOptionReference(),
    resolveChoice: resolve,
  });
  const input = () => ({
    userId: 'owner',
    externalId: 'chat',
    channel: 'telegram' as const,
    expected: transition.precondition(state, 'unexpired'),
  });
  const display = () => run(() => controls.execute({ ...input(), intent: 'show' }));
  const currentChoice = () => parseExpenseCategoryChoice(state.statePayload)!;
  const click = (
    action: 's' | 'b' | 'a' | 'x' | 'p' | 'n',
    position = 1,
    reference = currentChoice().presentation!.presentationId,
  ) =>
    run(() =>
      controls.handleCallback({
        ...input(),
        callbackData: encodeExpenseChoiceCallback(
          action === 's' ? { action, reference, position } : { action, reference },
        ),
        receivedAt: new Date(Date.now() + 100).toISOString(),
      }),
    );
  return {
    run,
    input,
    display,
    click,
    dispatch,
    controls,
    resolve,
    transition,
    commit,
    present,
    config,
    configs,
    users,
    write,
    baseline,
    original,
    choice: currentChoice,
    state: () => structuredClone(state),
    setState: (patch: Partial<ConversationState>) => {
      state = { ...state, ...patch };
    },
    loseLease: () => {
      owned = false;
    },
    messaging,
    cancel,
    advance,
  };
}

describe('presented category choice authority', () => {
  it.each([false, true])(
    'grounds the offered selection instructions in actual natural-selection capability (%s)',
    async (available) => {
      const h = harness(21, true, available);
      expect(await h.display()).toEqual({ status: 'presented' });
      expect(h.present.mock.calls[0]![0].text.includes('la primera')).toBe(available);
      expect(h.present.mock.calls[0]![0].text.includes('usá Categoría 01')).toBe(available);
      expect(h.present.mock.calls[0]![0].buttons[0]![0]!.label).toBe('1. Categoría 01');
      if (!available) {
        expect(h.present.mock.calls[0]![0].text).toContain('/opciones');
        expect(h.present.mock.calls[0]![0].text).toContain('/cancelar');
      }
      expect(await h.click('n')).toEqual({ status: 'presented' });
      expect(h.present.mock.calls[1]![0].text.includes('la primera')).toBe(available);
      expect(h.present.mock.calls[1]![0].text.includes('usá Categoría 21')).toBe(available);
      expect(await h.click('s')).toMatchObject({
        status: 'review',
        payload: { resolvedCategoryId: 'category-20' },
      });
    },
  );

  it('selects the exact displayed ordinal with a fresh unpresented review, unchanged deadline and no catalog add', async () => {
    const h = harness();
    const deadline = h.state().expiresAt;
    expect(await h.display()).toEqual({ status: 'presented' });
    const state = h.state();
    const snapshot = projectOptionSelectionSnapshot(state)!;
    expect(
      new ProjectSemanticRouterInput().execute({
        rawMessage: 'la primera',
        channel: 'telegram',
        conversationState: state,
      }),
    ).toMatchObject({
      status: 'supported',
      input: {
        substep: 'category-choice',
        context: {
          options: [
            { position: 1, label: 'Categoría 01' },
            { position: 2, label: 'Categoría 02' },
          ],
        },
      },
    });
    expect(
      await h.run(() =>
        h.dispatch.execute({
          ...h.input(),
          conversationState: state,
          snapshot,
          decision: { action: 'select_option', userReference: 'la primera' },
          receivedAt: new Date(Date.now() + 100).toISOString(),
        }),
      ),
    ).toMatchObject({
      status: 'review',
      payload: {
        resolvedCategoryId: 'category-0',
        correctionCycles: 2,
        queueRegisteredCount: 2,
        reviewBinding: { revision: 2, presentedAt: null },
      },
    });
    expect(h.commit.execute).toHaveBeenCalledWith(
      expect.objectContaining({ selected: { id: 'category-0', name: 'Categoría 01', add: false } }),
    );
    expect(h.state().expiresAt).toEqual(deadline);
    expect(h.state().statePayload?.correctionCycles).toBe(2);
    expect(h.baseline.categories).toHaveLength(2);
  });

  it.each(['esa', 'elegir Nombre', 'missing', 'sí'])(
    'preserves the choice for unresolved reference %s',
    async (reference) => {
      const h = harness();
      await h.display();
      const state = h.state();
      const result = await h.run(() =>
        h.dispatch.execute({
          ...h.input(),
          conversationState: state,
          snapshot: projectOptionSelectionSnapshot(state)!,
          decision: { action: 'select_option', userReference: reference },
          receivedAt: new Date(Date.now() + 100).toISOString(),
        }),
      );
      expect(result).toEqual({ status: 'clarification_required', reason: 'not_found' });
      expect(h.state()).toEqual(state);
      expect(h.commit.execute).not.toHaveBeenCalled();
    },
  );

  it('rejects direct legacy selection, suggested sí and text/semantic discard in migrated choices', async () => {
    const h = harness();
    await h.display();
    const state = h.state();
    for (const rawMessage of ['elegir Categoría 01', 'sí', 'volver', 'agregar'])
      expect(
        await h.run(() =>
          h.resolve.reply({
            userId: 'owner',
            rawMessage,
            receivedAt: new Date(Date.now() + 100).toISOString(),
          }),
        ),
      ).toEqual({ status: 'invalid' });
    expect(
      await h.run(() =>
        h.cancel.execute({
          userId: 'owner',
          chatId: 'chat',
          currentState: 'EXPENSE_CORRECTING',
          channel: 'telegram',
          source: 'text',
        }),
      ),
    ).toEqual({ status: 'not_requested' });
    expect(
      await h.run(() =>
        h.cancel.execute({
          userId: 'owner',
          chatId: 'chat',
          currentState: 'EXPENSE_CORRECTING',
          channel: 'telegram',
          source: 'semantic',
          expected: h.input().expected,
        }),
      ),
    ).toEqual({ status: 'not_requested' });
    expect(h.state()).toEqual(state);
  });

  it('supersedes pages and preserves current controls when an obsolete page is clicked', async () => {
    const h = harness(21);
    await h.display();
    const old = h.choice().presentation!;
    expect(old.options).toHaveLength(20);
    expect(await h.click('n')).toEqual({ status: 'presented' });
    const state = h.state();
    expect(h.choice().presentation?.options[0]?.id).toBe('category-20');
    expect(await h.click('s', 1, old.presentationId)).toEqual({ status: 'stale' });
    expect(h.state()).toEqual(state);
    expect(await h.click('s')).toMatchObject({
      status: 'review',
      payload: { resolvedCategoryId: 'category-20' },
    });
    expect(h.commit.execute).toHaveBeenCalledOnce();
  });

  it('requires delivery and a fresh reply for legacy or malformed metadata', async () => {
    const h = harness();
    h.setState({ statePayload: { ...h.state().statePayload, presentation: { version: 99 } } });
    expect(h.choice()).not.toBeNull();
    expect(projectOptionSelectionSnapshot(h.state())).toBeNull();
    await h.display();
    const id = h.choice().presentation!.presentationId;
    expect(
      await h.run(() =>
        h.controls.handleCallback({
          ...h.input(),
          callbackData: encodeExpenseChoiceCallback({ action: 's', reference: id, position: 1 }),
          receivedAt: '2026-01-01T00:00:00Z',
        }),
      ),
    ).toEqual({ status: 'stale' });
    expect(h.commit.execute).not.toHaveBeenCalled();
  });

  it('returns a typed unavailable result when the guarded commit fails without changing the choice', async () => {
    const h = harness();
    await h.display();
    const state = h.state();
    h.commit.execute.mockRejectedValueOnce(new Error('database unavailable'));
    expect(
      await h.run(() =>
        h.resolve.selectDisplayedOption({
          userId: 'owner',
          expected: h.input().expected,
          presentationId: h.choice().presentation!.presentationId,
          position: 1,
          receivedAt: new Date(Date.now() + 100).toISOString(),
        }),
      ),
    ).toEqual({ status: 'unavailable' });
    expect(h.state()).toEqual(state);
  });

  it.each(['send', 'throw', 'mark', 'lease'] as const)(
    'leaves controls unusable on %s failure',
    async (failure) => {
      const h = harness();
      if (failure === 'send')
        h.present.mockResolvedValueOnce({ status: 'failure', errorCode: 'TEST' });
      if (failure === 'throw') h.present.mockRejectedValueOnce(new Error('uncertain'));
      if (failure === 'mark')
        h.present.mockImplementationOnce(() => {
          h.write.mockResolvedValueOnce({ status: 'stale' });
          return Promise.resolve({ status: 'success' });
        });
      if (failure === 'lease')
        h.present.mockImplementationOnce(() => {
          h.loseLease();
          return Promise.resolve({ status: 'success' });
        });
      expect((await h.display()).status).not.toBe('presented');
      expect(h.choice().presentation?.presentedAt).toBeNull();
      expect(projectOptionSelectionSnapshot(h.state())).toBeNull();
      expect(h.commit.execute).not.toHaveBeenCalled();
    },
  );

  it.each(['catalog', 'configuration', 'identity', 'lease', 'expired', 'claim'] as const)(
    'rejects selection after a %s change',
    async (change) => {
      const h = harness();
      await h.display();
      if (change === 'catalog') h.baseline.categories[0]!.name = 'Renamed';
      if (change === 'configuration') h.config.sheetName = 'Other';
      if (change === 'identity')
        h.users.findByMessagingIdentity.mockImplementationOnce(() =>
          Promise.resolve({
            userId: 'foreign',
            status: 'active',
            defaultCurrency: 'EUR',
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        );
      if (change === 'lease') h.loseLease();
      if (change === 'expired') h.setState({ expiresAt: new Date(0) });
      if (change === 'claim')
        h.setState({
          statePayload: {
            ...h.state().statePayload,
            executionClaim: { claimId: 'claimed', kind: 'save' },
          },
        });
      const state = h.state();
      if (change === 'lease') await expect(h.click('s')).rejects.toThrow('stale');
      else expect((await h.click('s')).status).not.toBe('review');
      expect(h.commit.execute).not.toHaveBeenCalled();
      expect(h.state()).toEqual(state);
    },
  );

  it('request-only controls preserve the presented choice; add callback opens independent confirmation', async () => {
    const h = harness();
    await h.display();
    const state = h.state();
    const id = h.choice().presentation!.presentationId;
    for (const intent of ['back', 'cancel', 'add'] as const)
      expect(await h.run(() => h.controls.execute({ ...h.input(), intent }))).toEqual({
        status: 'current_controls',
      });
    expect(h.state()).toEqual(state);
    expect(await h.click('a')).toMatchObject({ status: 'confirm' });
    expect(h.choice().presentation).toBeUndefined();
    expect(h.commit.execute).not.toHaveBeenCalled();
    expect(await h.click('s', 1, id)).toEqual({ status: 'stale' });
    expect(
      await h.run(() =>
        h.resolve.reply({
          userId: 'owner',
          rawMessage: 'no',
          receivedAt: new Date(Date.now() + 100).toISOString(),
        }),
      ),
    ).toMatchObject({ status: 'choose' });
    expect(projectOptionSelectionSnapshot(h.state())).toBeNull();
  });

  it('back restores the original review with advanced binding; cancel is separately guarded', async () => {
    const h = harness();
    await h.display();
    expect(await h.click('b')).toMatchObject({
      status: 'review',
      payload: { reviewBinding: { revision: 2, presentedAt: null } },
    });
    expect(h.commit.execute).not.toHaveBeenCalled();
    const other = harness();
    await other.display();
    expect(await other.click('x')).toEqual({ status: 'cancelled' });
    expect(other.state().currentState).toBe('IDLE');
  });

  it('presents no invented example in an empty catalog and rejects unavailable or oversized presentations', async () => {
    const empty = harness(0);
    await empty.display();
    expect(empty.present.mock.calls[0]![0].text).toContain('No hay categorías activas');
    expect(empty.present.mock.calls[0]![0].text).not.toContain('la primera');
    expect(await harness(2, false).display()).toEqual({ status: 'unavailable' });
    const oversized = harness();
    oversized.baseline.categories[0]!.name = 'x'.repeat(201);
    expect(await oversized.display()).toEqual({ status: 'unavailable' });
    expect(oversized.present).not.toHaveBeenCalled();
  });
});

describe('choice proposal and amount-stage boundaries', () => {
  it('rejects model IDs, extra actions, catalog consent and unknown control intents', () => {
    for (const decision of [
      { action: 'select_option', userReference: 'Comida', id: 'foreign' },
      { action: 'request_choice_controls', intent: 'add', add: true },
      { action: 'request_choice_controls', intent: 'confirm' },
      { action: 'request_choice_controls', intent: 'cancel', userId: 'owner' },
    ])
      expect(ConversationDecisionSchema.safeParse(decision).success).toBe(false);
  });
  it.each([
    ['zero', 'category'],
    ['high', 'category'],
    ['zero', 'subcategory'],
    ['high', 'subcategory'],
  ] as const)(
    'preserves independent %s amount-stage authorization after %s selection',
    async (stage, kind) => {
      const h = harness(2, true, true, kind);
      if (stage === 'zero') {
        h.original.extracted.monto = 0;
        h.original.awaitingZeroConfirmation = true;
      } else h.original.pendingHighAmountConfirmation = true;
      await h.display();
      const result = await h.click('s');
      expect(result).toMatchObject({
        status: 'review',
        payload:
          stage === 'zero'
            ? { awaitingZeroConfirmation: true, extracted: { monto: 0 } }
            : { pendingHighAmountConfirmation: true },
      });
      expect(h.state().statePayload?.reviewBinding).toMatchObject({ presentedAt: null });
    },
  );
});

describe('presented parent-scoped child choice authority', () => {
  const childHarness = (count = 2, capable = true, natural = true) =>
    harness(count, capable, natural, 'subcategory');

  it('preserves a suggested parent status when its stable active identity is already resolved', async () => {
    const h = childHarness();
    h.original.categoryStatus = 'fallback';
    expect(await h.display()).toEqual({ status: 'presented' });
    expect(await h.click('s')).toMatchObject({
      status: 'review',
      payload: {
        categoryStatus: 'fallback',
        resolvedCategoryId: 'parent',
        resolvedSubcategoryId: 'child-0',
      },
    });
  });

  it('restores the original parent review through back and permits only current-button child cancellation', async () => {
    const h = childHarness();
    await h.display();
    expect(await h.click('b')).toMatchObject({
      status: 'review',
      payload: {
        resolvedCategoryId: 'parent',
        correctionCycles: 2,
        reviewBinding: { revision: 2, presentedAt: null },
      },
    });
    expect(h.commit.execute).not.toHaveBeenCalled();
    const cancelled = childHarness();
    await cancelled.display();
    expect(await cancelled.click('x')).toEqual({ status: 'cancelled' });
    expect(cancelled.state().currentState).toBe('IDLE');
    expect(cancelled.commit.execute).not.toHaveBeenCalled();
  });

  it.each(['la primera', 'Hija 01', 'button'])(
    'selects only the displayed child through %s and preserves review progress',
    async (reference) => {
      const h = childHarness();
      const deadline = h.state().expiresAt;
      expect(await h.display()).toEqual({ status: 'presented' });
      expect(h.present.mock.calls[0]![0].text).toContain('dentro de "Comida"');
      expect(h.present.mock.calls[0]![0].text).toContain('subcategoría');
      expect(h.present.mock.calls[0]![0].text).toContain('columna');
      const state = h.state();
      const snapshot = projectOptionSelectionSnapshot(state)!;
      expect(snapshot).toMatchObject({
        kind: 'subcategory',
        parentCategoryId: 'parent',
        substep: 'subcategory-choice',
        options: [
          { position: 1, label: 'Hija 01' },
          { position: 2, label: 'Hija 02' },
        ],
      });
      const projection = new ProjectSemanticRouterInput().execute({
        rawMessage: reference,
        channel: 'telegram',
        conversationState: state,
      });
      expect(projection).toMatchObject({
        status: 'supported',
        input: { substep: 'subcategory-choice', context: { options: snapshot.options } },
      });
      expect(
        new ProjectSemanticRouterInput().execute({
          rawMessage: reference,
          channel: 'whatsapp',
          conversationState: state,
        }).status,
      ).toBe('unsupported');
      const result =
        reference === 'button'
          ? await h.click('s')
          : await h.run(() =>
              h.dispatch.execute({
                ...h.input(),
                conversationState: state,
                snapshot,
                decision: { action: 'select_option', userReference: reference },
                receivedAt: new Date(Date.now() + 100).toISOString(),
              }),
            );
      expect(result).toMatchObject({
        status: 'review',
        payload: {
          resolvedCategoryId: 'parent',
          resolvedCategory: 'Comida',
          resolvedSubcategoryId: 'child-0',
          resolvedSubcategory: 'Hija 01',
          subcategoryEnabled: true,
          correctionCycles: 2,
          queueRegisteredCount: 2,
          reviewBinding: { revision: 2, presentedAt: null },
        },
      });
      expect(h.commit.execute).toHaveBeenCalledWith(
        expect.objectContaining({ selected: { id: 'child-0', name: 'Hija 01', add: false } }),
      );
      expect(h.state().expiresAt).toEqual(deadline);
      expect(h.baseline.subcategories).toHaveLength(3);
    },
  );

  it.each(['rename', 'inactive', 'removed', 'wrong-review'] as const)(
    'rejects %s parent before presentation, including explicit refresh',
    async (change) => {
      const h = childHarness();
      const pending = h.choice();
      if (change === 'rename') h.baseline.categories[0]!.name = 'Renamed';
      if (change === 'inactive') h.baseline.categories[0]!.isActive = false;
      if (change === 'removed') h.baseline.categories.shift();
      if (change === 'wrong-review') {
        pending.proposed = {
          ...pending.proposed,
          resolvedCategoryId: 'other-parent',
          resolvedCategory: 'Viajes',
        };
        h.setState({ statePayload: { ...pending } });
      }
      const before = h.state();
      expect(await h.display()).toEqual({ status: 'stale' });
      expect(h.present).not.toHaveBeenCalled();
      expect(h.state()).toEqual(before);
    },
  );

  it.each(['move', 'deactivate', 'parent', 'configuration', 'claim', 'lease'] as const)(
    'rejects child selection after %s changes',
    async (change) => {
      const h = childHarness();
      await h.display();
      if (change === 'move') h.baseline.subcategories[0]!.categoryId = 'other-parent';
      if (change === 'deactivate') h.baseline.subcategories[0]!.isActive = false;
      if (change === 'parent') h.baseline.categories[0]!.name = 'Renamed';
      if (change === 'configuration') h.config.sheetName = 'Replacement';
      if (change === 'claim')
        h.setState({
          statePayload: {
            ...h.state().statePayload,
            executionClaim: { claimId: 'claimed', kind: 'save' },
          },
        });
      if (change === 'lease') h.loseLease();
      const before = h.state();
      if (change === 'lease') await expect(h.click('s')).rejects.toThrow('stale');
      else expect((await h.click('s')).status).not.toBe('review');
      expect(h.commit.execute).not.toHaveBeenCalled();
      expect(h.state()).toEqual(before);
    },
  );

  it('keeps normalized duplicate children ambiguous within the parent and rejects foreign-only names', async () => {
    const h = childHarness();
    h.baseline.subcategories[1]!.name = 'HÍJA 01';
    h.baseline.subcategories[2]!.name = 'Foreign only';
    await h.display();
    const state = h.state();
    for (const [userReference, reason] of [
      ['Hija 01', 'ambiguous_reference'],
      ['Foreign only', 'not_found'],
    ] as const) {
      expect(
        await h.run(() =>
          h.dispatch.execute({
            ...h.input(),
            conversationState: state,
            snapshot: projectOptionSelectionSnapshot(state)!,
            decision: { action: 'select_option', userReference },
            receivedAt: new Date(Date.now() + 100).toISOString(),
          }),
        ),
      ).toEqual({ status: 'clarification_required', reason });
    }
    expect(h.state()).toEqual(state);
    expect(h.commit.execute).not.toHaveBeenCalled();
  });

  it('paginates only active children of this parent and rejects previous page and kind bindings', async () => {
    const h = childHarness(21);
    await h.display();
    const first = h.choice().presentation!;
    expect(first.options).toHaveLength(20);
    const snapshot = projectOptionSelectionSnapshot(h.state())!;
    expect(await h.click('n')).toEqual({ status: 'presented' });
    expect(h.choice().presentation!.options.map((row) => row.id)).toEqual(['child-20']);
    const state = h.state();
    expect(await h.click('s', 1, first.presentationId)).toEqual({ status: 'stale' });
    expect(h.state()).toEqual(state);
    const resolver = new ResolveOptionReference();
    expect(
      resolver.execute({
        userReference: '1',
        expected: snapshot,
        current: projectOptionSelectionSnapshot(state)!,
      }),
    ).toEqual({ status: 'stale' });
    expect(await h.click('s')).toMatchObject({
      status: 'review',
      payload: { resolvedSubcategoryId: 'child-20' },
    });
  });

  it.each(['send', 'throw', 'mark', 'lease'] as const)(
    'leaves child controls unusable after %s failure',
    async (failure) => {
      const h = childHarness();
      if (failure === 'send')
        h.present.mockResolvedValueOnce({ status: 'failure', errorCode: 'TEST' });
      if (failure === 'throw') h.present.mockRejectedValueOnce(new Error('uncertain delivery'));
      if (failure === 'lease')
        h.present.mockImplementationOnce(() => {
          h.loseLease();
          return Promise.resolve({ status: 'success' });
        });
      if (failure === 'mark')
        h.write
          .mockImplementationOnce(h.write.getMockImplementation()!)
          .mockResolvedValueOnce({ status: 'stale' });
      expect((await h.display()).status).not.toBe('presented');
      expect(h.choice().presentation?.presentedAt).toBeNull();
      expect(projectOptionSelectionSnapshot(h.state())).toBeNull();
      expect(h.commit.execute).not.toHaveBeenCalled();
    },
  );

  it('keeps empty, unavailable and disabled-mode child presentations truthful', async () => {
    const empty = childHarness(0);
    expect(await empty.display()).toEqual({ status: 'presented' });
    expect(empty.present.mock.calls[0]![0].text).toContain(
      'No hay subcategorías activas dentro de "Comida"',
    );
    expect(empty.present.mock.calls[0]![0].text).not.toContain('la primera');
    expect(await childHarness(2, false).display()).toEqual({ status: 'unavailable' });
    const disabled = childHarness(2, true, false);
    await disabled.display();
    expect(disabled.present.mock.calls[0]![0].text).not.toContain('la primera');
    expect(disabled.present.mock.calls[0]![0].text).toContain('/cancelar');
  });

  it('retires child lexical selection and discard while keeping independent add confirmation', async () => {
    const h = childHarness();
    await h.display();
    const old = h.choice().presentation!.presentationId;
    for (const rawMessage of ['elegir Hija 01', 'sí', 'volver', 'agregar'])
      expect(
        await h.run(() =>
          h.resolve.reply({
            userId: 'owner',
            channel: 'telegram',
            rawMessage,
            receivedAt: new Date(Date.now() + 100).toISOString(),
          }),
        ),
      ).toEqual({ status: 'invalid' });
    for (const source of ['text', 'semantic'] as const)
      expect(
        await h.run(() =>
          h.cancel.execute({
            userId: 'owner',
            chatId: 'chat',
            currentState: 'EXPENSE_CORRECTING',
            channel: 'telegram',
            source,
            expected: h.input().expected,
          }),
        ),
      ).toEqual({ status: 'not_requested' });
    expect(await h.click('a')).toMatchObject({
      status: 'confirm',
      choice: { parentCategoryName: 'Comida' },
    });
    expect(await h.click('s', 1, old)).toEqual({ status: 'stale' });
    expect(h.commit.execute).not.toHaveBeenCalled();
  });
});

describe('strict choice callback and recovery grammar', () => {
  const reference = 'abcdefghijklmnopqrstuv';
  it.each([
    'ec2:s:',
    'ec1:s:',
    `ec1:s:${reference}`,
    `ec1:s:${reference}:0`,
    `ec1:s:${reference}:l`,
    `ec1:s:${reference}:01`,
    `ec1:b:${reference}:1`,
    `ec1:s:${reference}:1:extra`,
    `ec1:z:${reference}`,
  ])('rejects %s', (value) => expect(parseExpenseChoiceCallback(value)).toBeNull());
  it('rejects callback trailing newlines rather than accepting a partial regex match', () => {
    expect(parseExpenseChoiceCallback(`ec1:s:${reference}:1\n`)).toBeNull();
  });
  it('round-trips bounded selection and action callbacks within Telegram limits', () => {
    for (let position = 1; position <= 20; position++) {
      const callback = { action: 's' as const, reference, position };
      const text = encodeExpenseChoiceCallback(callback);
      expect(Buffer.byteLength(text)).toBeLessThanOrEqual(64);
      expect(parseExpenseChoiceCallback(text)).toEqual(callback);
    }
  });
  it.each(['/cancelar gasto', '/opciones@bot', '"/cancelar"', '/cancelar!', 'prefijo /opciones'])(
    'does not grant command authority to %s',
    (text) => expect(parseChoiceRecoveryCommand(text)).toBeNull(),
  );
  it('accepts only whole tokens with case folding and outer whitespace', () =>
    expect(parseChoiceRecoveryCommand('  /OPCIONES  ')).toBe('/opciones'));
});
