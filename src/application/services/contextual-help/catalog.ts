// LAYER: Application. Reviewed against docs/features/chat-spreadsheet-settings.md.
import type {
  ContextualHelpTopic,
  HelpGuidance,
  HelpStep,
} from '../../../domain/value-objects/contextual-help';

export const HELP_CONTENT_VERSION = 'contextual-help-v3';
export interface HelpCapabilities {
  readonly googleSettings: boolean;
  readonly catalogs: boolean;
  readonly emailReplacement: boolean;
  readonly accountDeletion: boolean;
  readonly accessApproval: boolean;
}

export function helpGuidance(
  topic: ContextualHelpTopic,
  capabilities: HelpCapabilities,
  restriction: HelpGuidance['restriction'],
  reviewStage: HelpGuidance['reviewStage'],
): HelpGuidance {
  const steps: HelpStep[] = [];
  if (topic === 'change_sheet') {
    steps.push(
      {
        id: 'open_settings',
        text: 'Enviá /ajustes, tocá Abrir configuración y elegí 4. Cambiar hoja.',
      },
      {
        id: 'review_destination',
        text: 'Elegí la hoja presentada y revisá columnas, categorías y medios de pago con sus botones. Solo Activar esta hoja aplica el cambio completo.',
      },
    );
  } else {
    steps.push({
      id: 'status',
      text: '1. Ver el estado de la conexión guardada y del destino. El acceso actual no se verifica con esa consulta.',
    });
    if (capabilities.googleSettings) {
      steps.push(
        { id: 'reauthorize', text: '2. Volver a autorizar Google.' },
        { id: 'file', text: '3. Cambiar planilla.' },
        { id: 'sheet', text: '4. Cambiar hoja.' },
      );
    }
    if (capabilities.catalogs) {
      steps.push(
        { id: 'categories', text: '5. Administrar categorías y subcategorías.' },
        { id: 'payments', text: '6. Administrar medios de pago.' },
      );
    }
    if (capabilities.emailReplacement)
      steps.push({
        id: 'email',
        text: '7. Solicitar un cambio de email de Google, sujeto a aprobación y configuración de la nueva cuenta.',
      });
    steps.push({
      id: 'deletion',
      text: capabilities.accountDeletion
        ? '8. Solicitar la eliminación de la cuenta, con una confirmación explícita independiente.'
        : '8. Eliminar cuenta aparece en el menú, pero no está disponible en este entorno.',
    });
    steps.push({
      id: 'entry',
      text: 'Para abrir el menú, enviá /ajustes y tocá Abrir configuración cuando no haya otro proceso activo. Esta consulta no abre ni cambia la configuración.',
    });
  }
  return {
    topic,
    contentVersion: HELP_CONTENT_VERSION,
    sourceIds:
      topic === 'change_sheet'
        ? ['spreadsheet_settings']
        : ['spreadsheet_settings', 'access_approval', 'account_deletion'],
    steps,
    restriction,
    reviewStage,
  };
}
