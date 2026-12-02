import type { ResolveExpensePaymentAction } from '../use-cases/expense/ResolveExpensePaymentMethod';
import type { ConversationState } from '../../domain/entities/ConversationState';
import { tryNormalizeExpenseReviewPayload } from '../../domain/value-objects/expense-review-payload';
import type { ExpenseReviewPayload } from '../../domain/value-objects/expense-review-payload';

/** Phase 1 migrates normal Telegram reviews independently of router rollout. */
export function usesExplicitReviewControls(
  payload: ExpenseReviewPayload,
  channel: 'telegram' | 'whatsapp' = 'telegram',
): boolean {
  return (
    channel === 'telegram' &&
    payload.extracted.monto !== 0 &&
    payload.awaitingZeroConfirmation !== true &&
    payload.pendingHighAmountConfirmation !== true
  );
}

export function isExplicitReviewScope(
  state: ConversationState | null | undefined,
  channel: 'telegram' | 'whatsapp' = 'telegram',
): boolean {
  if (state?.currentState !== 'EXPENSE_REVIEW') return false;
  const step = state.statePayload?.step;
  if (step !== undefined && step !== null && step !== 'default') return false;
  const review = tryNormalizeExpenseReviewPayload(state.statePayload);
  return review !== null && usesExplicitReviewControls(review, channel);
}

export function parseReviewRecoveryCommand(rawMessage: string): '/cancelar' | '/revisar' | null {
  const command = rawMessage.trim().toLowerCase();
  return command === '/cancelar' || command === '/revisar' ? command : null;
}

export const reviewControlsGuidance =
  'Para guardar, tocá Confirmar. Podés usar Corregir o Cancelar.\n\n' +
  'Si no ves los botones, enviá /revisar. Para descartar este gasto, enviá /cancelar.';

export function parseExpensePaymentCommand(rawMessage: string): ResolveExpensePaymentAction | null {
  const command = rawMessage.trim();
  if (/^sin medio de pago$/iu.test(command)) return { kind: 'clear' };
  if (/^agregar medio de pago$/iu.test(command)) return { kind: 'add' };
  const selected = command.match(/^medio de pago:\s*(.+)$/iu);
  return selected ? { kind: 'select', name: selected[1]!.trim() } : null;
}
