// LAYER: Application
// Output port for presenting typed financial controls (undo now; save retry later).
// The application decides which control is current and when it may be presented.
// Channel adapters only render buttons; they never validate authority.

import type { ExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';
import type { SendResult } from './messaging.port';

export interface FinancialControlPresenter {
  /** Presents the one-message immediate undo control for a just-saved expense. */
  presentImmediateUndo(chatId: string, text: string, expenseId: string): Promise<SendResult>;
  /** Presents confirm/cancel controls bound to a delayed undo confirmation. */
  presentUndoConfirmation(
    chatId: string,
    text: string,
    binding: ExpenseReviewBinding,
  ): Promise<SendResult>;
  /** Presents retry and reconfigure controls for a failed save awaiting authorization. */
  presentRetryAuthorization(
    chatId: string,
    text: string,
    binding: ExpenseReviewBinding,
  ): Promise<SendResult>;
}
