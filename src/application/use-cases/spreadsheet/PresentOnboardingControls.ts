// LAYER: Application. Presents an onboarding prompt with bound Telegram buttons.
// The binding is persisted before the send and marked only after delivery, so
// an undelivered keyboard can never authorize a tap. Typed replies keep working
// in every case, and WhatsApp receives the same prompt as plain text.
import { randomBytes } from 'node:crypto';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import {
  ONBOARDING_MAX_OPTIONS,
  onboardingCallbackData,
  type OnboardingCallbackVerb,
} from '../../../domain/value-objects/onboarding-callback';
import type { InlineKeyboardButton } from '../../ports/output/inline-keyboard.port';
import type { MessagingOutputPort } from '../../ports/output/messaging.port';
import type { ActionControlsPresenter } from '../../ports/output/settings-action.presenter';
import { deliverBoundControls } from '../../services/bound-controls-delivery';
import {
  ONBOARDING_PRESENTATION_KEY,
  onboardingBindingHash,
  onboardingPresentationSchema,
  onboardingScreen,
  withoutOnboardingPresentation,
  type OnboardingPresentation,
  type OnboardingScreen,
} from '../../services/onboarding-presentation';
import { onboardingCopies } from '../../copies/onboarding.copies';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';

/** Presentations outlive a normal onboarding step; any state change still makes them stale. */
export const ONBOARDING_PRESENTATION_TTL_MS = 24 * 60 * 60_000;
const OPTION_LABEL_LIMIT = 48;

export interface PresentOnboardingControlsInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly text: string;
  readonly screen: OnboardingScreen;
}

/**
 * presented: text and bound buttons delivered. text_only / delivery_failed: only
 * the plain prompt was delivered. not_delivered: nothing reached the user.
 */
export type PresentOnboardingControlsOutcome =
  | 'presented'
  | 'text_only'
  | 'delivery_failed'
  | 'not_delivered';

export interface OnboardingControlsPort {
  present(input: PresentOnboardingControlsInput): Promise<PresentOnboardingControlsOutcome>;
}

interface ScreenDescription {
  readonly options: { position: number; label: string }[];
  readonly actions: OnboardingCallbackVerb[];
}

function labelsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) =>
    item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string'
      ? (item as { name: string }).name
      : '',
  );
}

function optionsFrom(labels: string[]): { position: number; label: string }[] | null {
  if (labels.length === 0 || labels.length > ONBOARDING_MAX_OPTIONS) return null;
  if (labels.some((label) => !label.trim())) return null;
  return labels.map((label, index) => ({ position: index + 1, label: label.slice(0, 200) }));
}

export function describeOnboardingScreen(state: ConversationState): ScreenDescription | null {
  const screen = onboardingScreen(state);
  const payload = state.statePayload ?? {};
  switch (screen) {
    case 'provider':
      return {
        options: [
          { position: 1, label: 'Google Drive' },
          { position: 2, label: 'OneDrive' },
        ],
        actions: ['o', 'x'],
      };
    case 'file': {
      const options = optionsFrom(labelsOf(payload.fileList));
      return options ? { options, actions: ['o', 'n', 'x'] } : null;
    }
    case 'sheet': {
      const options = optionsFrom(labelsOf(payload.sheetList));
      return options ? { options, actions: ['o', 'n', 'x'] } : null;
    }
    case 'mapping':
      return { options: [], actions: ['c', 'l', 's', 'x'] };
    case 'categories':
    case 'payment':
      return { options: [], actions: ['c', 'x'] };
    default:
      return null;
  }
}

const ACTION_LABELS: Record<
  OnboardingScreen,
  Partial<Record<Exclude<OnboardingCallbackVerb, 'o'>, string>>
> = {
  provider: { x: 'Cancelar' },
  file: { n: '🔍 Buscar por nombre', x: 'Cancelar' },
  sheet: { n: 'No sé cuál', x: 'Cancelar' },
  mapping: { c: '✅ Confirmar', l: 'Ver columnas', s: 'Elegir otra hoja', x: 'Cancelar' },
  categories: { c: '✅ Confirmar categorías', x: 'Cancelar' },
  payment: { c: '✅ Confirmar medios de pago', x: 'Cancelar' },
};

export function onboardingButtons(presentation: OnboardingPresentation): InlineKeyboardButton[][] {
  const buttons: InlineKeyboardButton[][] = presentation.options.map((option) => [
    {
      text:
        option.label.length > OPTION_LABEL_LIMIT
          ? `${option.position}. ${option.label.slice(0, OPTION_LABEL_LIMIT - 1)}…`
          : `${option.position}. ${option.label}`,
      callbackData: onboardingCallbackData('o', presentation.reference, option.position),
    },
  ]);
  for (const action of presentation.actions) {
    if (action === 'o') continue;
    const label = ACTION_LABELS[presentation.screen][action];
    if (label)
      buttons.push([
        { text: label, callbackData: onboardingCallbackData(action, presentation.reference) },
      ]);
  }
  return buttons;
}

export class PresentOnboardingControls implements OnboardingControlsPort {
  constructor(
    private readonly deps: {
      readonly transition: TransitionConversationState;
      readonly messaging: MessagingOutputPort;
      readonly presenter?: ActionControlsPresenter;
      readonly now?: () => Date;
    },
  ) {}

  async present(input: PresentOnboardingControlsInput): Promise<PresentOnboardingControlsOutcome> {
    const presenter = this.deps.presenter;
    const state = this.deps.transition.currentState(input.userId);
    const description = state ? describeOnboardingScreen(state) : null;
    if (
      input.channel !== 'telegram' ||
      !presenter ||
      !state ||
      !description ||
      onboardingScreen(state) !== input.screen
    ) {
      const sent = await this.deps.messaging.sendMessage(input.externalId, input.text);
      return sent.status === 'success' ? 'text_only' : 'not_delivered';
    }

    const now = this.deps.now?.() ?? new Date();
    const subject = withoutOnboardingPresentation(state.statePayload);
    const presentation = onboardingPresentationSchema.parse({
      version: 1,
      reference: randomBytes(16).toString('base64url'),
      screen: input.screen,
      bindingHash: onboardingBindingHash(subject),
      options: description.options,
      actions: description.actions,
      presentedAt: null,
      expiresAt: new Date(now.getTime() + ONBOARDING_PRESENTATION_TTL_MS).toISOString(),
    });
    await this.deps.transition.execute({
      userId: input.userId,
      targetState: state.currentState,
      payload: { ...subject, [ONBOARDING_PRESENTATION_KEY]: presentation },
      expiresAt: state.expiresAt,
    });

    const delivery = await deliverBoundControls({
      presenter,
      assertCurrent: () => this.deps.transition.assertExecutionIsCurrent(input.userId),
      externalId: input.externalId,
      texts: [`${input.text}\n\n${onboardingCopies.controlsHint()}`],
      buttons: onboardingButtons(presentation),
    });
    if (delivery !== 'delivered') {
      // The binding stays unpresented, so no tap can use it; typed replies still work.
      const sent = await this.deps.messaging.sendMessage(input.externalId, input.text);
      return sent.status === 'success' ? 'delivery_failed' : 'not_delivered';
    }

    await this.deps.transition.execute({
      userId: input.userId,
      targetState: state.currentState,
      payload: {
        ...subject,
        [ONBOARDING_PRESENTATION_KEY]: {
          ...presentation,
          presentedAt: (this.deps.now?.() ?? new Date()).toISOString(),
        },
      },
      expiresAt: state.expiresAt,
    });
    return 'presented';
  }
}

/**
 * Sends through bound controls when available, otherwise the plain prompt.
 * Resolves true when the prompt text reached the user.
 */
export async function sendOnboardingPrompt(
  controls: OnboardingControlsPort | undefined,
  messaging: MessagingOutputPort,
  input: PresentOnboardingControlsInput,
): Promise<boolean> {
  if (controls) return (await controls.present(input)) !== 'not_delivered';
  return (await messaging.sendMessage(input.externalId, input.text)).status === 'success';
}
