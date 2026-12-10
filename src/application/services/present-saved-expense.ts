// LAYER: Application
// Sends the saved-expense confirmation. On Telegram it attaches the one-message
// immediate undo control bound to the just-saved expense ID. The control only
// names a record the application just created; the undo use case still verifies
// that it is the current immediate grant before any deletion.

import type { FinancialControlPresenter } from '../ports/output/financial-control.presenter';
import type { MessagingOutputPort, SendResult } from '../ports/output/messaging.port';

export interface PresentSavedExpenseInput {
  readonly chatId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly text: string;
  readonly expenseId: string | undefined;
}

export interface PresentSavedExpenseDeps {
  readonly messagingPort: MessagingOutputPort;
  readonly controls?: FinancialControlPresenter | null;
}

export async function presentSavedExpense(
  deps: PresentSavedExpenseDeps,
  input: PresentSavedExpenseInput,
): Promise<SendResult> {
  if (input.channel === 'telegram' && deps.controls && input.expenseId !== undefined) {
    const delivery = await deps.controls.presentImmediateUndo(
      input.chatId,
      input.text,
      input.expenseId,
    );
    if (delivery.status === 'success') return delivery;
  }
  // Without a delivered control the confirmation still reaches the user as plain text.
  // A failed control never grants immediate undo; the grant remains unseen and is inert.
  return deps.messagingPort.sendMessage(input.chatId, input.text);
}
