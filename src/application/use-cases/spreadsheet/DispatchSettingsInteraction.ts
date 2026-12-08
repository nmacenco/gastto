import { isGroundedSettingsOption } from '../../services/settings-file-reference';
import type { SettingsMappingRejection } from '../../services/ResolveSettingsMappingEdit';
// LAYER: Application. One grounded operation per turn; control requests never emulate clicks.
import type { ConversationState } from '../../../domain/entities/ConversationState';
import type { SettingsSemanticDecision } from '../../services/settings-interactions';
import {
  currentSettingsPresentation,
  settingsControlCopies,
} from '../../services/settings-interactions';
import {
  ResolveOptionReference,
  projectOptionSelectionSnapshot,
} from '../../services/semantic-router/ResolveOptionReference';
import type { RequestSettingsControls, SettingsControlsInput } from './RequestSettingsControls';
import type {
  SettingsDestinationFlow,
  SettingsDraftEditRejection,
  SettingsPaymentReadFailure,
} from './SettingsDestinationFlow';

export type SettingsInteractionOutcome =
  | SettingsMappingRejection
  | SettingsDraftEditRejection
  | SettingsPaymentReadFailure
  | {
      readonly status: 'menu_selection';
      readonly position: number;
      readonly state: ConversationState;
    }
  | { readonly status: 'guidance'; readonly text: string }
  | {
      readonly status:
        | 'advanced'
        | 'stale_context'
        | 'unavailable'
        | 'clarification_required'
        | 'not_found'
        | 'unsupported_type';
    };

export class DispatchSettingsInteraction {
  constructor(
    private readonly controls: RequestSettingsControls,
    private readonly destination: SettingsDestinationFlow | null,
  ) {}

  async execute(
    input: SettingsControlsInput & {
      decision: SettingsSemanticDecision;
      rawMessage: string;
      receivedAt: string;
    },
  ): Promise<SettingsInteractionOutcome> {
    const observed = await this.controls.current(input);
    if (!observed) return { status: 'stale_context' };
    const presentation = currentSettingsPresentation(observed.state);
    if (!presentation) return { status: 'stale_context' };
    const checked = await this.controls.validAction({
      ...input,
      reference: presentation.reference,
    });
    if (!checked) return { status: 'stale_context' };
    const decision = input.decision;
    if (decision.action === 'request_settings_controls')
      return { status: 'guidance', text: settingsControlCopies.controls };
    if (decision.action === 'request_contextual_help')
      return {
        status: 'guidance',
        text:
          presentation.screen === 'file' || presentation.screen === 'file-search'
            ? 'Para buscar otra planilla, escribí buscar seguido del nombre, por ejemplo buscar Viaje. También podés enviar un enlace HTTPS de Google Sheets o Drive. Volver y Cancelar usan los botones vigentes. Tu destino actual sigue activo.'
            : presentation.screen === 'mapping'
              ? 'Podés agregar un campo faltante o corregir una asociación. Por ejemplo: medio de pago columna 1 o medio_pago=1. Elegí una columna libre de la lista y después usá Continuar revisión.'
              : presentation.screen === 'categories'
                ? 'Agregá sin borrar las existentes con categorías: Nombre; Otra > Subcategoría. Para varias subcategorías usá Otra > Una, Dos; también se acepta categorias sin tilde. Revisá la lista y usá el botón vigente. Tu destino activo no cambia todavía.'
                : presentation.screen === 'payment'
                  ? 'Revisá el archivo, la hoja, las columnas y los catálogos. Podés editar los medios de pago. Solo el botón Activar aplica el cambio completo.'
                  : 'Elegí una opción de la lista presentada con su nombre, número o botón. Cambiar hoja usa la opción 4 del menú. El destino anterior sigue activo hasta la confirmación final.',
      };
    if (decision.action === 'find_settings_file')
      return this.destination
        ? this.destination.findFile({
            ...input,
            presentationReference: presentation.reference,
            kind: decision.kind,
            userReference: decision.userReference,
          })
        : { status: 'unavailable' };
    if (decision.action === 'select_option') {
      if (
        presentation.version === 2 &&
        !isGroundedSettingsOption(input.rawMessage, decision.userReference)
      )
        return { status: 'clarification_required' };
      const snapshot = projectOptionSelectionSnapshot(checked.state);
      if (!snapshot) return { status: 'stale_context' };
      const resolved = new ResolveOptionReference().execute({
        userReference: decision.userReference,
        expected: snapshot,
        current: snapshot,
      });
      if (resolved.status !== 'resolved') return { status: 'clarification_required' };
      if (presentation.screen === 'root')
        return { status: 'menu_selection', position: resolved.position, state: checked.state };
      if (presentation.screen === 'file')
        return this.destination
          ? this.destination.selectDisplayedFile({
              ...input,
              presentationReference: presentation.reference,
              position: resolved.position,
            })
          : { status: 'unavailable' };
      return this.destination
        ? this.destination.selectDisplayedSheet({
            ...input,
            presentationReference: presentation.reference,
            position: resolved.position,
          })
        : { status: 'unavailable' };
    }
    if (decision.action === 'edit_settings_mapping')
      return this.destination
        ? this.destination.editDraft({ ...input, kind: 'mapping', proposal: decision })
        : { status: 'unavailable' };
    if (decision.action === 'edit_settings_draft')
      return this.destination
        ? this.destination.editDraft({ ...input, kind: decision.kind })
        : { status: 'unavailable' };
    return { status: 'clarification_required' };
  }
}
