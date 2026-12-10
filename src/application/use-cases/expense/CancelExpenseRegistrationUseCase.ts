import { hasPresentedCatalogConsent } from '../../services/expense-catalog-consent';
import type { ExpenseCatalogCallback } from '../../../domain/value-objects/expense-choice-callback';
import {
  isExpenseChoiceScope,
  parseChoiceRecoveryCommand,
} from '../../services/expense-choice-controls';
import { parseExpenseChoiceRecovery } from './ExpenseCategoryChoiceState';
import type { ExpenseChoiceCallback } from '../../../domain/value-objects/expense-choice-callback';
// LAYER: Application
// Cancels an in-progress expense registration without touching expense records.

import type {
  ConversationStatePrecondition,
  FsmState,
} from '../../../domain/entities/ConversationState';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { MessagingOutputPort } from '../../ports/output/messaging.port';
import { expenseCopies } from '../../copies/expense.copies';
import type { AdvancePendingExpense } from './AdvancePendingExpense';
import {
  isExplicitReviewScope,
  parseReviewRecoveryCommand,
} from '../../services/expense-review-controls';
import { tryNormalizeExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import type { ExpenseReviewCallbackData } from '../../../domain/value-objects/expense-review-callback';

const ACTIVE_EXPENSE_STATES: readonly FsmState[] = [
  'EXPENSE_RECEIVING',
  'EXPENSE_CLARIFYING',
  'EXPENSE_REVIEW',
  'EXPENSE_CORRECTING',
];

interface CancelExpenseRegistrationInputBase {
  userId: string;
  chatId: string;
  currentState: FsmState;
  channel?: 'telegram' | 'whatsapp';
  completedCount?: number;
  callbackData?: ExpenseReviewCallbackData;
}

export type CancelExpenseRegistrationInput = CancelExpenseRegistrationInputBase &
  (
    | { source: 'text' | 'callback' }
    | {
        source: 'choice_callback';
        expected: ConversationStatePrecondition;
        choiceCallback: ExpenseChoiceCallback;
        receivedAt: string;
      }
    | {
        source: 'catalog_callback';
        expected: ConversationStatePrecondition;
        catalogCallback: ExpenseCatalogCallback;
        receivedAt: string;
      }
    | { source: 'semantic'; expected: ConversationStatePrecondition }
    | { source: 'formal'; expected: ConversationStatePrecondition; rawMessage: string }
  );

export type CancelExpenseRegistrationOutcome =
  | { status: 'not_requested' }
  | { status: 'cancelled' }
  | { status: 'no_active_expense' };

export interface CancelExpenseRegistrationDeps {
  transitionState: TransitionConversationState;
  messagingPort: MessagingOutputPort;
  advancePendingExpense?: AdvancePendingExpense;
}

export class CancelExpenseRegistrationUseCase {
  constructor(private readonly deps: CancelExpenseRegistrationDeps) {}

  async execute(input: CancelExpenseRegistrationInput): Promise<CancelExpenseRegistrationOutcome> {
    if (input.channel !== undefined && input.channel !== 'telegram' && input.channel !== 'whatsapp')
      return { status: 'not_requested' };
    const observed = this.deps.transitionState.currentState(input.userId);
    if (isExpenseChoiceScope(observed, input.channel)) {
      const choice = parseExpenseChoiceRecovery(observed?.statePayload);
      const presentation = choice?.presentation;
      const validFormal =
        input.source === 'formal' && parseChoiceRecoveryCommand(input.rawMessage) === '/cancelar';
      const validCallback =
        input.source === 'choice_callback' &&
        input.choiceCallback.action === 'x' &&
        choice?.stage === 'choose' &&
        presentation?.presentedAt &&
        input.choiceCallback.reference === presentation.presentationId &&
        Number.isFinite(Date.parse(input.receivedAt)) &&
        Date.parse(input.receivedAt) > Date.parse(presentation.presentedAt);
      const validCatalog =
        input.source === 'catalog_callback' &&
        input.catalogCallback.action === 'x' &&
        !!choice &&
        hasPresentedCatalogConsent(
          choice,
          { presentationId: input.catalogCallback.reference, receivedAt: input.receivedAt },
          observed?.expiresAt ?? null,
        );
      if (
        (observed?.statePayload?.executionClaim !== null &&
          observed?.statePayload?.executionClaim !== undefined) ||
        (!validFormal && !validCallback && !validCatalog) ||
        !observed?.expiresAt ||
        observed.expiresAt.getTime() <= Date.now()
      )
        return { status: 'not_requested' };
    } else if (input.source === 'choice_callback' || input.source === 'catalog_callback')
      return { status: 'not_requested' };
    if (
      input.channel !== 'whatsapp' &&
      (input.currentState === 'EXPENSE_REVIEW' || observed?.currentState === 'EXPENSE_REVIEW')
    ) {
      if (
        observed?.currentState !== 'EXPENSE_REVIEW' ||
        !tryNormalizeExpenseReviewPayload(observed.statePayload)
      )
        return { status: 'not_requested' };
      const step = observed.statePayload?.step;
      if (step !== undefined && step !== null && step !== 'default')
        return { status: 'not_requested' };
    }
    if (
      observed?.currentState === 'EXPENSE_REVIEW' &&
      isExplicitReviewScope(observed, input.channel)
    ) {
      const review = tryNormalizeExpenseReviewPayload(observed.statePayload);
      const binding = review?.reviewBinding;
      const callback = input.callbackData;
      const validCallback =
        input.source === 'callback' &&
        callback &&
        'version' in callback &&
        callback.action === 'cancel' &&
        callback.operationId === binding?.operationId &&
        callback.reviewRevision === binding?.revision &&
        Boolean(binding?.presentedAt);
      const formal =
        input.source === 'formal' && parseReviewRecoveryCommand(input.rawMessage) === '/cancelar';
      if (!validCallback && !formal) return { status: 'not_requested' };
      if (!observed.expiresAt || observed.expiresAt.getTime() <= Date.now())
        return { status: 'not_requested' };
    }
    if (!ACTIVE_EXPENSE_STATES.includes(input.currentState)) {
      await this.deps.messagingPort.sendMessage(
        input.chatId,
        expenseCopies.noActiveExpenseToCancel(),
      );
      return { status: 'no_active_expense' };
    }

    await this.deps.transitionState.execute({
      userId: input.userId,
      targetState: 'IDLE',
      payload: null,
      expiresAt: null,
      ...(input.source === 'semantic' ||
      input.source === 'formal' ||
      input.source === 'choice_callback' ||
      input.source === 'catalog_callback'
        ? { expected: input.expected }
        : {}),
    });
    await this.deps.messagingPort.sendMessage(input.chatId, expenseCopies.cancelled());
    if (this.deps.advancePendingExpense) {
      await this.deps.advancePendingExpense.execute({
        userId: input.userId,
        chatId: input.chatId,
        channel: input.channel ?? 'telegram',
        reason: 'cancelled',
        completedCount: input.completedCount ?? 0,
      });
    }
    return { status: 'cancelled' };
  }
}
