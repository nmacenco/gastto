import type { ConversationState } from '../../../domain/entities/ConversationState';
import { getFinancialExecutionClaim } from '../../../domain/entities/ConversationState';
// LAYER: Application
// Use case: builds a channel-agnostic expense summary from the review payload
// and delegates its presentation to the injected presenter.

import type { ExpenseSummary } from '../../dtos/expense-summary.dto';
import type { ExpenseSummaryPresenter } from '../../ports/output/expense-summary.presenter';
import type { IExpenseRecordRepository } from '../../../domain/ports/repositories';
import {
  normalizeExpenseReviewPayload,
  type ExpenseReviewPayload,
} from '../../../domain/value-objects/expense-review-payload';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import {
  advanceExpenseReviewBinding,
  createExpenseReviewBinding,
} from '../../../domain/value-objects/expense-review-binding';
import { normalizePaymentMethodSelection } from '../../../domain/value-objects/payment-method-selection';

export interface GenerateExpenseSummaryInput {
  userId: string;
  payload: ExpenseReviewPayload;
  presenter: ExpenseSummaryPresenter;
  forceNewBinding?: boolean;
}

export type ReviewPresentationOutcome =
  | { readonly status: 'presented'; readonly payload: ExpenseReviewPayload }
  | { readonly status: 'delivery_failed' | 'stale' | 'expired' | 'operation_in_progress' };

export class GenerateExpenseSummaryUseCase {
  private readonly transitionState: TransitionConversationState | undefined;
  private readonly highAmountThresholdMultiplier: number;

  constructor(
    private readonly expenseRepo: Pick<IExpenseRecordRepository, 'findAverageAmountByUserId'>,
    transitionStateOrMultiplier?: TransitionConversationState | number,
    highAmountThresholdMultiplier: number = 10,
  ) {
    this.transitionState =
      typeof transitionStateOrMultiplier === 'number' ? undefined : transitionStateOrMultiplier;
    this.highAmountThresholdMultiplier =
      typeof transitionStateOrMultiplier === 'number'
        ? transitionStateOrMultiplier
        : highAmountThresholdMultiplier;
  }

  async execute(input: GenerateExpenseSummaryInput): Promise<ReviewPresentationOutcome> {
    const state = this.transitionState?.currentState(input.userId);
    if (this.transitionState && state?.currentState !== 'EXPENSE_REVIEW')
      return { status: 'stale' };
    if (state?.expiresAt && state.expiresAt.getTime() <= Date.now()) return { status: 'expired' };
    if (state && getFinancialExecutionClaim(state.statePayload))
      return { status: 'operation_in_progress' };
    const persisted = state ? normalizeExpenseReviewPayload(state.statePayload) : input.payload;
    const binding =
      input.forceNewBinding || persisted.reviewBinding?.presentedAt
        ? advanceExpenseReviewBinding(persisted.reviewBinding)
        : (persisted.reviewBinding ?? createExpenseReviewBinding());
    let presentationState: ConversationState | undefined = state ?? undefined;
    const summary = await this.buildSummary(input.userId, persisted);
    const payload = {
      ...persisted,
      pendingHighAmountConfirmation: summary.isHighAmount,
      reviewBinding: binding,
    };
    if (state && this.transitionState) {
      await this.transitionState.assertExecutionIsCurrent(input.userId);
      const prepared = await this.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_REVIEW',
        payload: { ...payload },
        expiresAt: state.expiresAt,
        expected: this.transitionState.precondition(state, 'unexpired'),
      });
      if (prepared.status !== 'updated') return { status: 'stale' };
      presentationState = prepared.state;
    }
    let delivery;
    try {
      delivery = await input.presenter.presentSummary(summary, binding);
    } catch {
      return { status: 'delivery_failed' };
    }
    if (delivery?.status !== 'success') return { status: 'delivery_failed' };
    const presentedPayload: ExpenseReviewPayload = {
      ...payload,
      reviewBinding: { ...binding, presentedAt: new Date().toISOString() },
    };
    if (this.transitionState) {
      await this.transitionState.assertExecutionIsCurrent(input.userId);
      const current = this.transitionState.currentState(input.userId);
      if (
        !current ||
        current.currentState !== 'EXPENSE_REVIEW' ||
        current.revision !== presentationState?.revision
      )
        return { status: 'stale' };
      await this.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_REVIEW',
        payload: { ...presentedPayload },
        expiresAt: current.expiresAt,
        expected: this.transitionState.precondition(presentationState, 'unexpired'),
      });
    }
    return { status: 'presented', payload: presentedPayload };
  }

  private async buildSummary(
    userId: string,
    payload: ExpenseReviewPayload,
  ): Promise<ExpenseSummary> {
    const date = payload.extracted.fechaRaw ? payload.resolvedDate : 'today';
    const amount = payload.extracted.monto ?? 0;
    const averageAmount = await this.expenseRepo.findAverageAmountByUserId(userId);
    const isHighAmount =
      averageAmount !== null && amount > averageAmount * this.highAmountThresholdMultiplier;
    const subcategoryEnabled = payload.subcategoryEnabled ?? false;
    const payment = normalizePaymentMethodSelection(
      payload.paymentMethodSelection,
      payload.extracted.medioPago,
    );

    return {
      concept: payload.rawMessage,
      amount,
      currency: payload.extracted.moneda ?? '',
      category: payload.resolvedCategory ?? '',
      subcategory: subcategoryEnabled ? (payload.resolvedSubcategory ?? '') : '',
      date,
      categoryConfidence: payload.extracted.confianzaCategoria,
      categoryStatus: payload.categoryStatus,
      subcategoryConfidence: payload.extracted.confianzaSubcategoria ?? 'nula',
      subcategoryStatus: payload.subcategoryStatus ?? 'none',
      subcategoryEnabled,
      paymentLabel: payment.status === 'unresolved' ? payment.unresolvedRaw : payment.canonicalName,
      paymentStatus: payment.status,
      actions: {
        confirm: payment.status !== 'unresolved',
        correct: true,
        cancel: true,
      },
      isHighAmount,
      requiresExplicitConfirmation: isHighAmount,
    };
  }
}
