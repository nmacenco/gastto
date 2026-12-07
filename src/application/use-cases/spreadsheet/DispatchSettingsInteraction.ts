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
import type { SettingsDestinationFlow } from './SettingsDestinationFlow';

export type SettingsInteractionOutcome =
  | {
      readonly status: 'menu_selection';
      readonly position: number;
      readonly state: ConversationState;
    }
  | { readonly status: 'guidance'; readonly text: string }
  | { readonly status: 'advanced' | 'stale_context' | 'unavailable' | 'clarification_required' };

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
          presentation.screen === 'mapping'
            ? 'Para cambiar una columna, escribí campo=número, por ejemplo monto=2. Después revisá la propuesta y usá Continuar revisión. No se modificó tu hoja activa.'
            : presentation.screen === 'categories'
              ? 'Editá con categorías: Nombre; Otra > Subcategoría. Revisá la lista y usá el botón vigente. Tu destino activo no cambia todavía.'
              : presentation.screen === 'payment'
                ? 'Revisá el archivo, la hoja, las columnas y los catálogos. Podés editar los medios de pago. Solo Activar esta hoja aplica el cambio completo.'
                : 'Elegí una opción de la lista presentada con su nombre, número o botón. Cambiar hoja usa la opción 4 del menú. El destino anterior sigue activo hasta la confirmación final.',
      };
    if (decision.action === 'select_option') {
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
      return this.destination
        ? this.destination.selectDisplayedSheet({
            ...input,
            presentationReference: presentation.reference,
            position: resolved.position,
          })
        : { status: 'unavailable' };
    }
    if (decision.action === 'edit_settings_draft')
      return this.destination
        ? this.destination.editDraft({ ...input, kind: decision.kind })
        : { status: 'unavailable' };
    return { status: 'clarification_required' };
  }
}
