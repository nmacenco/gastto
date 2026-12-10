// LAYER: Infrastructure
// Telegram renderer for typed financial controls. Builds opaque callback data
// with the domain encoders and delegates delivery to the inline keyboard port.

import type { FinancialControlPresenter } from '../../../application/ports/output/financial-control.presenter';
import type { InlineKeyboardOutputPort } from '../../../application/ports/output/inline-keyboard.port';
import type { SendResult } from '../../../application/ports/output/messaging.port';
import type { ExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';
import {
  encodeRetryControlCallback,
  encodeUndoConfirmationCallback,
  encodeUndoImmediateCallback,
} from '../../../domain/value-objects/financial-control-callback';

export class TelegramFinancialControlPresenter implements FinancialControlPresenter {
  constructor(private readonly inlineKeyboard: InlineKeyboardOutputPort) {}

  presentImmediateUndo(chatId: string, text: string, expenseId: string): Promise<SendResult> {
    return this.inlineKeyboard.sendMessageWithInlineKeyboard(chatId, text, [
      [{ text: 'Deshacer', callbackData: encodeUndoImmediateCallback(expenseId) }],
    ]);
  }

  presentRetryAuthorization(
    chatId: string,
    text: string,
    binding: ExpenseReviewBinding,
  ): Promise<SendResult> {
    return this.inlineKeyboard.sendMessageWithInlineKeyboard(chatId, text, [
      [
        {
          text: 'Reintentar',
          callbackData: encodeRetryControlCallback('retry', binding.operationId, binding.revision),
        },
      ],
      [
        {
          text: 'Reconfigurar',
          callbackData: encodeRetryControlCallback(
            'reconfigure',
            binding.operationId,
            binding.revision,
          ),
        },
      ],
    ]);
  }

  presentUndoConfirmation(
    chatId: string,
    text: string,
    binding: ExpenseReviewBinding,
  ): Promise<SendResult> {
    return this.inlineKeyboard.sendMessageWithInlineKeyboard(chatId, text, [
      [
        {
          text: 'Eliminar último',
          callbackData: encodeUndoConfirmationCallback(
            'confirm',
            binding.operationId,
            binding.revision,
          ),
        },
      ],
      [
        {
          text: 'Cancelar',
          callbackData: encodeUndoConfirmationCallback(
            'cancel',
            binding.operationId,
            binding.revision,
          ),
        },
      ],
    ]);
  }
}
