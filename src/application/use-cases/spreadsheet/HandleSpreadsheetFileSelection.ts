// LAYER: Application
// Use case: orchestrate the ONBOARDING_FILE state.
// Retrieves the user's OAuth token, calls CloudStoragePort to list/search/validate
// spreadsheet files, handles the user's reply, and transitions FSM accordingly.

import { StaleConversationStateError } from '../../../domain/errors/StaleConversationStateError';
import type { Logger } from 'pino';
import type { CloudStoragePort } from '../../../domain/ports/cloudStorage';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { MessagingOutputPort } from '../../ports/output/messaging.port';
import type {
  ConversationStatePrecondition,
  FsmState,
} from '../../../domain/entities/ConversationState';
import type { SpreadsheetProvider } from '../../../domain/entities/SpreadsheetConfig';
import { CloudFile } from '../../../domain/entities/CloudFile';
import type { HandleSheetSelection } from './HandleSheetSelection';
import { onboardingCopies } from '../../copies/onboarding.copies';
import { sendOnboardingPrompt, type OnboardingControlsPort } from './PresentOnboardingControls';
import { spreadsheetRecoveryCopies } from '../../copies/spreadsheet-recovery.copies';
import { FileDiscoveryError } from '../../../domain/errors/FileDiscoveryError';
import { SpreadsheetError } from '../../../domain/errors/SpreadsheetError';
import {
  executeWithOAuthAccessToken,
  type OAuthAccessTokenProvider,
} from '../../services/OAuthAccessTokenService';
import { onboardingFilePayloadSchema } from '../../services/semantic-router/ResolveOptionReference';
import { googleSpreadsheetFileId, looksLikeWebLink } from '../../utils/googleSpreadsheetLink';

export interface HandleSpreadsheetFileSelectionInput {
  userId: string;
  rawMessage: string;
  externalId: string;
  channel: 'telegram' | 'whatsapp';
  statePayload: Record<string, unknown> | null;
}

export interface HandleSpreadsheetFileSelectionOutput {
  nextState: FsmState;
  message: string;
  payload?: Record<string, unknown>;
}

export interface SelectDisplayedFileInput extends Omit<
  HandleSpreadsheetFileSelectionInput,
  'rawMessage'
> {
  readonly position: number;
  readonly expected: ConversationStatePrecondition;
}

export interface HandleSpreadsheetFileSelectionDeps {
  cloudStorage: CloudStoragePort;
  oauthAccessTokenService: OAuthAccessTokenProvider;
  transitionState: TransitionConversationState;
  messagingPort: MessagingOutputPort;
  logger: Logger;
  handleSheetSelection: HandleSheetSelection;
  /** Bound Telegram buttons for the file list; plain text when absent. */
  onboardingControls?: OnboardingControlsPort;
}

const NONE_OF_THESE_VARIANTS = [
  'ninguno',
  'ninguno de estos',
  'ninguna',
  'ninguna de estas',
  'no',
  'no es ninguno',
  'no es ninguna',
  'nope',
];

function isNoneOfThese(raw: string): boolean {
  const normalized = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  return NONE_OF_THESE_VARIANTS.includes(normalized);
}

export class HandleSpreadsheetFileSelection {
  constructor(private readonly deps: HandleSpreadsheetFileSelectionDeps) {}

  async execute(
    input: HandleSpreadsheetFileSelectionInput,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    const { userId, rawMessage, externalId, channel, statePayload } = input;

    const provider = this.resolveProvider(statePayload);
    if (provider === 'microsoft') {
      const message = onboardingCopies.comingSoon('OneDrive');
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }

    try {
      await this.deps.oauthAccessTokenService.getValidAccessToken({ userId, provider });
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      if (err instanceof SpreadsheetError && err.code === 'AUTH_ERROR') {
        return this.handleReconnect(externalId, userId, 'TOKEN_UNAVAILABLE', err);
      }
      throw err;
    }

    // Links must precede both the active-search and empty-list branches.
    const fileIdFromUrl = googleSpreadsheetFileId(rawMessage);
    if (fileIdFromUrl) {
      return this.handleDirectUrl(
        userId,
        externalId,
        channel,
        provider,
        fileIdFromUrl,
        rawMessage.trim(),
      );
    }
    if (looksLikeWebLink(rawMessage)) {
      const message = onboardingCopies.unsupportedFileLink();
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }

    // 2. Handle search step
    const step = statePayload?.step;
    if (step === 'searching') {
      return this.handleSearch(userId, externalId, channel, provider, rawMessage, statePayload);
    }

    // 3. If no fileList yet, show initial listing
    const fileList = statePayload?.fileList;
    if (!Array.isArray(fileList) || fileList.length === 0) {
      if (rawMessage.trim()) {
        return this.handleSearch(userId, externalId, channel, provider, rawMessage, statePayload);
      }
      return this.handleInitialListing(userId, externalId, channel, provider, statePayload);
    }

    // 4. Parse user reply against the displayed list
    const files = fileList as CloudFile[];
    const choice = parseInt(rawMessage.trim(), 10);

    if (!Number.isNaN(choice) && choice >= 1 && choice <= files.length) {
      return this.handleNumberSelection(userId, externalId, channel, provider, files, choice);
    }

    if (choice === files.length + 1 || isNoneOfThese(rawMessage)) {
      return this.handleNoneOfThese(userId, externalId, provider, statePayload);
    }

    // 5. Unrecognized input
    const message = onboardingCopies.invalidSelectionRePrompt(files.length);
    await this.deps.messagingPort.sendMessage(externalId, message);
    return { nextState: 'ONBOARDING_FILE', message };
  }

  async selectDisplayedFile(
    input: SelectDisplayedFileInput,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    const { userId, externalId, channel, statePayload, position, expected } = input;
    const provider = this.resolveProvider(statePayload);
    if (provider === 'microsoft') {
      const message = onboardingCopies.comingSoon('OneDrive');
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }

    try {
      await this.deps.oauthAccessTokenService.getValidAccessToken({ userId, provider });
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      if (err instanceof SpreadsheetError && err.code === 'AUTH_ERROR') {
        return this.handleReconnect(externalId, userId, 'TOKEN_UNAVAILABLE', err);
      }
      throw err;
    }

    const parsed = onboardingFilePayloadSchema.safeParse(statePayload);
    if (!parsed.success) {
      const message = onboardingCopies.invalidSelectionRePrompt(0);
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }
    const files = parsed.data.fileList.map(
      (file) => new CloudFile({ ...file, modifiedAt: new Date(file.modifiedAt) }),
    );
    return this.handleNumberSelection(
      userId,
      externalId,
      channel,
      provider,
      files,
      position,
      expected,
    );
  }

  /** "Buscar por nombre" from a delivered file-list button. */
  async requestSearch(
    input: Omit<HandleSpreadsheetFileSelectionInput, 'rawMessage'>,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    const provider = this.resolveProvider(input.statePayload);
    return this.handleNoneOfThese(input.userId, input.externalId, provider, input.statePayload);
  }

  private resolveProvider(statePayload: Record<string, unknown> | null): SpreadsheetProvider {
    const p = statePayload?.provider;
    if (p === 'microsoft') return 'microsoft';
    return 'google';
  }

  private selectionContext(
    provider: SpreadsheetProvider,
    statePayload: Record<string, unknown> | null,
  ): Record<string, unknown> {
    return {
      provider,
      ...(statePayload?.reauthorizationOnly === true ? { reauthorizationOnly: true } : {}),
    };
  }

  private async handleInitialListing(
    userId: string,
    externalId: string,
    channel: 'telegram' | 'whatsapp',
    provider: SpreadsheetProvider,
    statePayload: Record<string, unknown> | null,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    try {
      const files = await executeWithOAuthAccessToken(
        this.deps.oauthAccessTokenService,
        { userId, provider },
        (accessToken) => this.deps.cloudStorage.listRecentSpreadsheets(accessToken, provider),
      );

      if (files.length === 0) {
        const payload = { ...this.selectionContext(provider, statePayload), step: 'searching' };
        await this.deps.transitionState.execute({
          userId,
          targetState: 'ONBOARDING_FILE',
          payload,
        });
        const message = onboardingCopies.noFilesFoundPrompt();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message, payload };
      }

      const message = onboardingCopies.fileListPrompt(files);
      const payload = {
        ...this.selectionContext(provider, statePayload),
        fileList: files as unknown as Record<string, unknown>[],
      };
      await this.deps.transitionState.execute({
        userId,
        targetState: 'ONBOARDING_FILE',
        payload,
      });
      await sendOnboardingPrompt(this.deps.onboardingControls, this.deps.messagingPort, {
        userId,
        externalId,
        channel,
        text: message,
        screen: 'file',
      });

      return { nextState: 'ONBOARDING_FILE', message, payload };
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (err instanceof SpreadsheetError && err.code === 'AUTH_ERROR') {
        return this.handleReconnect(externalId, userId, 'FILE_DISCOVERY_AUTH_ERROR', err);
      }
      if (err instanceof FileDiscoveryError) {
        this.deps.logger.error({
          endpoint: 'HandleSpreadsheetFileSelection',
          code: 'FILE_DISCOVERY_ERROR',
          userId,
          error: errorMessage,
        });
        const message = onboardingCopies.fileDiscoveryFailed();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message };
      }

      this.deps.logger.error({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'FILE_DISCOVERY_UNEXPECTED_ERROR',
        userId,
        errorType: err instanceof Error ? err.constructor.name : 'unknown',
        error: errorMessage,
      });
      const message = onboardingCopies.fileDiscoveryFailed();
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }
  }

  private async handleNumberSelection(
    userId: string,
    externalId: string,
    channel: 'telegram' | 'whatsapp',
    provider: SpreadsheetProvider,
    files: CloudFile[],
    choice: number,
    expected?: ConversationStatePrecondition,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    const selected = files[choice - 1];
    if (!selected) {
      const message = onboardingCopies.invalidSelectionRePrompt(files.length);
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }

    try {
      this.deps.transitionState.assertExecutionIsValid?.(userId);
      const hasAccess = await executeWithOAuthAccessToken(
        this.deps.oauthAccessTokenService,
        { userId, provider },
        (accessToken) =>
          this.deps.cloudStorage.validateFileAccess(selected.id, accessToken, provider),
      );

      if (hasAccess.kind !== 'accessible') {
        const message =
          hasAccess.kind === 'unsupported-type'
            ? spreadsheetRecoveryCopies.unsupportedFormat()
            : onboardingCopies.urlValidationFailed();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message };
      }
      this.deps.transitionState.assertExecutionIsValid?.(userId);
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (err instanceof SpreadsheetError && err.code === 'AUTH_ERROR') {
        return this.handleReconnect(externalId, userId, 'FILE_ACCESS_AUTH_ERROR', err);
      }
      if (err instanceof FileDiscoveryError) {
        this.deps.logger.error({
          endpoint: 'HandleSpreadsheetFileSelection',
          code: 'FILE_ACCESS_ERROR',
          userId,
          fileId: selected.id,
          error: errorMessage,
        });
        const message = onboardingCopies.fileAccessFailed();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message };
      }

      this.deps.logger.error({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'FILE_ACCESS_UNEXPECTED_ERROR',
        userId,
        fileId: selected.id,
        errorType: err instanceof Error ? err.constructor.name : 'unknown',
        error: errorMessage,
      });
      const message = onboardingCopies.fileAccessFailed();
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }

    const payload = {
      selectedFileId: selected.id,
      selectedFileName: selected.name,
      provider,
    };

    await this.deps.transitionState.execute({
      userId,
      targetState: 'ONBOARDING_SHEET',
      payload,
      ...(expected === undefined ? {} : { expected }),
    });

    const message = onboardingCopies.fileSelectedConfirmation(selected.name);
    await this.deps.messagingPort.sendMessage(externalId, message);

    await this.triggerSheetSelection(
      userId,
      externalId,
      channel,
      selected.id,
      selected.name,
      provider,
    );

    return { nextState: 'ONBOARDING_SHEET', message, payload };
  }

  private async handleNoneOfThese(
    userId: string,
    externalId: string,
    provider: SpreadsheetProvider,
    statePayload: Record<string, unknown> | null,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    const payload = { ...this.selectionContext(provider, statePayload), step: 'searching' };
    await this.deps.transitionState.execute({
      userId,
      targetState: 'ONBOARDING_FILE',
      payload,
    });
    const message = onboardingCopies.searchByNamePrompt();
    await this.deps.messagingPort.sendMessage(externalId, message);

    return { nextState: 'ONBOARDING_FILE', message, payload };
  }

  private async handleSearch(
    userId: string,
    externalId: string,
    channel: 'telegram' | 'whatsapp',
    provider: SpreadsheetProvider,
    query: string,
    statePayload: Record<string, unknown> | null,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    try {
      const files = await executeWithOAuthAccessToken(
        this.deps.oauthAccessTokenService,
        { userId, provider },
        (accessToken) => this.deps.cloudStorage.searchSpreadsheets(accessToken, provider, query),
      );

      if (files.length === 0) {
        const payload = { ...this.selectionContext(provider, statePayload), step: 'searching' };
        await this.deps.transitionState.execute({
          userId,
          targetState: 'ONBOARDING_FILE',
          payload,
        });
        const message = onboardingCopies.noFilesFoundPrompt();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message, payload };
      }

      const message = onboardingCopies.fileListPrompt(files);
      const payload = {
        ...this.selectionContext(provider, statePayload),
        fileList: files as unknown as Record<string, unknown>[],
      };
      await this.deps.transitionState.execute({
        userId,
        targetState: 'ONBOARDING_FILE',
        payload,
      });
      await sendOnboardingPrompt(this.deps.onboardingControls, this.deps.messagingPort, {
        userId,
        externalId,
        channel,
        text: message,
        screen: 'file',
      });

      return { nextState: 'ONBOARDING_FILE', message, payload };
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (err instanceof SpreadsheetError && err.code === 'AUTH_ERROR') {
        return this.handleReconnect(externalId, userId, 'FILE_SEARCH_AUTH_ERROR', err);
      }
      if (err instanceof FileDiscoveryError) {
        this.deps.logger.error({
          endpoint: 'HandleSpreadsheetFileSelection',
          code: 'FILE_SEARCH_ERROR',
          userId,
          query,
          error: errorMessage,
        });
        const message = onboardingCopies.fileDiscoveryFailed();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message };
      }

      this.deps.logger.error({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'FILE_SEARCH_UNEXPECTED_ERROR',
        userId,
        query,
        errorType: err instanceof Error ? err.constructor.name : 'unknown',
        error: errorMessage,
      });
      const message = onboardingCopies.fileDiscoveryFailed();
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }
  }

  private async handleDirectUrl(
    userId: string,
    externalId: string,
    channel: 'telegram' | 'whatsapp',
    provider: SpreadsheetProvider,
    fileId: string,
    rawUrl: string,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    try {
      this.deps.transitionState.assertExecutionIsValid?.(userId);
      const hasAccess = await executeWithOAuthAccessToken(
        this.deps.oauthAccessTokenService,
        { userId, provider },
        (accessToken) => this.deps.cloudStorage.validateFileAccess(fileId, accessToken, provider),
      );

      if (hasAccess.kind !== 'accessible') {
        const message =
          hasAccess.kind === 'unsupported-type'
            ? spreadsheetRecoveryCopies.unsupportedFormat()
            : onboardingCopies.urlValidationFailed();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message };
      }
      this.deps.transitionState.assertExecutionIsValid?.(userId);
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      const errorMessage = err instanceof Error ? err.message : String(err);
      if (err instanceof SpreadsheetError && err.code === 'AUTH_ERROR') {
        return this.handleReconnect(externalId, userId, 'URL_ACCESS_AUTH_ERROR', err);
      }
      if (err instanceof FileDiscoveryError) {
        this.deps.logger.error({
          endpoint: 'HandleSpreadsheetFileSelection',
          code: 'URL_ACCESS_ERROR',
          userId,
          fileId,
          error: errorMessage,
        });
        const message = onboardingCopies.fileAccessFailed();
        await this.deps.messagingPort.sendMessage(externalId, message);
        return { nextState: 'ONBOARDING_FILE', message };
      }

      this.deps.logger.error({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'URL_ACCESS_UNEXPECTED_ERROR',
        userId,
        fileId,
        errorType: err instanceof Error ? err.constructor.name : 'unknown',
        error: errorMessage,
      });
      const message = onboardingCopies.fileAccessFailed();
      await this.deps.messagingPort.sendMessage(externalId, message);
      return { nextState: 'ONBOARDING_FILE', message };
    }

    // We don't have the file name from a URL alone; use the URL as a fallback name
    const fileName = rawUrl;
    const payload = {
      selectedFileId: fileId,
      selectedFileName: fileName,
      provider,
    };

    await this.deps.transitionState.execute({
      userId,
      targetState: 'ONBOARDING_SHEET',
      payload,
    });

    const message = onboardingCopies.urlValidationSuccess(fileName);
    await this.deps.messagingPort.sendMessage(externalId, message);

    await this.triggerSheetSelection(userId, externalId, channel, fileId, fileName, provider);

    return { nextState: 'ONBOARDING_SHEET', message, payload };
  }

  private async triggerSheetSelection(
    userId: string,
    externalId: string,
    channel: 'telegram' | 'whatsapp',
    fileId: string,
    fileName: string,
    provider: SpreadsheetProvider,
  ): Promise<void> {
    try {
      await this.deps.handleSheetSelection.execute({
        userId,
        rawMessage: '',
        externalId,
        channel,
        statePayload: { selectedFileId: fileId, selectedFileName: fileName, provider },
      });
    } catch (err) {
      if (err instanceof StaleConversationStateError) throw err;
      const errorMessage = err instanceof Error ? err.message : String(err);
      this.deps.logger.error({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'POST_SELECTION_SHEET_DISCOVERY_FAILED',
        userId,
        fileId,
        errorType: err instanceof Error ? err.constructor.name : 'unknown',
        error: errorMessage,
      });
    }
  }

  private async handleReconnect(
    externalId: string,
    userId: string,
    code: string,
    err?: unknown,
  ): Promise<HandleSpreadsheetFileSelectionOutput> {
    this.deps.logger.error({
      endpoint: 'HandleSpreadsheetFileSelection',
      code,
      userId,
      errorType: err instanceof Error ? err.constructor.name : undefined,
      error: err instanceof Error ? err.message : undefined,
    });

    const message = onboardingCopies.reconnectAccount();
    await this.deps.messagingPort.sendMessage(externalId, message);

    await this.deps.transitionState.execute({
      userId,
      targetState: 'ONBOARDING_START',
      payload: { promptShown: true },
    });

    return { nextState: 'ONBOARDING_START', message };
  }
}
