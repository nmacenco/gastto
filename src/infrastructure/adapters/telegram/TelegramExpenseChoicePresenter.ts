import type { ExpenseChoicePresenter } from '../../../application/ports/output/expense-choice.presenter';
import type { InlineKeyboardOutputPort } from '../../../application/ports/output/inline-keyboard.port';

export class TelegramExpenseChoicePresenter implements ExpenseChoicePresenter {
  constructor(private readonly output: InlineKeyboardOutputPort) {}

  present(input: Parameters<ExpenseChoicePresenter['present']>[0]) {
    return this.output.sendMessageWithInlineKeyboard(
      input.externalId,
      input.text,
      input.buttons.map((row) =>
        row.map((button) => ({
          text: button.label,
          callbackData: button.reference,
        })),
      ),
    );
  }
}
