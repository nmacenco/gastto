import { reviewControlsGuidance } from '../services/expense-review-controls';
import type { ExpenseCategoriesResult } from '../use-cases/expense/ListExpenseCategories';

export function expenseCategoriesCopy(
  result: ExpenseCategoriesResult,
  explicitControls = false,
): string {
  const guidance = explicitControls
    ? '\n\n' + reviewControlsGuidance
    : '\n\nPodés corregir el gasto o confirmarlo con el botón o una respuesta breve como “sí”.';
  switch (result.code) {
    case 'available':
      return `Tus categorías activas son:\n${result.labels.map((label) => `• ${label}`).join('\n')}${guidance}`;
    case 'empty':
      return `No tenés categorías activas en tu planilla.${guidance}`;
    case 'missing_configuration':
      return `No encontré una planilla activa configurada.${guidance}`;
    case 'unavailable':
      return `No pude consultar tus categorías ahora. Podés volver a preguntar.${guidance}`;
  }
}
