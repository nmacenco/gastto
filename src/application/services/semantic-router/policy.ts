// LAYER: Application. Proposal policy only; never authorizes effects.
import type { FsmState } from '../../../domain/entities/ConversationState';
import type { ConversationDecision } from '../../../domain/value-objects/conversation-decision';

type Action = ConversationDecision['action'];
export const POLICY_VERSION = 'semantic-policy-v13';
const guidance: readonly Action[] = ['request_clarification', 'out_of_scope'];
const expense: readonly Action[] = [
  'register_expense',
  'cancel_current_flow',
  'request_settings_entry',
  ...guidance,
];
const settingsGuidance: readonly Action[] = [
  'request_settings_controls',
  'request_contextual_help',
  ...guidance,
];
const selection: readonly Action[] = ['select_option', ...guidance];

// null/default is the normal user-input step. Unknown substeps are denied, not widened.
export const STATE_ACTION_POLICY: Readonly<
  Record<FsmState, Readonly<Record<string, readonly Action[]>>>
> = {
  IDLE: {
    default: [
      'register_expense',
      'undo_last_expense',
      'request_settings_entry',
      'list_expense_categories',
      'get_current_destination',
      'request_contextual_help',
      ...guidance,
    ],
  },
  SETTINGS_MENU: { 'settings-root': ['select_option', ...settingsGuidance] },
  SETTINGS_OAUTH: {},
  SETTINGS_FILE: {
    'settings-file': ['select_option', 'find_settings_file', ...settingsGuidance],
    'settings-file-search': ['find_settings_file', ...settingsGuidance],
  },
  SETTINGS_SHEET: { 'settings-sheet': ['select_option', ...settingsGuidance] },
  SETTINGS_MAPPING: {
    'settings-columns': ['select_option', ...settingsGuidance],
    'settings-mapping': ['edit_settings_mapping', ...settingsGuidance],
  },
  SETTINGS_CATEGORIES: {
    'settings-categories': ['edit_settings_draft', ...settingsGuidance],
    'settings-payment': ['edit_settings_draft', ...settingsGuidance],
  },
  EXPENSE_RECEIVING: { default: expense },
  EXPENSE_CLARIFYING: { default: ['provide_missing_expense_data', ...expense] },
  EXPENSE_REVIEW: {
    default: [
      'correct_expense',
      'list_expense_categories',
      'get_current_destination',
      'request_contextual_help',
      'request_review_controls',
      ...expense,
    ],
  },
  EXPENSE_CORRECTING: {
    default: ['cancel_current_flow', 'request_settings_entry', ...guidance],
    'category-choice': [
      'select_option',
      'request_choice_controls',
      'request_settings_entry',
      ...guidance,
    ],
    'catalog-confirmation': ['request_choice_controls', 'request_settings_entry', ...guidance],
    'subcategory-choice': [
      'select_option',
      'request_choice_controls',
      'request_settings_entry',
      ...guidance,
    ],
  },
  EXPENSE_SAVING: {},
  EXPENSE_SAVING_RETRY: {
    default: [
      'request_save_retry',
      'request_reconfiguration',
      'request_settings_entry',
      ...guidance,
    ],
  },
  EXPENSE_UNDO_CONFIRMING: { default: ['request_settings_entry', ...guidance] },
  ONBOARDING_START: {},
  ONBOARDING_DRIVE: {},
  ONBOARDING_FILE: { default: selection },
  ONBOARDING_SHEET: { default: selection, idk: selection, 'empty-sheet-confirm': guidance },
  ONBOARDING_VALIDATING_ACCESS: {},
  ONBOARDING_MAPPING: {},
  ONBOARDING_CATEGORIES: {},
};

export function allowedActionsFor(
  state: FsmState,
  substep: string | null,
): readonly Action[] | undefined {
  const steps = STATE_ACTION_POLICY[state];
  const step = substep ?? 'default';
  return Object.hasOwn(steps, step) ? steps[step] : undefined;
}
