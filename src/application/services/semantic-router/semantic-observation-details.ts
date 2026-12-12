// LAYER: Application. Bounded, non-private details recorded with a semantic proposal.
import type { ConversationDecision } from '../../../domain/value-objects/conversation-decision';

type Intent = Extract<ConversationDecision, { action: 'request_review_controls' }>['intent'];
type Topic = Extract<ConversationDecision, { action: 'request_contextual_help' }>['topic'];

export function decisionObservationDetails(decision: ConversationDecision): {
  reviewControlIntent?: Intent;
  helpTopic?: Topic;
} {
  if (decision.action === 'request_review_controls')
    return { reviewControlIntent: decision.intent };
  if (decision.action === 'request_contextual_help') return { helpTopic: decision.topic };
  return {};
}
