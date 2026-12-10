import type { ExpenseCategoryChoiceState } from '../use-cases/expense/ExpenseCategoryChoiceState';

export const expenseChoiceCopies = {
  recovery:
    'No pude interpretar tu respuesta. Podés usar los botones. Para volver a ver las opciones, enviá /opciones. Para descartar este gasto, enviá /cancelar.',
  unavailable:
    'No pude mostrar las opciones. Podés volver a intentarlo con /opciones o descartar este gasto con /cancelar.',
  noActive: 'No hay una lista de categorías o subcategorías pendiente para volver a mostrar.',
  expired: 'Esta elección venció. Revisá el estado actual antes de continuar.',
  stale: 'La lista cambió. Volvé a consultar las opciones con /opciones antes de elegir.',
  ambiguous: '¿Cuál de las opciones querés usar? Decime el nombre o tocá su botón.',
  invalid: 'No pude identificar una opción de la lista.',
  catalogControls:
    'Usá Agregar para autorizar solo la incorporación nombrada, Elegir otra opción, Volver al gasto o Cancelar gasto. El gasto necesita su propia confirmación.',
  controls:
    'Usá el botón correspondiente: Volver al gasto, Cancelar gasto o Agregar. Agregar requiere otra confirmación independiente.',
  back: 'Volver al gasto',
  cancel: 'Cancelar gasto',
  previous: 'Anterior',
  next: 'Siguiente',
  add: (name: string) => `Agregar "${name}"`,
  invalidReference(choice: ExpenseCategoryChoiceState, naturalSelectionAvailable = false): string {
    const first = choice.presentation?.options[0];
    return (
      this.invalid +
      (first && naturalSelectionAvailable
        ? ` Podés decir "la primera" o "usá ${first.label}", o tocar una opción.`
        : '') +
      '\n\n' +
      this.recovery
    );
  },
  catalogQuestion(choice: ExpenseCategoryChoiceState): string {
    return [
      choice.kind === 'subcategory'
        ? `¿Querés agregar la subcategoría "${choice.attemptedName}" dentro de "${choice.parentCategoryName}"?`
        : `¿Querés agregar la categoría "${choice.attemptedName}"?`,
      'Se agregará al catálogo y seguirá disponible aunque después vuelvas atrás o canceles este gasto.',
      'Esto no guarda el gasto ni agrega otra categoría o subcategoría. Después revisarás el gasto completo.',
      'Usá Agregar para autorizar esta incorporación o Elegir otra opción. Para volver a mostrar estos botones, enviá /opciones; para descartar el gasto, /cancelar.',
    ].join('\n\n');
  },
  list(choice: ExpenseCategoryChoiceState, naturalSelectionAvailable = false): string {
    const presentation = choice.presentation!;
    const first = presentation.options[0];
    return [
      choice.kind === 'subcategory'
        ? `No encontré "${choice.attemptedName}" dentro de "${choice.parentCategoryName}". Elegí una subcategoría:`
        : `No encontré "${choice.attemptedName}". Elegí una categoría de esta lista:`,
      '',
      ...(first
        ? presentation.options.map((option) => `${option.position}. ${option.label}`)
        : [
            choice.kind === 'subcategory'
              ? `No hay subcategorías activas dentro de "${choice.parentCategoryName}" para elegir.`
              : 'No hay categorías activas para elegir.',
          ]),
      ...(presentation.pageCount > 1
        ? [`Página ${presentation.page + 1} de ${presentation.pageCount}.`]
        : []),
      '',
      ...(first && naturalSelectionAvailable
        ? [`Podés decir "la primera" o "usá ${first.label}", o tocar una opción.`]
        : [
            'Usá los botones. Para volver a ver las opciones, enviá /opciones. Para descartar este gasto, enviá /cancelar.',
          ]),
      'Cuando termines de elegir, volverás al gasto; todavía necesitás confirmarlo para guardarlo.',
      ...(choice.kind === 'subcategory' && !choice.subcategoryColumnMapped
        ? [
            'La subcategoría solo aparecerá en la planilla cuando configures la columna de subcategoría.',
          ]
        : []),
    ].join('\n');
  },
};
