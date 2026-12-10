// LAYER: Application / Tests
// Unit tests for HandleExpiredSessions use case.
// Mocks repository, transition use case, messaging port, and presenter.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HandleExpiredSessions } from './HandleExpiredSessions';
import { TransitionConversationState } from './TransitionConversationState';
import type {
  IConversationStateRepository,
  IUserRepository,
} from '../../../domain/ports/repositories';
import type { MessagingOutputPort } from '../../ports/output/messaging.port';
import type { ExpenseSummaryPresenter } from '../../ports/output/expense-summary.presenter';
import type { Logger } from 'pino';
import type { ConversationState } from '../../../domain/entities/ConversationState';
import type { MessagingIdentity } from '../../../domain/entities/User';
import type { IUserProcessingLock } from '../../ports/UserProcessingLock';
import { settingsCopies } from '../../copies/settings.copies';
import type { SettingsOAuthCleanup } from '../spreadsheet/SettingsOAuthCleanup';
import type { AccountExternalWorkFence } from '../../ports/AccountExternalWorkFence';
import { AccountDeletionInProgressError } from '../../ports/AccountExternalWorkFence';

const mockFindExpired = vi.fn();
const mockTransitionExecute = vi.fn();
const mockFindMessagingIdentities = vi.fn();
const mockSendMessage = vi.fn();
const mockLoggerError = vi.fn();
const mockLogger = { error: mockLoggerError } as unknown as Logger;
const mockShowTimeoutWarning = vi.fn();
const mockNotifyCancellation = vi.fn();

function buildMockConversationRepo(
  overrides: Partial<IConversationStateRepository> = {},
): IConversationStateRepository {
  return {
    findByUserId: vi.fn(),
    create: vi.fn(),
    transition: vi.fn(),
    findExpired: mockFindExpired,
    ...overrides,
  };
}

function buildMockUserRepo(overrides: Partial<IUserRepository> = {}): IUserRepository {
  return {
    findById: vi.fn(),
    findByMessagingIdentity: vi.fn(),
    createWithIdentity: vi.fn(),
    updateStatus: vi.fn(),
    updateDefaultCurrency: vi.fn(),
    findMessagingIdentitiesByUserId: mockFindMessagingIdentities,
    ...overrides,
  };
}

function buildMockTransitionState(): TransitionConversationState {
  return {
    execute: mockTransitionExecute,
    runWithState: <T>(_state: ConversationState, operation: () => Promise<T>) => operation(),
    precondition: (state: ConversationState, expiry = 'any') => ({
      revision: state.revision,
      currentState: state.currentState,
      expiry,
    }),
  } as unknown as TransitionConversationState;
}

function buildMockMessagingPort(): MessagingOutputPort {
  return { sendMessage: mockSendMessage };
}

function buildMockPresenterFactory(): (
  messaging: MessagingOutputPort,
  chatId: string,
) => ExpenseSummaryPresenter {
  return (_messaging, _chatId) => ({
    presentSummary: vi.fn(),
    showTimeoutWarning: mockShowTimeoutWarning,
    notifyCancellation: mockNotifyCancellation,
    requestHighAmountConfirmation: vi.fn(),
  });
}

function buildConversationState(overrides: Partial<ConversationState> = {}): ConversationState {
  return {
    userId: 'user-123',
    revision: '0',
    currentState: 'EXPENSE_REVIEW',
    statePayload: null,
    enteredAt: new Date('2026-01-01T00:00:00Z'),
    expiresAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function buildMessagingIdentity(overrides: Partial<MessagingIdentity> = {}): MessagingIdentity {
  return {
    id: 'identity-1',
    userId: 'user-123',
    channel: 'telegram',
    externalId: '123456789',
    linkedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function buildUseCase(
  conversationRepo: IConversationStateRepository,
  userRepo: IUserRepository,
  transitionState: TransitionConversationState,
  messagingPort: MessagingOutputPort,
  userProcessingLock?: IUserProcessingLock,
  settingsOAuthCleanup?: SettingsOAuthCleanup,
  accountDeletionGate?: { isDeleting(userId: string): Promise<boolean> },
  accountExternalWorkFence?: AccountExternalWorkFence,
) {
  return new HandleExpiredSessions(
    conversationRepo,
    userRepo,
    transitionState,
    messagingPort,
    buildMockPresenterFactory(),
    10,
    mockLogger,
    undefined,
    undefined,
    userProcessingLock,
    undefined,
    settingsOAuthCleanup,
    undefined,
    accountDeletionGate,
    accountExternalWorkFence,
  );
}

describe('HandleExpiredSessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransitionExecute.mockResolvedValue(buildConversationState({ currentState: 'IDLE' }));
    mockSendMessage.mockResolvedValue({ status: 'success' });
    mockShowTimeoutWarning.mockResolvedValue(undefined);
    mockNotifyCancellation.mockResolvedValue(undefined);
  });

  it('does not transition or notify an account whose deletion has begun', async () => {
    mockFindExpired.mockResolvedValue([buildConversationState({ userId: 'deleting-user' })]);
    const gate = { isDeleting: vi.fn().mockResolvedValue(true) };
    const useCase = buildUseCase(
      buildMockConversationRepo(),
      buildMockUserRepo(),
      buildMockTransitionState(),
      buildMockMessagingPort(),
      undefined,
      undefined,
      gate,
    );
    await useCase.execute();
    expect(gate.isDeleting).toHaveBeenCalledWith('deleting-user');
    expect(mockTransitionExecute).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('skips a session whose account-work fence rejects after the initial gate check', async () => {
    mockFindExpired.mockResolvedValue([buildConversationState({ userId: 'deleting-user' })]);
    const fence = { run: vi.fn().mockRejectedValue(new AccountDeletionInProgressError()) };
    const useCase = buildUseCase(
      buildMockConversationRepo(),
      buildMockUserRepo(),
      buildMockTransitionState(),
      buildMockMessagingPort(),
      undefined,
      undefined,
      { isDeleting: vi.fn().mockResolvedValue(false) },
      fence,
    );

    await expect(useCase.execute()).resolves.toBeUndefined();
    expect(fence.run).toHaveBeenCalledWith('deleting-user', expect.any(Function));
    expect(mockTransitionExecute).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it('sends a one-time reminder and extends the review state when reminderSent is false', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();

    mockFindExpired.mockResolvedValue([
      buildConversationState({
        userId: 'user-1',
        currentState: 'EXPENSE_REVIEW',
        statePayload: { reminderSent: false },
      }),
    ]);
    mockFindMessagingIdentities.mockResolvedValue([buildMessagingIdentity({ userId: 'user-1' })]);

    const beforeExecute = Date.now();
    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(mockTransitionExecute).toHaveBeenCalledTimes(1);
    const transitionCall = mockTransitionExecute.mock.calls[0]![0] as {
      userId: string;
      targetState: string;
      payload: Record<string, unknown> | null;
      expiresAt: Date;
    };
    expect(transitionCall.userId).toBe('user-1');
    expect(transitionCall.targetState).toBe('EXPENSE_REVIEW');
    expect(transitionCall.payload).toEqual({ reminderSent: true });
    expect(transitionCall.expiresAt.getTime()).toBeGreaterThanOrEqual(
      beforeExecute + 10 * 60 * 1000,
    );

    expect(mockShowTimeoutWarning).toHaveBeenCalledTimes(1);
    expect(mockNotifyCancellation).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('cancels the review and notifies the user when reminderSent is true', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();

    mockFindExpired.mockResolvedValue([
      buildConversationState({
        userId: 'user-1',
        currentState: 'EXPENSE_REVIEW',
        statePayload: { reminderSent: true },
      }),
    ]);
    mockFindMessagingIdentities.mockResolvedValue([buildMessagingIdentity({ userId: 'user-1' })]);

    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(mockTransitionExecute).toHaveBeenCalledTimes(1);
    expect(mockTransitionExecute).toHaveBeenCalledWith({
      userId: 'user-1',
      targetState: 'IDLE',
      payload: null,
      expiresAt: null,
      expected: { revision: '0', currentState: 'EXPENSE_REVIEW', expiry: 'expired' },
    });

    expect(mockNotifyCancellation).toHaveBeenCalledTimes(1);
    expect(mockShowTimeoutWarning).not.toHaveBeenCalled();
  });

  it('expires an undo confirmation safely to IDLE and sends the generic timeout message', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();

    mockFindExpired.mockResolvedValue([
      buildConversationState({ userId: 'user-1', currentState: 'EXPENSE_UNDO_CONFIRMING' }),
    ]);
    mockFindMessagingIdentities.mockResolvedValue([buildMessagingIdentity({ userId: 'user-1' })]);

    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(mockTransitionExecute).toHaveBeenCalledTimes(1);
    expect(mockTransitionExecute).toHaveBeenCalledWith({
      userId: 'user-1',
      targetState: 'IDLE',
      payload: null,
      expiresAt: null,
      expected: { revision: '0', currentState: 'EXPENSE_UNDO_CONFIRMING', expiry: 'expired' },
    });

    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    expect(mockSendMessage).toHaveBeenCalledWith(
      '123456789',
      'Tu sesion expiro. Queres continuar o empezar de nuevo?',
    );
    expect(mockShowTimeoutWarning).not.toHaveBeenCalled();
    expect(mockNotifyCancellation).not.toHaveBeenCalled();
  });

  it('expires the owned settings flow and sends settings guidance', async () => {
    const state = buildConversationState({
      currentState: 'SETTINGS_MENU',
      revision: '4',
      statePayload: { flowId: 'flow-1' },
    });
    mockFindExpired.mockResolvedValue([state]);
    mockFindMessagingIdentities.mockResolvedValue([buildMessagingIdentity()]);
    await buildUseCase(
      buildMockConversationRepo(),
      buildMockUserRepo(),
      buildMockTransitionState(),
      buildMockMessagingPort(),
    ).execute();
    expect(mockTransitionExecute).toHaveBeenCalledWith({
      userId: 'user-123',
      targetState: 'IDLE',
      payload: null,
      expiresAt: null,
      expected: { revision: '4', currentState: 'SETTINGS_MENU', expiry: 'expired' },
    });
    expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsCopies.expired());
  });

  it('cleans up the settings OAuth nonce only after the guarded expiry transition', async () => {
    const state = buildConversationState({
      currentState: 'SETTINGS_OAUTH',
      revision: '9',
      statePayload: {
        origin: 'settings',
        flowId: 'flow-1',
        provider: 'google',
        sourceConfigId: 'config-1',
        fileId: 'file-1',
        sheetName: 'Gastos',
        state: 'nonce-1',
        reminderJobId: 'job-1',
      },
    });
    mockFindExpired.mockResolvedValue([state]);
    mockFindMessagingIdentities.mockResolvedValue([buildMessagingIdentity()]);
    const cleanup = vi.fn();
    const useCase = buildUseCase(
      buildMockConversationRepo(),
      buildMockUserRepo(),
      buildMockTransitionState(),
      buildMockMessagingPort(),
      undefined,
      { execute: cleanup } as unknown as SettingsOAuthCleanup,
    );
    await useCase.execute();
    expect(mockTransitionExecute).toHaveBeenCalledWith(
      expect.objectContaining({
        targetState: 'IDLE',
        expected: { revision: '9', currentState: 'SETTINGS_OAUTH', expiry: 'expired' },
      }),
    );
    expect(cleanup).toHaveBeenCalledWith(state.statePayload);
    expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsCopies.expired());
  });

  it('expires onboarding through the real transition validator and clears session data', async () => {
    let persistedState = buildConversationState({
      userId: 'user-1',
      currentState: 'ONBOARDING_MAPPING',
      statePayload: { mapping: { amount: 'B' } },
      expiresAt: new Date('2026-01-01T00:00:00Z'),
    });
    const repositoryTransition: IConversationStateRepository['transition'] = vi.fn(
      (input: Parameters<IConversationStateRepository['transition']>[0]) => {
        persistedState = {
          ...persistedState,
          revision: (BigInt(persistedState.revision) + 1n).toString(),
          userId: input.userId,
          currentState: input.nextState,
          statePayload: input.payload,
          expiresAt: input.expiresAt,
        };
        return Promise.resolve({ status: 'updated' as const, state: persistedState });
      },
    );
    const conversationRepo = buildMockConversationRepo({
      findByUserId: vi.fn(() => Promise.resolve(persistedState)),
      transition: repositoryTransition,
    });
    const userRepo = buildMockUserRepo();
    const messagingPort = buildMockMessagingPort();
    const transitionState = new TransitionConversationState(conversationRepo);

    mockFindExpired.mockResolvedValue([persistedState]);
    mockFindMessagingIdentities.mockResolvedValue([buildMessagingIdentity({ userId: 'user-1' })]);

    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(repositoryTransition).toHaveBeenCalledWith({
      userId: 'user-1',
      expected: { revision: '0', currentState: 'ONBOARDING_MAPPING', expiry: 'expired' },
      nextState: 'IDLE',
      payload: null,
      expiresAt: null,
    });
    expect(persistedState).toEqual(
      expect.objectContaining({
        currentState: 'IDLE',
        statePayload: null,
        expiresAt: null,
      }),
    );
    expect(mockSendMessage).toHaveBeenCalledWith(
      '123456789',
      'Tu sesion expiro. Queres continuar o empezar de nuevo?',
    );
    expect(mockLoggerError).not.toHaveBeenCalled();
  });

  it('does nothing when no expired states exist', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();

    mockFindExpired.mockResolvedValue([]);

    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(mockTransitionExecute).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
    expect(mockShowTimeoutWarning).not.toHaveBeenCalled();
    expect(mockNotifyCancellation).not.toHaveBeenCalled();
  });

  it('continues processing remaining users when one transition fails', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();

    mockFindExpired.mockResolvedValue([
      buildConversationState({ userId: 'user-1', currentState: 'EXPENSE_REVIEW' }),
      buildConversationState({ userId: 'user-2', currentState: 'EXPENSE_REVIEW' }),
    ]);

    mockTransitionExecute
      .mockRejectedValueOnce(new Error('Transition failed'))
      .mockResolvedValueOnce(buildConversationState({ userId: 'user-2', currentState: 'IDLE' }));

    mockFindMessagingIdentities.mockResolvedValue([
      buildMessagingIdentity({ userId: 'user-2', externalId: '987654321' }),
    ]);

    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(mockTransitionExecute).toHaveBeenCalledTimes(2);

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        msg: 'Failed to process expired session',
        userId: 'user-1',
        error: 'Transition failed',
      }),
    );
  });

  it('does not send stale timeout reminder or cancellation copy when the CAS loses', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();
    mockFindExpired.mockResolvedValue([
      buildConversationState({
        userId: 'user-1',
        statePayload: { reminderSent: false },
      }),
    ]);
    mockTransitionExecute.mockRejectedValueOnce(new Error('stale state'));

    await buildUseCase(conversationRepo, userRepo, transitionState, messagingPort).execute();

    expect(mockShowTimeoutWarning).not.toHaveBeenCalled();
    expect(mockNotifyCancellation).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('logs release failure and continues processing the remaining expired users', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();
    const release = vi
      .fn()
      .mockRejectedValueOnce(new Error('Redis unavailable'))
      .mockResolvedValueOnce(undefined);
    const lock = {
      isOwned: vi.fn().mockResolvedValue(true),
      acquire: vi.fn().mockResolvedValueOnce('token-1').mockResolvedValueOnce('token-2'),
      renew: vi.fn().mockResolvedValue(true),
      release,
    } as IUserProcessingLock;
    mockFindExpired.mockResolvedValue([
      buildConversationState({ userId: 'user-1', currentState: 'ONBOARDING_MAPPING' }),
      buildConversationState({ userId: 'user-2', currentState: 'ONBOARDING_MAPPING' }),
    ]);
    mockFindMessagingIdentities.mockResolvedValue([]);

    await buildUseCase(conversationRepo, userRepo, transitionState, messagingPort, lock).execute();

    expect(mockTransitionExecute).toHaveBeenCalledTimes(2);
    expect(release).toHaveBeenCalledTimes(2);
    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: 'HandleExpiredSessions',
        code: 'LOCK_RELEASE_FAILED',
        userId: 'user-1',
      }),
    );
  });

  it('continues sending reminders to remaining identities when one send fails', async () => {
    const conversationRepo = buildMockConversationRepo();
    const userRepo = buildMockUserRepo();
    const transitionState = buildMockTransitionState();
    const messagingPort = buildMockMessagingPort();

    mockFindExpired.mockResolvedValue([
      buildConversationState({
        userId: 'user-1',
        currentState: 'EXPENSE_REVIEW',
        statePayload: { reminderSent: false },
      }),
    ]);
    mockFindMessagingIdentities.mockResolvedValue([
      buildMessagingIdentity({ userId: 'user-1', externalId: '111' }),
      buildMessagingIdentity({ userId: 'user-1', externalId: '222', channel: 'whatsapp' }),
    ]);

    mockShowTimeoutWarning
      .mockRejectedValueOnce(new Error('Send failed'))
      .mockResolvedValueOnce(undefined);

    const useCase = buildUseCase(conversationRepo, userRepo, transitionState, messagingPort);
    await useCase.execute();

    expect(mockShowTimeoutWarning).toHaveBeenCalledTimes(2);

    expect(mockLoggerError).toHaveBeenCalledWith(
      expect.objectContaining({
        msg: 'Failed to send review timeout reminder',
        userId: 'user-1',
        channel: 'telegram',
        externalId: '111',
        error: 'Send failed',
      }),
    );
  });
});
