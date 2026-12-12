// LAYER: Interfaces. Onboarding routing for the message worker: typed replies by
// state and taps on bound onboarding buttons. Taps only select an existing
// use-case entry point; every use case keeps its own validation and effects.
import { parseCategoryOnboardingState } from '../../application/dtos/CategoryOnboardingState';
import { onboardingCopies } from '../../application/copies/onboarding.copies';
import type { MessagingOutputPort } from '../../application/ports/output/messaging.port';
import type { ProcessMessageJobData } from '../../application/ports/ProcessMessageJob';
import { validOnboardingAction } from '../../application/services/onboarding-presentation';
import { sendOnboardingPrompt } from '../../application/use-cases/spreadsheet/PresentOnboardingControls';
import { isOnboardingConfirmIntent } from '../../application/utils/intents';
import type { ConversationState } from '../../domain/entities/ConversationState';
import { parseOnboardingCallback } from '../../domain/value-objects/onboarding-callback';
import type { MessageWorkerDeps } from './message.worker';

/** Worker-owned onboarding steps reused by both typed replies and taps. */
export interface OnboardingWorkerSteps {
  readonly handleMapping: (
    jobData: ProcessMessageJobData,
    statePayload: Record<string, unknown> | null,
  ) => Promise<void>;
  readonly enterCategories: (statePayload: Record<string, unknown> | null) => Promise<void>;
}

/**
 * Handles a tap on an onboarding button. A tap that does not match the current,
 * delivered presentation (old, repeated, expired, other screen or option) only
 * receives the stale-control copy and changes nothing.
 */
export async function handleOnboardingCallback(
  jobData: ProcessMessageJobData,
  conversationState: ConversationState | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  steps: OnboardingWorkerSteps,
): Promise<void> {
  const { userId, externalId, channel } = jobData;
  const raw =
    jobData.callbackData && 'onboarding' in jobData.callbackData
      ? jobData.callbackData.onboarding
      : null;
  const callback = raw ? parseOnboardingCallback(raw) : null;
  const presentation =
    callback && conversationState
      ? validOnboardingAction(conversationState, callback, jobData.receivedAt)
      : null;
  if (!callback || !conversationState || !presentation) {
    await messaging.sendMessage(externalId, onboardingCopies.controlsStale());
    return;
  }
  const statePayload = conversationState.statePayload;
  const base = { userId, externalId, channel, statePayload };
  const expected = opts.transitionState.precondition(conversationState, 'any');

  if (callback.verb === 'x') {
    await opts.cancelConversationFlow.execute({
      userId,
      externalId,
      channel,
      state: conversationState,
      source: 'text',
      messagingPort: messaging,
    });
    return;
  }

  const unavailable = () =>
    messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
  switch (presentation.screen) {
    case 'provider':
      if (callback.verb !== 'o' || !opts.initiateCloudConnection) return void (await unavailable());
      await opts.initiateCloudConnection.execute({
        userId,
        externalId,
        channel,
        rawMessage: String(callback.position),
        ...(statePayload?.reauthorizationOnly === true ? { reauthorizationOnly: true } : {}),
      });
      return;
    case 'file': {
      const files = opts.handleSpreadsheetFileSelection;
      if (!files) return void (await unavailable());
      if (callback.verb === 'o')
        await files.selectDisplayedFile({ ...base, position: callback.position, expected });
      else await files.requestSearch(base);
      return;
    }
    case 'sheet': {
      const sheets = opts.handleSheetSelection;
      if (!sheets) return void (await unavailable());
      if (callback.verb === 'o')
        await sheets.selectDisplayedSheet({ ...base, position: callback.position, expected });
      else await sheets.requestIdk(base);
      return;
    }
    case 'mapping':
      await handleMappingTap(callback.verb, base, opts, messaging, steps);
      return;
    case 'categories':
    case 'payment':
      // Same entry point as a typed "confirmar": first consent on the category
      // proposal, second consent (exactly-once commit) on the payment review.
      if (!opts.confirmCategories) return void (await unavailable());
      await opts.confirmCategories.execute(base);
      return;
    default:
      await messaging.sendMessage(externalId, onboardingCopies.controlsStale());
  }
}

interface OnboardingTapInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly statePayload: Record<string, unknown> | null;
}

async function handleMappingTap(
  verb: string,
  input: OnboardingTapInput,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  steps: OnboardingWorkerSteps,
): Promise<void> {
  if (verb === 's') {
    await chooseAnotherSheet(input, opts);
    return;
  }
  if (verb === 'l') {
    if (opts.correctColumnMapping) await opts.correctColumnMapping.listColumns(input);
    else await messaging.sendMessage(input.externalId, onboardingCopies.onboardingPlaceholder());
    return;
  }
  if (!opts.confirmColumnMapping) {
    await messaging.sendMessage(input.externalId, onboardingCopies.onboardingPlaceholder());
    return;
  }
  const result = await opts.confirmColumnMapping.execute(input);
  if (result.nextState === 'ONBOARDING_CATEGORIES') {
    await steps.enterCategories(result.payload ?? null);
  }
}

/** Leaves the mapping step to pick another sheet of the same file ("otra hoja"). */
export async function chooseAnotherSheet(
  input: OnboardingTapInput,
  opts: MessageWorkerDeps,
): Promise<void> {
  const { userId, externalId, channel, statePayload } = input;
  const payload: Record<string, unknown> = {
    selectedFileId: statePayload?.selectedFileId ?? statePayload?.fileId,
    selectedFileName: statePayload?.selectedFileName,
    provider: statePayload?.provider,
    ...(Array.isArray(statePayload?.sheetList) ? { sheetList: statePayload.sheetList } : {}),
    step: 'choose-another-sheet',
  };
  await opts.transitionState.execute({ userId, targetState: 'ONBOARDING_SHEET', payload });
  if (opts.handleSheetSelection) {
    await opts.handleSheetSelection.execute({
      userId,
      externalId,
      channel,
      rawMessage: '',
      statePayload: payload,
    });
  } else {
    await opts.messagingAdapters[channel].sendMessage(
      externalId,
      onboardingCopies.sheetDiscoveryFailed(),
    );
  }
}

/** Typed replies for every ONBOARDING_* state. */
export async function routeOnboardingState(
  currentState: string,
  jobData: ProcessMessageJobData,
  conversationState: ConversationState | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  steps: OnboardingWorkerSteps,
): Promise<void> {
  const { userId, rawMessage, channel, externalId } = jobData;
  const statePayload = conversationState?.statePayload ?? null;
  const placeholder = () =>
    messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());

  switch (currentState) {
    case 'ONBOARDING_START': {
      if (statePayload?.promptShown !== true) {
        // Persist first so the provider buttons bind to the shown prompt.
        await opts.transitionState.execute({
          userId,
          targetState: 'ONBOARDING_START',
          payload: { promptShown: true },
        });
        await sendOnboardingPrompt(opts.presentOnboardingControls, messaging, {
          userId,
          externalId,
          channel,
          text: onboardingCopies.welcomePrompt(),
          screen: 'provider',
        });
        return;
      }
      if (!opts.initiateCloudConnection) return void (await placeholder());
      await opts.initiateCloudConnection.execute({
        userId,
        rawMessage,
        externalId,
        channel,
        ...(statePayload.reauthorizationOnly === true ? { reauthorizationOnly: true } : {}),
      });
      return;
    }
    case 'ONBOARDING_DRIVE':
      await messaging.sendMessage(
        externalId,
        opts.cancelCloudConnection
          ? onboardingCopies.waitForAuthPrompt()
          : onboardingCopies.onboardingPlaceholder(),
      );
      return;
    case 'ONBOARDING_FILE':
      if (!opts.handleSpreadsheetFileSelection) return void (await placeholder());
      await opts.handleSpreadsheetFileSelection.execute({
        userId,
        rawMessage,
        externalId,
        channel,
        statePayload,
      });
      return;
    case 'ONBOARDING_SHEET':
      if (!opts.handleSheetSelection) return void (await placeholder());
      await opts.handleSheetSelection.execute({
        userId,
        rawMessage,
        externalId,
        channel,
        statePayload,
      });
      return;
    case 'ONBOARDING_VALIDATING_ACCESS':
      if (!opts.validateSpreadsheetAccess) return void (await placeholder());
      await opts.validateSpreadsheetAccess.execute({ userId, externalId, channel, statePayload });
      return;
    case 'ONBOARDING_MAPPING':
      await steps.handleMapping(jobData, statePayload);
      return;
    case 'ONBOARDING_CATEGORIES':
      await routeOnboardingCategories(jobData, statePayload, opts, messaging, steps);
      return;
  }
}

async function routeOnboardingCategories(
  jobData: ProcessMessageJobData,
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  steps: OnboardingWorkerSteps,
): Promise<void> {
  const { userId, rawMessage, channel, externalId } = jobData;
  const categoryState = parseCategoryOnboardingState(statePayload);
  if (categoryState === null || categoryState.categories.length === 0) {
    await steps.enterCategories(statePayload);
    return;
  }
  const input = { userId, externalId, channel, statePayload };
  if (isOnboardingConfirmIntent(rawMessage)) {
    if (opts.confirmCategories) await opts.confirmCategories.execute(input);
    else await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
  } else if (statePayload?.paymentReview === true && opts.confirmCategories) {
    await opts.confirmCategories.replyPayment({ ...input, rawMessage });
  } else if (opts.modifyCategoryVocabulary) {
    await opts.modifyCategoryVocabulary.execute({ ...input, rawMessage });
  } else {
    // Re-send the confirmation prompt for any non-confirm reply.
    await messaging.sendMessage(
      externalId,
      categoryState.subcategoryColumnMapped
        ? onboardingCopies.categoryHierarchyConfirmationPrompt(
            categoryState.categories,
            categoryState.orphanSubcategories,
          )
        : onboardingCopies.categoryConfirmationPrompt(
            categoryState.categories.map((category) => category.name),
          ),
    );
  }
}
