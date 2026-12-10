// LAYER: Domain. Display-only product guidance, never executable operations.
export const CONTEXTUAL_HELP_TOPICS = ['change_sheet', 'settings_overview'] as const;
export type ContextualHelpTopic = (typeof CONTEXTUAL_HELP_TOPICS)[number];
export interface ContextualHelpRequest {
  readonly action: 'request_contextual_help';
  readonly topic: ContextualHelpTopic;
}
export type HelpSourceId = 'spreadsheet_settings' | 'access_approval' | 'account_deletion';
export interface HelpStep {
  readonly id: string;
  readonly text: string;
}
export interface HelpGuidance {
  readonly topic: ContextualHelpTopic;
  readonly contentVersion: string;
  readonly sourceIds: readonly HelpSourceId[];
  readonly steps: readonly HelpStep[];
  readonly restriction: 'finish_or_cancel_expense' | 'none';
  readonly reviewStage: 'normal' | 'zero_amount' | 'high_amount';
}
export type ContextualHelpResult =
  | { readonly code: 'available'; readonly guidance: HelpGuidance }
  | {
      readonly code: 'setup_required';
      readonly guidance: HelpGuidance;
      readonly nextStep: 'continue_oauth' | 'start_onboarding' | 'reauthorize_google';
    }
  | {
      readonly code:
        | 'unsupported_topic'
        | 'stale_context'
        | 'invalid_state_context'
        | 'unavailable';
    };
