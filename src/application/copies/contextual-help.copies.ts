import type { ContextualHelpResult } from '../../domain/value-objects/contextual-help';
import { composeMessage } from './compose-message';

export const contextualHelpCopies = {
  render(result: ContextualHelpResult): string {
    if (result.code !== 'available' && result.code !== 'setup_required')
      return 'No pude preparar esa orientación con el contexto actual. Volvé a preguntar qué podés configurar o cómo cambiar de hoja.';
    const { guidance } = result;
    const reviewing = guidance.restriction === 'finish_or_cancel_expense';
    const prerequisite = reviewing
      ? guidance.reviewStage === 'zero_amount'
        ? 'Primero resolvé la revisión del importe cero o cancelá el gasto antes de abrir configuración.'
        : guidance.reviewStage === 'high_amount'
          ? 'Primero resolvé la confirmación del importe alto o cancelá el gasto antes de abrir configuración.'
          : 'Primero confirmá o cancelá el gasto pendiente antes de abrir configuración.'
      : '';
    const setup =
      result.code === 'setup_required'
        ? result.nextStep === 'continue_oauth'
          ? 'Falta completar la conexión de Google. Escribí continuar para iniciar la autorización.'
          : result.nextStep === 'reauthorize_google'
            ? 'Falta renovar la conexión de Google de tu planilla. Enviá /ajustes, tocá Abrir configuración y elegí 2. Volver a autorizar Google.'
            : 'Falta completar la configuración inicial. Escribí empezar para continuar con la planilla, la hoja y sus categorías.'
        : '';
    return composeMessage({
      explanation: prerequisite || setup,
      action: [
        guidance.topic === 'settings_overview' ? 'Opciones de configuración disponibles:' : '',
        ...guidance.steps.map((step) => step.text),
        setup && reviewing ? `Después de terminar los gastos pendientes: ${setup}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      exit: reviewing
        ? 'El borrador y su vencimiento siguen igual. Mientras haya un gasto activo, incluida la cola pendiente, configuración sigue bloqueada. Esta consulta no confirma, cancela ni guarda una solicitud para después.'
        : 'La consulta no inicia ningún proceso ni guarda una solicitud para después.',
    });
  },
};
