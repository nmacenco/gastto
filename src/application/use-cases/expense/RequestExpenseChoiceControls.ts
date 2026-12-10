import { hasPresentedCatalogConsent } from '../../services/expense-catalog-consent';
import { expenseChoiceCopies } from '../../copies/expense-choice.copies';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  ConversationState,
  ConversationStatePrecondition,
} from '../../../domain/entities/ConversationState';
import type {
  IUserRepository,
  ISpreadsheetConfigRepository,
} from '../../../domain/ports/repositories';
import { StaleConversationStateError } from '../../../domain/errors/StaleConversationStateError';
import {
  parseExpenseChoiceCallback,
  parseExpenseCatalogCallback,
  encodeExpenseCatalogCallback,
  encodeExpenseChoiceCallback,
} from '../../../domain/value-objects/expense-choice-callback';
import type { ExpenseChoicePresenter } from '../../ports/output/expense-choice.presenter';
import type { ExpenseCategoryChoiceCommit } from '../../ports/ExpenseCategoryChoiceCommit';
import {
  expenseChoiceConfigVersion,
  isExpenseChoiceScope,
} from '../../services/expense-choice-controls';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import {
  orderedExpenseChoiceOptions,
  hasCurrentExpenseChoiceParent,
  parseExpenseCategoryChoice,
  parseExpenseChoiceRecovery,
  type ExpenseCategoryChoiceState,
  type ExpenseChoicePresentation,
} from './ExpenseCategoryChoiceState';
import type {
  ResolveExpenseCategoryChoice,
  ExpenseCategoryChoiceOutcome,
  DisplayedExpenseChoiceResult,
} from './ResolveExpenseCategoryChoice';
import type { CancelExpenseRegistrationUseCase } from './CancelExpenseRegistrationUseCase';

export type ChoiceControlsIntent =
  | 'show'
  | 'back'
  | 'cancel'
  | 'add'
  | 'next'
  | 'previous'
  | 'confirm'
  | 'choose';
export interface RequestExpenseChoiceControlsInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
  readonly intent: ChoiceControlsIntent;
}
export type ChoiceControlsOutcome = {
  readonly status:
    | 'current_controls'
    | 'presented'
    | 'delivery_failed'
    | 'unavailable'
    | 'stale'
    | 'expired'
    | 'operation_in_progress'
    | 'lease_lost';
};

/** Controls requests can present, but cannot select, discard or create an entry. */
export class RequestExpenseChoiceControls {
  constructor(
    private readonly deps: {
      users: Pick<IUserRepository, 'findByMessagingIdentity'>;
      configs: Pick<ISpreadsheetConfigRepository, 'findByUserId'>;
      snapshotValidator: Pick<ValidateConversationSnapshot, 'execute'>;
      transitionState: TransitionConversationState;
      commit: Pick<ExpenseCategoryChoiceCommit, 'load'>;
      presenter: ExpenseChoicePresenter | null;
      naturalSelectionAvailable?: (
        userId: string,
        kind: ExpenseCategoryChoiceState['kind'],
      ) => boolean;
      resolveChoice: ResolveExpenseCategoryChoice;
      cancelExpense: Pick<CancelExpenseRegistrationUseCase, 'execute'>;
    },
  ) {}

  private async context(
    input: Omit<RequestExpenseChoiceControlsInput, 'intent'>,
  ): Promise<
    | { state: ConversationState; choice: ExpenseCategoryChoiceState; recoveryOnly: boolean }
    | ChoiceControlsOutcome
  > {
    if (input.channel !== 'telegram') return { status: 'unavailable' as const };
    const identity = await this.deps.users.findByMessagingIdentity(input.channel, input.externalId);
    if (identity?.userId !== input.userId) return { status: 'stale' as const };
    const checked = await this.deps.snapshotValidator.execute(input);
    if (checked.status !== 'current') {
      const status: ChoiceControlsOutcome['status'] =
        checked.status === 'expired'
          ? 'expired'
          : checked.status === 'operation_in_progress'
            ? 'operation_in_progress'
            : (await this.deps.transitionState.isExecutionCurrent(input.userId))
              ? 'stale'
              : 'lease_lost';
      return { status };
    }
    if (
      !isExpenseChoiceScope(checked.state, input.channel) ||
      !checked.state.expiresAt ||
      !Number.isFinite(checked.state.expiresAt.getTime())
    )
      return { status: 'stale' as const };
    if (
      checked.state.statePayload?.executionClaim !== undefined &&
      checked.state.statePayload.executionClaim !== null
    )
      return { status: 'operation_in_progress' as const };
    const strict = parseExpenseCategoryChoice(checked.state.statePayload);
    const choice = strict ?? parseExpenseChoiceRecovery(checked.state.statePayload);
    return choice
      ? { state: checked.state, choice, recoveryOnly: !strict }
      : { status: 'stale' as const };
  }

  async execute(input: RequestExpenseChoiceControlsInput): Promise<ChoiceControlsOutcome> {
    let deliveryStarted = false;
    let delivered = false;
    try {
      const context = await this.context(input);
      if ('status' in context) return context;
      if (context.recoveryOnly && input.intent !== 'show') return { status: 'stale' };
      const catalog = context.choice.stage === 'confirm' && !context.recoveryOnly;
      if (
        catalog
          ? ['add', 'next', 'previous'].includes(input.intent)
          : ['confirm', 'choose'].includes(input.intent)
      )
        return { status: 'stale' };
      const { choice, state } = context;
      if (!this.deps.presenter) return { status: 'unavailable' };
      const config = await this.deps.configs.findByUserId(input.userId);
      if (
        !config ||
        !config.isActive ||
        config.userId !== input.userId ||
        config.id !== choice.sourceConfigId
      )
        return { status: 'stale' };
      const version = expenseChoiceConfigVersion(config);
      if (choice.sourceConfigVersion && choice.sourceConfigVersion !== version)
        return { status: 'stale' };
      const baseline = await this.deps.commit.load(config.id);
      if (!hasCurrentExpenseChoiceParent(choice, baseline)) return { status: 'stale' };
      const unchanged = isDeepStrictEqual(baseline, choice.baseline);
      if (input.intent !== 'show' && !unchanged) return { status: 'stale' };
      const presentation = choice.presentation;
      const currentPresentation = catalog ? choice.catalogPresentation : presentation;
      if (
        ['back', 'cancel', 'add', 'confirm', 'choose'].includes(input.intent) &&
        currentPresentation?.presentedAt
      ) {
        const fresh = await this.deps.snapshotValidator.execute(input);
        await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
        return { status: fresh.status === 'current' ? 'current_controls' : 'stale' };
      }
      let page = presentation?.page ?? 0;
      if (input.intent === 'next' || input.intent === 'previous') {
        if (!presentation?.presentedAt) return { status: 'unavailable' };
        page += input.intent === 'next' ? 1 : -1;
      }
      const refreshed = { ...choice, baseline };
      const rows = orderedExpenseChoiceOptions(refreshed);
      const pageCount = Math.max(1, Math.ceil(rows.length / 20));
      if (input.intent === 'show' && page >= pageCount) page = 0;
      if (
        page < 0 ||
        page >= pageCount ||
        rows.some((row) => !row.name.trim() || row.name.length > 200) ||
        new Set(rows.map((row) => row.id)).size !== rows.length
      )
        return { status: 'unavailable' };
      const nextPresentation: ExpenseChoicePresentation = {
        version: 1,
        presentationId: randomBytes(16).toString('base64url'),
        revision:
          (presentation?.revision ?? 0) < Number.MAX_SAFE_INTEGER
            ? (presentation?.revision ?? 0) + 1
            : 1,
        kind: choice.kind,
        parentCategoryId: choice.parentCategoryId,
        page,
        pageCount,
        options: rows
          .slice(page * 20, (page + 1) * 20)
          .map((row, index) => ({ position: index + 1, id: row.id, label: row.name })),
        presentedAt: null,
      };
      const nextCatalogPresentation = {
        version: 1 as const,
        presentationId: randomBytes(16).toString('base64url'),
        revision:
          (choice.catalogPresentation?.revision ?? 0) < Number.MAX_SAFE_INTEGER
            ? (choice.catalogPresentation?.revision ?? 0) + 1
            : 1,
        choiceId: choice.choiceId,
        stage: 'confirm' as const,
        kind: choice.kind,
        attemptedName: choice.attemptedName,
        parentCategoryId: choice.parentCategoryId,
        parentCategoryName: choice.parentCategoryName,
        sourceConfigVersion: version,
        baseline,
        presentedAt: null,
      };
      const { presentation: _oldPage, catalogPresentation: _oldCatalog, ...base } = refreshed;
      const next: ExpenseCategoryChoiceState = {
        ...base,
        sourceConfigVersion: version,
        ...(catalog
          ? { catalogPresentation: nextCatalogPresentation }
          : { presentation: nextPresentation }),
      };
      const validatedNext = parseExpenseCategoryChoice(next);
      if (
        !context.recoveryOnly &&
        (!validatedNext || (catalog && !validatedNext.catalogPresentation))
      )
        return { status: 'unavailable' };
      let output = catalog
        ? prepareExpenseCatalogPresentation(input.externalId, next)
        : prepareExpenseChoicePresentation(
            input.externalId,
            next,
            this.deps.naturalSelectionAvailable?.(input.userId, choice.kind) === true,
          );
      if (context.recoveryOnly)
        output = {
          ...output,
          text: 'No pude recuperar la subcategoría solicitada. Podés volver al gasto original o cancelarlo.',
          buttons: output.buttons.slice(-1),
        };
      const persisted = context.recoveryOnly
        ? { ...state.statePayload, ...next, pendingHierarchy: state.statePayload?.pendingHierarchy }
        : { ...next };
      // Bound the complete plain-text body to the Telegram message limit.
      if (output.text.length > 4000) return { status: 'unavailable' };
      const currentConfig = await this.deps.configs.findByUserId(input.userId);
      if (
        !currentConfig ||
        expenseChoiceConfigVersion(currentConfig) !== version ||
        !isDeepStrictEqual(await this.deps.commit.load(config.id), baseline)
      )
        return { status: 'stale' };
      const checked = await this.deps.snapshotValidator.execute(input);
      if (checked.status !== 'current')
        return {
          status:
            checked.status === 'expired'
              ? 'expired'
              : checked.status === 'operation_in_progress'
                ? 'operation_in_progress'
                : 'stale',
        };
      const saved = await this.deps.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_CORRECTING',
        payload: persisted,
        expiresAt: state.expiresAt,
        expected: input.expected,
      });
      if (saved.status !== 'updated') return { status: 'stale' };
      await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
      deliveryStarted = true;
      const sent = await this.deps.presenter.present(output);
      delivered = sent.status === 'success';
      await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
      if (sent.status !== 'success') return { status: 'delivery_failed' };
      const finalConfig = await this.deps.configs.findByUserId(input.userId);
      if (
        !finalConfig ||
        expenseChoiceConfigVersion(finalConfig) !== version ||
        !isDeepStrictEqual(await this.deps.commit.load(config.id), baseline)
      )
        return { status: 'stale' };
      await this.deps.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_CORRECTING',
        payload: {
          ...persisted,
          ...(catalog
            ? {
                catalogPresentation: {
                  ...nextCatalogPresentation,
                  presentedAt: new Date().toISOString(),
                },
              }
            : { presentation: { ...nextPresentation, presentedAt: new Date().toISOString() } }),
        },
        expiresAt: state.expiresAt,
        expected: this.deps.transitionState.precondition(saved.state, 'unexpired'),
      });
      return { status: 'presented' };
    } catch (error) {
      return {
        status:
          error instanceof StaleConversationStateError
            ? 'stale'
            : deliveryStarted && !delivered
              ? 'delivery_failed'
              : 'unavailable',
      };
    }
  }

  async handleCallback(
    input: Omit<RequestExpenseChoiceControlsInput, 'intent'> & {
      callbackData: string;
      receivedAt: string;
    },
  ): Promise<
    | ExpenseCategoryChoiceOutcome
    | DisplayedExpenseChoiceResult
    | ChoiceControlsOutcome
    | { status: 'cancelled' }
  > {
    try {
      const callback = parseExpenseChoiceCallback(input.callbackData);
      const context = await this.context(input);
      if ('status' in context) return context;
      if (parseExpenseCatalogCallback(input.callbackData))
        return this.handleCatalogCallback(input, context);
      const presentation = context.choice.presentation;
      if (
        !callback ||
        (!context.recoveryOnly && context.choice.stage !== 'choose') ||
        !presentation?.presentedAt ||
        callback.reference !== presentation.presentationId ||
        !Number.isFinite(Date.parse(input.receivedAt)) ||
        Date.parse(input.receivedAt) <= Date.parse(presentation.presentedAt)
      )
        return { status: 'stale' };
      if (context.recoveryOnly) {
        if (callback.action !== 'b' && callback.action !== 'x') return { status: 'stale' };
        if (callback.action === 'b')
          return this.deps.resolveChoice.restoreOriginalFromRecovery({
            userId: input.userId,
            expected: input.expected,
            presentationId: callback.reference,
            receivedAt: input.receivedAt,
          });
      }
      const bound = {
        userId: input.userId,
        expected: input.expected,
        presentationId: callback.reference,
        receivedAt: input.receivedAt,
      };
      if (callback.action === 's')
        return this.deps.resolveChoice.selectDisplayedOption({
          ...bound,
          position: callback.position,
        });
      if (callback.action === 'b' || callback.action === 'a')
        return this.deps.resolveChoice.actDisplayedControl({ ...bound, action: callback.action });
      if (callback.action === 'x') {
        const config = await this.deps.configs.findByUserId(input.userId);
        if (
          !config ||
          !config.isActive ||
          config.userId !== input.userId ||
          config.id !== context.choice.sourceConfigId ||
          expenseChoiceConfigVersion(config) !== context.choice.sourceConfigVersion ||
          !isDeepStrictEqual(await this.deps.commit.load(config.id), context.choice.baseline)
        )
          return { status: 'stale' };
        await this.deps.transitionState.assertExecutionIsCurrent(input.userId);

        const result = await this.deps.cancelExpense.execute({
          userId: input.userId,
          chatId: input.externalId,
          channel: input.channel,
          currentState: 'EXPENSE_CORRECTING',
          source: 'choice_callback',
          expected: input.expected,
          choiceCallback: callback,
          receivedAt: input.receivedAt,
          completedCount: context.choice.original.queueRegisteredCount ?? 0,
        });
        return { status: result.status === 'cancelled' ? 'cancelled' : 'stale' };
      }
      return this.execute({ ...input, intent: callback.action === 'p' ? 'previous' : 'next' });
    } catch (error) {
      return { status: error instanceof StaleConversationStateError ? 'stale' : 'unavailable' };
    }
  }
  private async handleCatalogCallback(
    input: Omit<RequestExpenseChoiceControlsInput, 'intent'> & {
      callbackData: string;
      receivedAt: string;
    },
    context: {
      state: ConversationState;
      choice: ExpenseCategoryChoiceState;
      recoveryOnly: boolean;
    },
  ) {
    const callback = parseExpenseCatalogCallback(input.callbackData);
    if (
      !callback ||
      context.recoveryOnly ||
      !hasPresentedCatalogConsent(
        context.choice,
        { presentationId: callback.reference, receivedAt: input.receivedAt },
        context.state.expiresAt,
      )
    )
      return { status: 'stale' as const };
    const bound = {
      userId: input.userId,
      expected: input.expected,
      presentationId: callback.reference,
      receivedAt: input.receivedAt,
    };
    if (callback.action === 'c') return this.deps.resolveChoice.confirmCatalogAddition(bound);
    if (callback.action === 'r' || callback.action === 'b')
      return this.deps.resolveChoice.actCatalogControl({ ...bound, action: callback.action });
    const config = await this.deps.configs.findByUserId(input.userId);
    if (
      !config ||
      !config.isActive ||
      config.userId !== input.userId ||
      config.id !== context.choice.sourceConfigId ||
      expenseChoiceConfigVersion(config) !== context.choice.sourceConfigVersion ||
      !hasCurrentExpenseChoiceParent(context.choice, context.choice.baseline) ||
      !isDeepStrictEqual(await this.deps.commit.load(config.id), context.choice.baseline)
    )
      return { status: 'stale' as const };
    await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
    const result = await this.deps.cancelExpense.execute({
      userId: input.userId,
      chatId: input.externalId,
      channel: input.channel,
      currentState: 'EXPENSE_CORRECTING',
      source: 'catalog_callback',
      expected: input.expected,
      catalogCallback: callback,
      receivedAt: input.receivedAt,
      completedCount: context.choice.original.queueRegisteredCount ?? 0,
    });
    return { status: result.status === 'cancelled' ? ('cancelled' as const) : ('stale' as const) };
  }
}

export function prepareExpenseChoicePresentation(
  externalId: string,
  choice: ExpenseCategoryChoiceState,
  naturalSelectionAvailable = false,
): Parameters<ExpenseChoicePresenter['present']>[0] {
  const presentation = choice.presentation!;
  const reference = presentation.presentationId;
  const button = (label: string, action: 'b' | 'x' | 'a' | 'p' | 'n') => ({
    label,
    reference: encodeExpenseChoiceCallback({ action, reference }),
  });
  return {
    externalId,
    text: expenseChoiceCopies.list(choice, naturalSelectionAvailable),
    buttons: [
      ...presentation.options.map((option) => [
        {
          label: `${option.position}. ${option.label}`,
          reference: encodeExpenseChoiceCallback({
            action: 's',
            reference,
            position: option.position,
          }),
        },
      ]),
      ...(presentation.page > 0 ? [[button(expenseChoiceCopies.previous, 'p')]] : []),
      ...(presentation.page + 1 < presentation.pageCount
        ? [[button(expenseChoiceCopies.next, 'n')]]
        : []),
      [button(expenseChoiceCopies.add(choice.attemptedName), 'a')],
      [button(expenseChoiceCopies.back, 'b'), button(expenseChoiceCopies.cancel, 'x')],
    ],
  };
}

export function prepareExpenseCatalogPresentation(
  externalId: string,
  choice: ExpenseCategoryChoiceState,
): Parameters<ExpenseChoicePresenter['present']>[0] {
  const reference = choice.catalogPresentation!.presentationId;
  const button = (label: string, action: 'c' | 'r' | 'b' | 'x') => ({
    label,
    reference: encodeExpenseCatalogCallback({ action, reference }),
  });
  return {
    externalId,
    text: expenseChoiceCopies.catalogQuestion(choice),
    buttons: [
      [button(expenseChoiceCopies.add(choice.attemptedName), 'c')],
      [button('Elegir otra opción', 'r')],
      [button(expenseChoiceCopies.back, 'b'), button(expenseChoiceCopies.cancel, 'x')],
    ],
  };
}
