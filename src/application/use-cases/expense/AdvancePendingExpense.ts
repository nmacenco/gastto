import { StaleConversationStateError } from '../../../domain/errors/StaleConversationStateError';
import type { Logger } from 'pino';
// LAYER: Application
// Advances exactly one queued expense after its active predecessor resolves.

import { expenseCopies } from '../../copies/expense.copies';
import type { MessagingOutputPort } from '../../ports/output/messaging.port';
import type { ExpenseSummaryPresenter } from '../../ports/output/expense-summary.presenter';
import type { IExpenseQueueRepository } from '../../../domain/ports/repositories';
import type { GenerateExpenseSummaryUseCase } from './GenerateExpenseSummaryUseCase';
import type { RegisterExpenseUseCase } from './RegisterExpense';

export interface AdvancePendingExpenseInput {
  userId: string;
  chatId: string;
  channel: 'telegram' | 'whatsapp';
  reason: 'confirmed' | 'cancelled' | 'expired';
  completedCount: number;
  immediateUndoExpenseId?: string;
}

export type AdvancePendingExpenseOutcome =
  | { status: 'advanced'; pendingCount: 1 | 2 }
  | { status: 'authorization_required' }
  | { status: 'empty' };

export interface AdvancePendingExpenseDeps {
  logger?: Pick<Logger, 'warn'>;
  assertCurrent?: (userId: string) => Promise<void>;
  expenseQueueRepository: IExpenseQueueRepository;
  registerExpense: RegisterExpenseUseCase;
  generateExpenseSummary: GenerateExpenseSummaryUseCase;
  messagingPort: MessagingOutputPort;
  expenseSummaryPresenterFactory: (
    messaging: MessagingOutputPort,
    chatId: string,
  ) => ExpenseSummaryPresenter;
}

export class AdvancePendingExpense {
  constructor(private readonly deps: AdvancePendingExpenseDeps) {}

  private async notify(chatId: string, text: string): Promise<void> {
    try {
      const result = await this.deps.messagingPort.sendMessage(chatId, text);
      if (result.status !== 'success')
        this.deps.logger?.warn({ event: 'queue_presentation_delivery', outcome: 'failure' });
    } catch {
      this.deps.logger?.warn({ event: 'queue_presentation_delivery', outcome: 'failure' });
    }
  }

  async execute(input: AdvancePendingExpenseInput): Promise<AdvancePendingExpenseOutcome> {
    await this.deps.assertCurrent?.(input.userId);
    const [queuedExpense] = await this.deps.expenseQueueRepository.findByUserId(input.userId);
    if (!queuedExpense) return { status: 'empty' };

    const remainingCount = await this.deps.expenseQueueRepository.countByUserId(input.userId);
    // The next expense is still queued until it becomes the committed active successor.
    await this.deps.assertCurrent?.(input.userId);
    const pendingCount = remainingCount as 1 | 2;
    await this.notify(
      input.chatId,
      input.reason === 'expired'
        ? expenseCopies.expenseQueueExpirationAdvance()
        : expenseCopies.expenseQueueNotice(pendingCount),
    );

    await this.deps.assertCurrent?.(input.userId);
    const interpretation = await this.deps.registerExpense.interpret({
      userId: input.userId,
      rawMessage: queuedExpense.rawMessage,
      channel: input.channel,
      queueRegisteredCount: input.completedCount,
      ...(input.immediateUndoExpenseId === undefined
        ? {}
        : { immediateUndoExpenseId: input.immediateUndoExpenseId }),
    });

    if (interpretation.status === 'authorization_required') {
      await this.deps.assertCurrent?.(input.userId);
      await this.deps.expenseQueueRepository.clearByUserId(input.userId);
      await this.deps.messagingPort.sendMessage(
        input.chatId,
        expenseCopies.queuedAuthorizationFailure(),
      );
      return { status: 'authorization_required' };
    }

    if (interpretation.status === 'needs_clarification') {
      await this.deps.messagingPort.sendMessage(
        input.chatId,
        interpretation.missingField === 'monto'
          ? expenseCopies.clarificationAmount()
          : expenseCopies.clarificationCurrency(),
      );
    } else if (interpretation.status === 'needs_zero_confirmation') {
      await this.deps.messagingPort.sendMessage(
        input.chatId,
        expenseCopies.zeroAmountConfirmation(),
      );
    } else {
      const presenter = this.deps.expenseSummaryPresenterFactory(
        this.deps.messagingPort,
        input.chatId,
      );
      const presentation = await this.deps.generateExpenseSummary.execute({
        userId: input.userId,
        payload: interpretation.payload,
        presenter,
      });
      if (presentation.status !== 'presented' && presentation.status !== 'delivery_failed')
        throw new StaleConversationStateError({ status: 'stale' });
      if (presentation.status === 'delivery_failed') {
        await this.deps.assertCurrent?.(input.userId);
        await this.notify(
          input.chatId,
          'El siguiente borrador sigue pendiente. Enviá /revisar para recuperar sus botones o /cancelar para descartarlo.',
        );
      }
    }

    // The committed successor owns this exact item even if button delivery fails.
    // Its unpresented binding can only be recovered explicitly, never appended by replay.
    await this.deps.assertCurrent?.(input.userId);
    const dequeued = await this.deps.expenseQueueRepository.dequeueFirst(
      input.userId,
      queuedExpense.id,
    );
    if (!dequeued) return { status: 'empty' };

    return { status: 'advanced', pendingCount };
  }
}
