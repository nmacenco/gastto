import type { ConversationStatePrecondition } from '../../../domain/entities/ConversationState';
import type { IUserRepository } from '../../../domain/ports/repositories';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { tryNormalizeExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import type { ExpenseSummaryPresenter } from '../../ports/output/expense-summary.presenter';
import { isExplicitReviewScope } from '../../services/expense-review-controls';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import type { GenerateExpenseSummaryUseCase } from './GenerateExpenseSummaryUseCase';
import { StaleConversationStateError } from '../../../domain/errors/StaleConversationStateError';

export interface RequestExpenseReviewControlsInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
  readonly intent: 'confirm' | 'cancel' | 'show';
  readonly sourceMessageId: string;
}

export type ReviewControlsOutcome =
  | { readonly status: 'current_controls' }
  | { readonly status: 'presented'; readonly payload: ExpenseReviewPayload }
  | {
      readonly status:
        | 'stale'
        | 'expired'
        | 'invalid'
        | 'operation_in_progress'
        | 'unavailable'
        | 'delivery_failed';
    };

/** A request for controls has no financial or cancellation capability. */
export class RequestExpenseReviewControls {
  constructor(
    private readonly deps: {
      users: Pick<IUserRepository, 'findByMessagingIdentity'>;
      snapshotValidator: Pick<ValidateConversationSnapshot, 'execute'>;
      generateSummary: Pick<GenerateExpenseSummaryUseCase, 'execute'>;
      presenter: (externalId: string) => ExpenseSummaryPresenter | null;
    },
  ) {}

  async execute(input: RequestExpenseReviewControlsInput): Promise<ReviewControlsOutcome> {
    if (input.channel !== 'telegram' || !['confirm', 'cancel', 'show'].includes(input.intent))
      return { status: 'invalid' };
    try {
      const identity = await this.deps.users.findByMessagingIdentity(
        input.channel,
        input.externalId,
      );
      if (identity?.userId !== input.userId) return { status: 'invalid' };
      const snapshot = await this.deps.snapshotValidator.execute(input);
      if (snapshot.status !== 'current')
        return {
          status:
            snapshot.status === 'expired'
              ? 'expired'
              : snapshot.status === 'operation_in_progress'
                ? 'operation_in_progress'
                : 'stale',
        };
      if (!isExplicitReviewScope(snapshot.state, input.channel) || !snapshot.state.expiresAt)
        return { status: 'invalid' };
      const payload = tryNormalizeExpenseReviewPayload(snapshot.state.statePayload);
      if (!payload) return { status: 'invalid' };
      if (input.intent === 'confirm' && payload.paymentMethodSelection?.status === 'unresolved')
        return { status: 'unavailable' };
      if (input.intent !== 'show' && payload.reviewBinding?.presentedAt)
        return { status: 'current_controls' };
      const presenter = this.deps.presenter(input.externalId);
      if (!presenter) return { status: 'unavailable' };
      return await this.deps.generateSummary.execute({
        userId: input.userId,
        payload,
        presenter,
        forceNewBinding: true,
      });
    } catch (error) {
      return { status: error instanceof StaleConversationStateError ? 'stale' : 'unavailable' };
    }
  }
}
