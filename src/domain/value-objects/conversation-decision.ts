// LAYER: Domain
import type { ContextualHelpRequest } from './contextual-help';
import type { GasttoField } from '../entities/SpreadsheetConfig';
export interface SettingsMappingDecision {
  readonly action: 'edit_settings_mapping';
  readonly field: GasttoField;
  readonly columnReference: string;
}
export type ConversationDecision =
  | ContextualHelpRequest
  | SettingsMappingDecision
  | {
      action: 'request_choice_controls';
      intent: 'show' | 'back' | 'cancel' | 'add' | 'next' | 'previous' | 'confirm' | 'choose';
    }
  | { action: 'request_review_controls'; intent: 'confirm' | 'cancel' | 'show' }
  | { action: 'request_settings_entry' }
  | { action: 'request_settings_controls'; intent: 'show' | 'confirm' | 'cancel' | 'back' }
  | { action: 'find_settings_file'; kind: 'search' | 'link'; userReference: string }
  | { action: 'edit_settings_draft'; kind: 'mapping' | 'categories' | 'payment_methods' }
  | { action: 'register_expense' }
  | { action: 'cancel_current_flow' }
  | { action: 'correct_expense' }
  | { action: 'list_expense_categories' }
  | { action: 'get_current_destination' }
  | { action: 'provide_missing_expense_data' }
  | { action: 'undo_last_expense' }
  | { action: 'select_option'; userReference: string }
  | { action: 'request_save_retry' }
  | { action: 'request_reconfiguration' }
  | {
      action: 'request_clarification';
      reason:
        | 'ambiguous_intent'
        | 'mixed_intents'
        | 'ambiguous_reference'
        | 'explicit_confirmation_required';
    }
  | { action: 'out_of_scope' };
