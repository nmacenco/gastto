// LAYER: Application
// Delivery evidence is recorded only for the exact draft revision that was sent.
import { randomUUID } from 'node:crypto';
import type { MessagingOutputPort } from '../ports/output/messaging.port';
import type { TransitionConversationState } from '../use-cases/conversation/TransitionConversationState';
import { categoryProposalFingerprint } from '../dtos/CategoryOnboardingState';
import { StaleConversationStateError } from '../../domain/errors/StaleConversationStateError';
import {
  sendOnboardingPrompt,
  type OnboardingControlsPort,
} from '../use-cases/spreadsheet/PresentOnboardingControls';
import { ONBOARDING_PRESENTATION_KEY } from './onboarding-presentation';

export async function presentCategoryProposal(
  deps: {
    transitionState: TransitionConversationState;
    messagingPort: MessagingOutputPort;
    onboardingControls?: OnboardingControlsPort | undefined;
  },
  input: {
    userId: string;
    externalId: string;
    channel: 'telegram' | 'whatsapp';
    payload: Record<string, unknown>;
    message: string;
  },
): Promise<void> {
  const {
    [ONBOARDING_PRESENTATION_KEY]: _controls,
    paymentReview: _review,
    paymentMethods: _payments,
    paymentColumnMapped: _mapped,
    ...categoryPayload
  } = input.payload;
  const payload = {
    ...categoryPayload,
    categoryProposalId: randomUUID(),
    categoryPresentation: null,
    categoryAcceptance: null,
  };
  const deadline = deps.transitionState.currentState(input.userId)?.expiresAt ?? null;
  const saved = await deps.transitionState.execute({
    userId: input.userId,
    targetState: 'ONBOARDING_CATEGORIES',
    payload,
    expiresAt: deadline,
  });
  if (saved.status !== 'updated') throw new StaleConversationStateError(saved);
  const delivered = await sendOnboardingPrompt(deps.onboardingControls, deps.messagingPort, {
    userId: input.userId,
    externalId: input.externalId,
    channel: input.channel,
    text: input.message,
    screen: 'categories',
  });
  if (!delivered) return;
  // The buttons (if any) were bound in between; keep that binding with the evidence.
  const current = deps.transitionState.currentState(input.userId) ?? saved.state;
  const controls = current.statePayload?.[ONBOARDING_PRESENTATION_KEY];
  await deps.transitionState.execute({
    userId: input.userId,
    targetState: 'ONBOARDING_CATEGORIES',
    expected: deps.transitionState.precondition(current, deadline === null ? 'any' : 'unexpired'),
    expiresAt: deadline,
    payload: {
      ...payload,
      ...(controls !== undefined ? { [ONBOARDING_PRESENTATION_KEY]: controls } : {}),
      categoryPresentation: {
        proposalId: payload.categoryProposalId,
        fingerprint: categoryProposalFingerprint(payload),
        presentedAt: new Date().toISOString(),
      },
    },
  });
}
