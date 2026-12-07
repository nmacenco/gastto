// LAYER: Application. Entry is reversible navigation, never configuration consent.
import type { ConversationState, FsmState } from '../../../domain/entities/ConversationState';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { RequestSettingsControls, SettingsControlsInput } from './RequestSettingsControls';
import { randomUUID } from 'node:crypto';

export type SettingsEntrySource =
  | { readonly kind: 'semantic' }
  | {
      readonly kind: 'callback';
      readonly reference: string;
      readonly receivedAt: string;
      readonly sourceMessageId: string;
    };
export type SettingsEntryOutcome =
  | { readonly status: 'opened'; readonly state: ConversationState }
  | {
      readonly status: 'blocked_active_flow';
      readonly state: FsmState;
      readonly continuation: 'review' | 'missing_data' | 'choice' | 'recovery' | 'wait';
    }
  | {
      readonly status: 'setup_required';
      readonly nextStep: 'start_onboarding' | 'continue_oauth' | 'reauthorize_google';
    }
  | { readonly status: 'stale_context' | 'unavailable' | 'delivery_failed' };

export class EnterSpreadsheetSettings {
  constructor(
    private readonly controls: RequestSettingsControls,
    private readonly transition: TransitionConversationState,
  ) {}

  async execute(
    input: SettingsControlsInput & { readonly source: SettingsEntrySource },
  ): Promise<SettingsEntryOutcome> {
    const callback =
      input.source.kind === 'callback'
        ? await this.controls.validAction({ ...input, ...input.source })
        : null;
    if (input.source.kind === 'callback' && !callback?.presentation.actions.includes('e'))
      return { status: 'stale_context' };
    const checked =
      callback ?? (input.source.kind === 'semantic' ? await this.controls.current(input) : null);
    if (!checked) return { status: 'stale_context' };
    const { state, config } = checked;
    if (state.currentState !== 'IDLE')
      return {
        status: 'blocked_active_flow',
        state: state.currentState,
        continuation:
          state.currentState === 'EXPENSE_CLARIFYING'
            ? 'missing_data'
            : state.currentState === 'EXPENSE_CORRECTING'
              ? 'choice'
              : state.currentState === 'EXPENSE_REVIEW'
                ? 'review'
                : state.currentState === 'EXPENSE_SAVING'
                  ? 'wait'
                  : 'recovery',
      };
    if (!config?.fileId || !config.sheetName || !config.categoriesConfirmedAt)
      return { status: 'setup_required', nextStep: 'start_onboarding' };
    const opened = await this.transition.execute({
      userId: input.userId,
      targetState: 'SETTINGS_MENU',
      expected: input.expected,
      payload: { flowId: randomUUID(), settingsInteractionVersion: 1 },
      expiresAt: new Date(Date.now() + 30 * 60_000),
    });
    if (opened.status !== 'updated') return { status: 'stale_context' };
    const result = await this.controls.execute({
      ...input,
      expected: this.transition.precondition(opened.state, 'unexpired'),
    });
    return result.status === 'presented'
      ? { status: 'opened', state: this.transition.currentState(input.userId) ?? opened.state }
      : { status: result.status === 'delivery_failed' ? 'delivery_failed' : 'unavailable' };
  }
}
