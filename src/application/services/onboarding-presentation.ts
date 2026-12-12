// LAYER: Application. Binding between delivered onboarding buttons and the exact
// conversation payload they were shown for. A presentation never authorizes an
// action by itself: the owning use case still validates its own state.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { ConversationState } from '../../domain/entities/ConversationState';
import {
  ONBOARDING_MAX_OPTIONS,
  type OnboardingCallback,
} from '../../domain/value-objects/onboarding-callback';
import { canonical } from './settings-interactions';

export const ONBOARDING_PRESENTATION_KEY = 'onboardingPresentation';

export const onboardingScreens = [
  'provider',
  'file',
  'sheet',
  'mapping',
  'categories',
  'payment',
] as const;
export type OnboardingScreen = (typeof onboardingScreens)[number];

export const onboardingPresentationSchema = z
  .object({
    version: z.literal(1),
    reference: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    screen: z.enum(onboardingScreens),
    bindingHash: z.string().regex(/^[a-f0-9]{64}$/),
    options: z
      .array(
        z
          .object({
            position: z.number().int().min(1).max(ONBOARDING_MAX_OPTIONS),
            label: z.string().min(1).max(200),
          })
          .strict(),
      )
      .max(ONBOARDING_MAX_OPTIONS),
    actions: z.array(z.enum(['o', 'n', 'c', 'l', 's', 'x'])).min(1),
    presentedAt: z.string().datetime().nullable(),
    expiresAt: z.string().datetime(),
  })
  .strict();
export type OnboardingPresentation = z.infer<typeof onboardingPresentationSchema>;

/** Optional key accepted by strict onboarding payload schemas. */
export const onboardingPresentationField = {
  [ONBOARDING_PRESENTATION_KEY]: onboardingPresentationSchema.optional(),
} as const;

function nonEmptyArray(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length > 0;
}

/** The onboarding screen whose controls the current state may carry, or null. */
export function onboardingScreen(state: ConversationState): OnboardingScreen | null {
  const payload = state.statePayload;
  if (!payload) return null;
  const hasStep = payload.step !== undefined;
  switch (state.currentState) {
    case 'ONBOARDING_START':
      return payload.promptShown === true ? 'provider' : null;
    case 'ONBOARDING_FILE':
      return !hasStep && nonEmptyArray(payload.fileList) ? 'file' : null;
    case 'ONBOARDING_SHEET':
      return !hasStep && nonEmptyArray(payload.sheetList) ? 'sheet' : null;
    case 'ONBOARDING_MAPPING':
      return !hasStep && typeof payload.proposalId === 'string' && Array.isArray(payload.mappings)
        ? 'mapping'
        : null;
    case 'ONBOARDING_CATEGORIES':
      if (!nonEmptyArray(payload.categories)) return null;
      return payload.paymentReview === true ? 'payment' : 'categories';
    default:
      return null;
  }
}

/**
 * Hash of everything in the payload except delivery evidence: the presentation
 * itself and the category proposal's `categoryPresentation` mark, which is
 * written after the same message is delivered.
 */
export function onboardingBindingHash(payload: Record<string, unknown> | null): string {
  const {
    [ONBOARDING_PRESENTATION_KEY]: _presentation,
    categoryPresentation: _categoryEvidence,
    ...subject
  } = payload ?? {};
  return createHash('sha256').update(canonical(subject)).digest('hex');
}

export function parseOnboardingPresentation(
  payload: Record<string, unknown> | null,
): OnboardingPresentation | null {
  const parsed = onboardingPresentationSchema.safeParse(payload?.[ONBOARDING_PRESENTATION_KEY]);
  return parsed.success ? parsed.data : null;
}

export function withoutOnboardingPresentation(
  payload: Record<string, unknown> | null,
): Record<string, unknown> {
  const { [ONBOARDING_PRESENTATION_KEY]: _presentation, ...rest } = payload ?? {};
  return rest;
}

/**
 * Returns the delivered presentation only when it still describes the current
 * state: same screen, unchanged payload subject, delivered and not expired.
 */
export function currentOnboardingPresentation(
  state: ConversationState,
  now: Date = new Date(),
): OnboardingPresentation | null {
  const presentation = parseOnboardingPresentation(state.statePayload);
  if (!presentation?.presentedAt) return null;
  if (presentation.screen !== onboardingScreen(state)) return null;
  if (presentation.bindingHash !== onboardingBindingHash(state.statePayload)) return null;
  return now.getTime() < Date.parse(presentation.expiresAt) ? presentation : null;
}

/** A tap is valid only for the exact delivered reference, verb and option. */
export function validOnboardingAction(
  state: ConversationState,
  callback: OnboardingCallback,
  receivedAt: string,
): OnboardingPresentation | null {
  const receipt = Date.parse(receivedAt);
  if (!Number.isFinite(receipt)) return null;
  const presentation = currentOnboardingPresentation(state, new Date(receipt));
  if (!presentation || presentation.reference !== callback.reference) return null;
  if (receipt < Date.parse(presentation.presentedAt!)) return null;
  if (!presentation.actions.includes(callback.verb)) return null;
  if (
    callback.verb === 'o' &&
    !presentation.options.some((option) => option.position === callback.position)
  )
    return null;
  return presentation;
}
