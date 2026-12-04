import type { ConversationState } from '../../domain/entities/ConversationState';
import { tryNormalizeExpenseReviewPayload } from '../../domain/value-objects/expense-review-payload';
import type { ExpenseCategoriesResult } from '../use-cases/expense/ListExpenseCategories';
import type { CurrentDestinationResult } from '../use-cases/conversation/GetCurrentSpreadsheetDestination';
import { isExplicitReviewScope, reviewControlsGuidance } from '../services/expense-review-controls';

export function currentDataQueryCopy(
  result: ExpenseCategoriesResult | CurrentDestinationResult,
  state: ConversationState | null,
  helpAvailable = false,
): string {
  let text: string;
  switch (result.code) {
    case 'available':
      text =
        'labels' in result
          ? `Tus categorías activas son:\n\n${result.labels.map((label) => `• ${label}`).join('\n\n')}`
          : `Tu destino configurado es el archivo «${result.fileName}», hoja «${result.sheetName}».\nEsto muestra la configuración guardada; no verifica el acceso actual a la planilla.`;
      break;
    case 'empty':
      text = 'No tenés categorías activas en tu configuración actual.';
      break;
    case 'missing_configuration':
      text =
        'Todavía no tenés una hoja de destino configurada.' +
        (helpAvailable ? ' Preguntá «¿Qué puedo configurar?» para ver cómo continuar.' : '');
      break;
    default:
      text = 'No pude consultar tus datos ahora. Podés volver a preguntar.';
  }
  if (state?.currentState !== 'EXPENSE_REVIEW') return text;
  const review = tryNormalizeExpenseReviewPayload(state.statePayload);
  const continuation = isExplicitReviewScope(state, 'telegram')
    ? reviewControlsGuidance
    : review?.awaitingZeroConfirmation
      ? 'La revisión del importe cero sigue pendiente. Respondé sí para aceptar el importe cero y continuar con la revisión del gasto.'
      : review?.pendingHighAmountConfirmation
        ? 'La revisión del importe alto sigue pendiente. Usá los controles del resumen para continuar.'
        : 'Tu gasto sigue pendiente de revisión.';
  return `${text}\n\n${continuation}`;
}
