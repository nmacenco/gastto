// LAYER: Application / Tests
// Unit tests for HandleSpreadsheetFileSelection use case.
// Mocks CloudStoragePort, OAuthAccessTokenProvider, TransitionConversationState,
// and MessagingOutputPort.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  HandleSpreadsheetFileSelection,
  type HandleSpreadsheetFileSelectionDeps,
  type HandleSpreadsheetFileSelectionInput,
} from './HandleSpreadsheetFileSelection';
import type { HandleSheetSelection } from './HandleSheetSelection';
import type {
  TransitionConversationState,
  TransitionConversationStateInput,
} from '../conversation/TransitionConversationState';
import { CloudFile } from '../../../domain/entities/CloudFile';
import { canTransition, type FsmState } from '../../../domain/entities/ConversationState';
import { InvalidStateTransitionError } from '../../../domain/errors/InvalidStateTransitionError';
import { onboardingCopies } from '../../copies/onboarding.copies';
import { FileDiscoveryError } from '../../../domain/errors/FileDiscoveryError';
import { SpreadsheetError } from '../../../domain/errors/SpreadsheetError';

const mockListRecent = vi.fn();
const mockSearch = vi.fn();
const mockValidateAccess = vi.fn();
const mockGetValidAccessToken = vi.fn();
const mockForceRefreshAccessToken = vi.fn();
const mockHandleSheetSelectionExecute = vi.fn();
const mockTransitionExecute = vi.fn((input: TransitionConversationStateInput) => {
  const fromState: FsmState = 'ONBOARDING_FILE';
  if (!canTransition(fromState, input.targetState)) {
    throw new InvalidStateTransitionError(fromState, input.targetState);
  }
  return Promise.resolve({
    userId: input.userId,
    currentState: input.targetState,
    statePayload: input.payload ?? null,
    enteredAt: new Date(),
    expiresAt: input.expiresAt ?? null,
    updatedAt: new Date(),
  });
});
const mockReconnectTransitionExecute = vi.fn();
const mockSendMessage = vi.fn().mockResolvedValue({ status: 'success' });
const mockLoggerError = vi.fn();

function buildMockDeps(
  overrides: Partial<HandleSpreadsheetFileSelectionDeps> = {},
): HandleSpreadsheetFileSelectionDeps {
  return {
    cloudStorage: {
      listRecentSpreadsheets: mockListRecent,
      searchSpreadsheets: mockSearch,
      validateFileAccess: mockValidateAccess,
    },
    oauthAccessTokenService: {
      getValidAccessToken: mockGetValidAccessToken,
      forceRefreshAccessToken: mockForceRefreshAccessToken,
    },
    transitionState: { execute: mockTransitionExecute } as unknown as TransitionConversationState,
    messagingPort: { sendMessage: mockSendMessage },
    logger: { error: mockLoggerError } as unknown as HandleSpreadsheetFileSelectionDeps['logger'],
    handleSheetSelection: {
      execute: mockHandleSheetSelectionExecute,
    } as unknown as HandleSheetSelection,
    ...overrides,
  };
}

const baseInput: HandleSpreadsheetFileSelectionInput = {
  userId: 'user-123',
  rawMessage: '',
  externalId: '987654321',
  channel: 'telegram',
  statePayload: null,
};

const mockFiles = [
  new CloudFile({
    id: 'f1',
    name: 'Gastos 2026',
    mimeType: 'application/vnd.google-apps.spreadsheet',
    modifiedAt: new Date(),
  }),
  new CloudFile({
    id: 'f2',
    name: 'Presupuesto',
    mimeType: 'application/vnd.google-apps.spreadsheet',
    modifiedAt: new Date(),
  }),
];

beforeEach(() => {
  vi.clearAllMocks();
  mockGetValidAccessToken.mockResolvedValue({
    accessToken: 'decrypted-access-token',
    expiresAt: new Date(Date.now() + 3600_000),
    refreshed: false,
  });
  mockForceRefreshAccessToken.mockResolvedValue({
    accessToken: 'refreshed-access-token',
    expiresAt: new Date(Date.now() + 3600_000),
    refreshed: true,
  });
});

describe('HandleSpreadsheetFileSelection', () => {
  describe('initial listing', () => {
    it('lists recent spreadsheets and returns ONBOARDING_FILE with fileList', async () => {
      mockListRecent.mockResolvedValue(mockFiles);

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({ ...baseInput, statePayload: null });

      expect(mockListRecent).toHaveBeenCalledWith('decrypted-access-token', 'google');
      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        expect.stringContaining('Gastos 2026'),
      );
      expect(mockTransitionExecute).toHaveBeenCalledOnce();
      const transitionCall = mockTransitionExecute.mock.calls[0]![0] as unknown as {
        payload: { fileList: unknown[] };
      };
      expect(transitionCall.payload.fileList).toHaveLength(2);
      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('presents the persisted list through bound onboarding controls when available', async () => {
      mockListRecent.mockResolvedValue(mockFiles);
      const order: string[] = [];
      mockTransitionExecute.mockImplementationOnce((input) => {
        order.push('persist');
        return Promise.resolve({
          userId: input.userId,
          currentState: input.targetState,
          statePayload: input.payload ?? null,
          enteredAt: new Date(),
          expiresAt: null,
          updatedAt: new Date(),
        });
      });
      const present = vi.fn(() => {
        order.push('present');
        return Promise.resolve('presented' as const);
      });
      const useCase = new HandleSpreadsheetFileSelection(
        buildMockDeps({ onboardingControls: { present } }),
      );

      await useCase.execute({ ...baseInput, statePayload: null });

      expect(order).toEqual(['persist', 'present']);
      expect(present).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          channel: 'telegram',
          screen: 'file',
          text: expect.stringContaining('Gastos 2026') as string,
        }),
      );
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('opens name search for a "Buscar por nombre" tap', async () => {
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());

      const result = await useCase.requestSearch({
        userId: 'user-123',
        externalId: '987654321',
        channel: 'telegram',
        statePayload: { provider: 'google', fileList: mockFiles },
      });

      expect(mockTransitionExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          targetState: 'ONBOARDING_FILE',
          payload: expect.objectContaining({ step: 'searching' }) as Record<string, unknown>,
        }),
      );
      expect(result.nextState).toBe('ONBOARDING_FILE');
    });

    it('returns noFilesFoundPrompt when listing is empty', async () => {
      mockListRecent.mockResolvedValue([]);

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({ ...baseInput, statePayload: null });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toBe(onboardingCopies.noFilesFoundPrompt());
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_FILE',
        payload: { provider: 'google', step: 'searching' },
      });
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('searches the next name after an empty initial list', async () => {
      mockListRecent.mockResolvedValue([]);
      mockSearch.mockResolvedValue([mockFiles[0]]);
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const first = await useCase.execute(baseInput);
      await useCase.execute({
        ...baseInput,
        rawMessage: 'Gastos',
        statePayload: first.payload ?? null,
      });
      expect(mockListRecent).toHaveBeenCalledOnce();
      expect(mockSearch).toHaveBeenCalledWith('decrypted-access-token', 'google', 'Gastos');
    });

    it('does not present an unbound list when the state transition fails', async () => {
      mockListRecent.mockResolvedValue(mockFiles);
      const transition = vi.fn().mockRejectedValue(new Error('stale state'));
      const useCase = new HandleSpreadsheetFileSelection(
        buildMockDeps({
          transitionState: { execute: transition } as unknown as TransitionConversationState,
        }),
      );
      await useCase.execute(baseInput);
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.fileListPrompt(mockFiles),
      );
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });
  });

  describe('selection by number', () => {
    it('validates access and transitions to ONBOARDING_SHEET on success', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: '1',
        statePayload: { fileList: mockFiles },
      });

      expect(mockValidateAccess).toHaveBeenCalledWith('f1', 'decrypted-access-token', 'google');
      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        expect.stringContaining('Gastos 2026'),
      );
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_SHEET',
        payload: { selectedFileId: 'f1', selectedFileName: 'Gastos 2026', provider: 'google' },
      });
      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: '',
        externalId: '987654321',
        channel: 'telegram',
        statePayload: {
          selectedFileId: 'f1',
          selectedFileName: 'Gastos 2026',
          provider: 'google',
        },
      });
      expect(result.nextState).toBe('ONBOARDING_SHEET');
    });

    it('keeps typed numbers working while a button presentation is stored', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());

      const result = await useCase.execute({
        ...baseInput,
        rawMessage: '2',
        statePayload: {
          provider: 'google',
          fileList: mockFiles,
          onboardingPresentation: { version: 1, reference: 'abcdefghijklmnopqrstuv' },
        },
      });

      expect(mockValidateAccess).toHaveBeenCalledWith('f2', 'decrypted-access-token', 'google');
      expect(result.nextState).toBe('ONBOARDING_SHEET');
    });

    it('accepts a stored presentation in the strict displayed-file payload', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());

      const result = await useCase.selectDisplayedFile({
        userId: 'user-123',
        externalId: '987654321',
        channel: 'telegram',
        position: 1,
        expected: { revision: '4', currentState: 'ONBOARDING_FILE', expiry: 'any' },
        statePayload: {
          provider: 'google',
          fileList: mockFiles.map((file) => ({
            ...file,
            modifiedAt: file.modifiedAt.toISOString(),
          })),
          onboardingPresentation: { version: 1, reference: 'abcdefghijklmnopqrstuv' },
        },
      });

      expect(mockValidateAccess).toHaveBeenCalledWith('f1', 'decrypted-access-token', 'google');
      expect(result.nextState).toBe('ONBOARDING_SHEET');
    });

    it('returns access denied message when validation fails', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'inaccessible' });

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: '1',
        statePayload: { fileList: mockFiles },
      });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toBe(onboardingCopies.urlValidationFailed());
      expect(mockTransitionExecute).not.toHaveBeenCalled();
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('returns invalid selection re-prompt for out-of-range number', async () => {
      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: '99',
        statePayload: { fileList: mockFiles },
      });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toBe(onboardingCopies.invalidSelectionRePrompt(2));
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('selects a trusted displayed position with the captured revision precondition', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const expected = {
        revision: '9',
        currentState: 'ONBOARDING_FILE',
        expiry: 'unexpired' as const,
      };
      const result = await useCase.selectDisplayedFile({
        userId: baseInput.userId,
        externalId: baseInput.externalId,
        channel: baseInput.channel,
        position: 2,
        expected,
        statePayload: {
          fileList: mockFiles.map((file) => ({
            id: file.id,
            name: file.name,
            mimeType: file.mimeType,
            modifiedAt: file.modifiedAt.toISOString(),
          })),
        },
      });

      expect(result.nextState).toBe('ONBOARDING_SHEET');
      expect(mockValidateAccess).toHaveBeenCalledWith('f2', 'decrypted-access-token', 'google');
      const transition = mockTransitionExecute.mock.calls.at(-1)?.[0];
      expect(transition).toMatchObject({ targetState: 'ONBOARDING_SHEET', expected });
      expect(transition?.payload?.selectedFileId).toBe('f2');
      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledOnce();
    });
  });

  describe('"none of these"', () => {
    it('prompts for search and sets step to searching', async () => {
      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: 'ninguno de estos',
        statePayload: { fileList: mockFiles },
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.searchByNamePrompt(),
      );
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_FILE',
        payload: { provider: 'google', step: 'searching' },
      });
      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });
  });

  describe('search by name', () => {
    it('calls searchSpreadsheets and presents results', async () => {
      mockSearch.mockResolvedValue([mockFiles[0]]);

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: 'gastos',
        statePayload: { step: 'searching' },
      });

      expect(mockSearch).toHaveBeenCalledWith('decrypted-access-token', 'google', 'gastos');
      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        expect.stringContaining('Gastos 2026'),
      );
      expect(mockTransitionExecute).toHaveBeenCalledOnce();
      const transitionCall = mockTransitionExecute.mock.calls[0]![0] as unknown as {
        payload: { fileList: unknown[] };
      };
      expect(transitionCall.payload.fileList).toHaveLength(1);
      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('returns noFilesFoundPrompt when search returns empty', async () => {
      mockSearch.mockResolvedValue([]);

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: 'gastos',
        statePayload: { step: 'searching' },
      });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toBe(onboardingCopies.noFilesFoundPrompt());
      expect(result.payload).toEqual({ provider: 'google', step: 'searching' });
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_FILE',
        payload: { provider: 'google', step: 'searching' },
      });
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('keeps search mode across repeated empty results and accepts a later link', async () => {
      mockSearch.mockResolvedValue([]);
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const first = await useCase.execute({
        ...baseInput,
        rawMessage: 'unknown',
        statePayload: { provider: 'google', step: 'searching', reauthorizationOnly: true },
      });
      const second = await useCase.execute({
        ...baseInput,
        rawMessage: 'another',
        statePayload: first.payload ?? null,
      });
      expect(mockSearch).toHaveBeenNthCalledWith(2, 'decrypted-access-token', 'google', 'another');
      expect(second.payload).toEqual({
        provider: 'google',
        step: 'searching',
        reauthorizationOnly: true,
      });
      const selected = await useCase.execute({
        ...baseInput,
        rawMessage: 'https://drive.google.com/file/d/ABC123/view',
        statePayload: second.payload ?? null,
      });
      expect(selected.nextState).toBe('ONBOARDING_SHEET');
      expect(mockSearch).toHaveBeenCalledTimes(2);
      expect(mockValidateAccess).toHaveBeenCalledWith('ABC123', 'decrypted-access-token', 'google');
    });
  });

  describe('direct URL', () => {
    it.each([
      { label: 'empty list', payload: { provider: 'google', fileList: [] } },
      { label: 'active search', payload: { provider: 'google', step: 'searching' } },
    ])('accepts a Sheets link from $label before listing or searching', async ({ payload }) => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: 'https://docs.google.com/spreadsheets/d/ABC123/edit',
        statePayload: payload,
      });
      expect(result.nextState).toBe('ONBOARDING_SHEET');
      expect(mockValidateAccess).toHaveBeenCalledWith('ABC123', 'decrypted-access-token', 'google');
      expect(mockListRecent).not.toHaveBeenCalled();
      expect(mockSearch).not.toHaveBeenCalled();
      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledOnce();
    });
    it('extracts fileId, validates access, and transitions to ONBOARDING_SHEET on success', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const url = 'https://drive.google.com/file/d/ABC123/view';
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: url,
        statePayload: { fileList: mockFiles },
      });

      expect(mockValidateAccess).toHaveBeenCalledWith('ABC123', 'decrypted-access-token', 'google');
      expect(mockSendMessage).toHaveBeenCalledWith('987654321', expect.stringContaining('ABC123'));
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_SHEET',
        payload: { selectedFileId: 'ABC123', selectedFileName: url, provider: 'google' },
      });
      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: '',
        externalId: '987654321',
        channel: 'telegram',
        statePayload: {
          selectedFileId: 'ABC123',
          selectedFileName: url,
          provider: 'google',
        },
      });
      expect(result.nextState).toBe('ONBOARDING_SHEET');
    });

    it('returns urlValidationFailed when access is denied', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'inaccessible' });

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: 'https://drive.google.com/file/d/ABC123/view',
        statePayload: { fileList: mockFiles },
      });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toBe(onboardingCopies.urlValidationFailed());
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('keeps the search flow when a linked file is inaccessible', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'inaccessible' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: 'https://docs.google.com/spreadsheets/d/ABC123/edit',
        statePayload: { provider: 'google', step: 'searching' },
      });
      expect(result.message).toBe(onboardingCopies.urlValidationFailed());
      expect(mockTransitionExecute).not.toHaveBeenCalled();
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('does not confirm a linked file when its guarded transition is stale', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      const transition = vi.fn().mockRejectedValue(new Error('stale state'));
      const useCase = new HandleSpreadsheetFileSelection(
        buildMockDeps({
          transitionState: { execute: transition } as unknown as TransitionConversationState,
        }),
      );
      await expect(
        useCase.execute({
          ...baseInput,
          rawMessage: 'https://docs.google.com/spreadsheets/d/ABC123/edit',
          statePayload: { provider: 'google', step: 'searching' },
        }),
      ).rejects.toThrow('stale state');
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.urlValidationSuccess('https://docs.google.com/spreadsheets/d/ABC123/edit'),
      );
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it.each([
      'http://docs.google.com/spreadsheets/d/ABC123/edit',
      'https://evil.example/spreadsheets/d/ABC123/edit',
      'https://docs.google.com/spreadsheets/d/ABC%2F123/edit',
    ])('rejects unsupported link %s without search or selection', async (rawMessage) => {
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const result = await useCase.execute({
        ...baseInput,
        rawMessage,
        statePayload: { provider: 'google', step: 'searching' },
      });
      expect(result.message).toBe(onboardingCopies.unsupportedFileLink());
      expect(mockSearch).not.toHaveBeenCalled();
      expect(mockValidateAccess).not.toHaveBeenCalled();
      expect(mockTransitionExecute).not.toHaveBeenCalled();
    });
  });

  describe('error paths', () => {
    it('returns reconnect message and transitions to ONBOARDING_START when token is missing', async () => {
      mockGetValidAccessToken.mockRejectedValue(
        new SpreadsheetError('No active token', { code: 'AUTH_ERROR' }),
      );

      const deps = buildMockDeps({
        transitionState: {
          execute: mockReconnectTransitionExecute,
        } as unknown as TransitionConversationState,
      });
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({ ...baseInput, statePayload: null });

      expect(result.nextState).toBe('ONBOARDING_START');
      expect(result.message).toBe(onboardingCopies.reconnectAccount());
      expect(mockReconnectTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_START',
        payload: { promptShown: true },
      });
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'TOKEN_UNAVAILABLE',
        userId: 'user-123',
        errorType: 'SpreadsheetError',
        error: 'No active token',
      });
    });

    it('continues file discovery when an expired token refreshes', async () => {
      mockGetValidAccessToken.mockResolvedValue({
        accessToken: 'refreshed-access-token',
        expiresAt: new Date(Date.now() + 3600_000),
        refreshed: true,
      });
      mockListRecent.mockResolvedValue(mockFiles);

      const deps = buildMockDeps({
        transitionState: {
          execute: mockReconnectTransitionExecute,
        } as unknown as TransitionConversationState,
      });
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({ ...baseInput, statePayload: null });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(mockListRecent).toHaveBeenCalledWith('refreshed-access-token', 'google');
      expect(mockReconnectTransitionExecute).not.toHaveBeenCalledWith(
        expect.objectContaining({ targetState: 'ONBOARDING_START' }),
      );
    });

    it('returns reconnect message and transitions to ONBOARDING_START when token is revoked', async () => {
      mockGetValidAccessToken.mockRejectedValue(
        new SpreadsheetError('Revoked token', { code: 'AUTH_ERROR' }),
      );

      const deps = buildMockDeps({
        transitionState: {
          execute: mockReconnectTransitionExecute,
        } as unknown as TransitionConversationState,
      });
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({ ...baseInput, statePayload: null });

      expect(result.nextState).toBe('ONBOARDING_START');
      expect(result.message).toBe(onboardingCopies.reconnectAccount());
      expect(mockReconnectTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_START',
        payload: { promptShown: true },
      });
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('does not restart onboarding when token refresh fails transiently', async () => {
      mockGetValidAccessToken.mockRejectedValue(
        new SpreadsheetError('OAuth provider unavailable', {
          code: 'NETWORK_ERROR',
          retryable: true,
        }),
      );

      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());

      await expect(useCase.execute({ ...baseInput, statePayload: null })).rejects.toMatchObject({
        code: 'NETWORK_ERROR',
      });
      expect(mockTransitionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
    });

    it('returns coming soon for microsoft provider', async () => {
      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: { provider: 'microsoft' },
      });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toBe(onboardingCopies.comingSoon('OneDrive'));
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });

    it('returns error message on FileDiscoveryError during listing', async () => {
      mockListRecent.mockRejectedValue(new FileDiscoveryError('network error'));

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({ ...baseInput, statePayload: null });

      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).not.toContain('network error');
      expect(result.message).toContain('cancelar');
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
    });
  });

  describe('sheet selection delegation', () => {
    it('still returns success when the delegated sheet selection fails', async () => {
      mockValidateAccess.mockResolvedValue({ kind: 'accessible' });
      mockHandleSheetSelectionExecute.mockRejectedValue(new Error('sheet discovery failed'));

      const deps = buildMockDeps();
      const useCase = new HandleSpreadsheetFileSelection(deps);
      const result = await useCase.execute({
        ...baseInput,
        rawMessage: '1',
        statePayload: { fileList: mockFiles },
      });

      expect(result.nextState).toBe('ONBOARDING_SHEET');
      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledTimes(1);
      expect(mockLoggerError).toHaveBeenCalledWith({
        endpoint: 'HandleSpreadsheetFileSelection',
        code: 'POST_SELECTION_SHEET_DISCOVERY_FAILED',
        userId: 'user-123',
        fileId: 'f1',
        errorType: 'Error',
        error: 'sheet discovery failed',
      });
    });
  });
  it.each(['1', 'https://docs.google.com/spreadsheets/d/legacy/edit'])(
    'rejects an unsupported direct or historical selection %s before any Sheets call',
    async (rawMessage) => {
      mockValidateAccess.mockResolvedValue({ kind: 'unsupported-type' });
      const useCase = new HandleSpreadsheetFileSelection(buildMockDeps());
      const result = await useCase.execute({
        ...baseInput,
        rawMessage,
        statePayload: { provider: 'google', fileList: [{ id: 'legacy', name: 'Old XLSX' }] },
      });
      expect(result.nextState).toBe('ONBOARDING_FILE');
      expect(result.message).toContain('guardalo como una planilla de Google');
      expect(result.message).toContain('cancelar');
      expect(mockTransitionExecute).not.toHaveBeenCalled();
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledOnce();
    },
  );
});
