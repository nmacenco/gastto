import { createHash } from 'node:crypto';
import type { ConversationState } from '../../domain/entities/ConversationState';
import type { SpreadsheetConfig } from '../../domain/entities/SpreadsheetConfig';
import { parseExpenseCategoryChoice } from '../use-cases/expense/ExpenseCategoryChoiceState';

/** Migration scope is independent of rollout and presentation availability. */
export function isExpenseChoiceScope(
  state: ConversationState | null | undefined,
  channel?: string,
): boolean {
  return (
    channel !== 'whatsapp' &&
    state?.currentState === 'EXPENSE_CORRECTING' &&
    parseExpenseCategoryChoice(state.statePayload)?.kind === 'category'
  );
}

export function expenseChoiceConfigVersion(
  config: Pick<
    SpreadsheetConfig,
    | 'id'
    | 'userId'
    | 'isActive'
    | 'fileId'
    | 'fileName'
    | 'sheetName'
    | 'headerRowIndex'
    | 'updatedAt'
  > & { provider: string },
): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        config.id,
        config.userId,
        config.isActive,
        config.provider,
        config.fileId,
        config.fileName,
        config.sheetName,
        config.headerRowIndex,
        config.updatedAt,
      ]),
    )
    .digest('hex');
}

export function parseChoiceRecoveryCommand(text: string): '/opciones' | '/cancelar' | null {
  const command = text.trim().toLocaleLowerCase('es');
  return command === '/opciones' || command === '/cancelar' ? command : null;
}

export { expenseChoiceCopies } from '../copies/expense-choice.copies';
import { expenseChoiceCopies } from '../copies/expense-choice.copies';
export const expenseChoiceGuidance = expenseChoiceCopies.recovery;
export const expenseChoiceStale = expenseChoiceCopies.stale;
