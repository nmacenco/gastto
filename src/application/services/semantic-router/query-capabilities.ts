import type { ConversationDecision } from '../../../domain/value-objects/conversation-decision';

export type CurrentDataQueryDecision = Extract<
  ConversationDecision,
  { action: 'list_expense_categories' | 'get_current_destination' }
>;

export function isCurrentDataQueryDecision(
  decision: ConversationDecision,
): decision is CurrentDataQueryDecision {
  return (
    decision.action === 'list_expense_categories' || decision.action === 'get_current_destination'
  );
}

export function isCurrentDataQueryAction(
  action: ConversationDecision['action'],
): action is CurrentDataQueryDecision['action'] {
  return action === 'list_expense_categories' || action === 'get_current_destination';
}
