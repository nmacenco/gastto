import {
  encodeRetryControlCallback,
  encodeUndoConfirmationCallback,
  encodeUndoImmediateCallback,
} from '../../domain/value-objects/financial-control-callback';
import { settingsControlCopies } from '../../application/services/settings-interactions';
import { onboardingBindingHash } from '../../application/services/onboarding-presentation';
import { reviewControlsGuidance } from '../../application/services/expense-review-controls';
import { GetContextualHelp } from '../../application/use-cases/conversation/GetContextualHelp';
import { GetSpreadsheetSettings } from '../../application/use-cases/spreadsheet/GetSpreadsheetSettings';
import { ObserveSemanticRouting } from '../../application/services/semantic-router/ObserveSemanticRouting';
import { ProjectSemanticRouterInput } from '../../application/services/semantic-router/ProjectSemanticRouterInput';
import { ValidateConversationSnapshot } from '../../application/services/semantic-router/ValidateConversationSnapshot';
import { Sha256SemanticRoutingPolicy } from '../../application/services/semantic-router/runtime-policy';
import { CurrentDeterministicRoutingPolicy } from '../../application/services/semantic-router/deterministic-routing';
import { ClassifyFreeTextExpenseIntent } from '../../application/use-cases/conversation/ClassifyFreeTextExpenseIntent';
import { buildHelpConversation, buildHelpConfig } from '../../__tests__/factories/contextual-help';
import { buildProposedRouterResult } from '../../__tests__/factories/semantic-router';
import { RecoveredExpenseExtractionError } from '../../application/use-cases/expense/RecoverExpenseExtraction';
import { StaleConversationStateError } from '../../domain/errors/StaleConversationStateError';
import { ExpenseDateInvalidError } from '../../application/services/ExpenseDateInvalidError';
import {
  buildConfirmedMappings,
  buildPresentedCategoryPayload,
} from '../../__tests__/factories/onboarding';
import { CancelConversationFlow } from '../../application/use-cases/conversation/CancelConversationFlow';
import { GetConversationState } from '../../application/use-cases/conversation/GetConversationState';
import type { IConversationStateRepository } from '../../domain/ports/repositories';
// LAYER: Interfaces / Tests
// Contract tests for the message worker (process-message queue).
// Mocks bullmq.Worker so no real Redis is needed.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processMessageJob, createMessageWorker, type MessageWorkerDeps } from './message.worker';
import { Worker, type Job } from 'bullmq';
import type { ProcessMessageJobData } from '../../application/ports/ProcessMessageJob';
import { FSM_STATES, type ConversationState } from '../../domain/entities/ConversationState';
import type { InitiateCloudConnection } from '../../application/use-cases/spreadsheet/InitiateCloudConnection';
import type { CancelCloudConnection } from '../../application/use-cases/spreadsheet/CancelCloudConnection';
import type { HandleSpreadsheetFileSelection } from '../../application/use-cases/spreadsheet/HandleSpreadsheetFileSelection';
import type { HandleSheetSelection } from '../../application/use-cases/spreadsheet/HandleSheetSelection';
import type { ValidateSpreadsheetAccess } from '../../application/use-cases/spreadsheet/ValidateSpreadsheetAccess';
import type { InferColumnMapping } from '../../application/use-cases/spreadsheet/InferColumnMapping';
import type { ConfirmColumnMapping } from '../../application/use-cases/spreadsheet/ConfirmColumnMapping';
import type { CorrectColumnMapping } from '../../application/use-cases/spreadsheet/CorrectColumnMapping';
import {
  DetectCategories,
  type DetectCategoriesDeps,
} from '../../application/use-cases/spreadsheet/DetectCategories';
import {
  ConfirmCategories,
  type ConfirmCategoriesDeps,
} from '../../application/use-cases/spreadsheet/ConfirmCategories';
import type { ModifyCategoryVocabulary } from '../../application/use-cases/spreadsheet/ModifyCategoryVocabulary';
import type { RetryExpenseSaveUseCase } from '../../application/use-cases/expense/RetryExpenseSaveUseCase';
import type { StartSpreadsheetReconfigurationUseCase } from '../../application/use-cases/spreadsheet/StartSpreadsheetReconfigurationUseCase';
import type { StartSettingsReauthorization } from '../../application/use-cases/spreadsheet/StartSettingsReauthorization';
import type { SettingsOAuthCleanup } from '../../application/use-cases/spreadsheet/SettingsOAuthCleanup';
import { UserAlreadyProcessingError } from '../../domain/errors/UserAlreadyProcessingError';
import { InvalidJobPayloadError } from '../../application/ports/InvalidJobPayloadError';
import { expenseCopies, recoveryGuidance } from '../../application/copies/expense.copies';
import { onboardingCopies } from '../../application/copies/onboarding.copies';
import { settingsCopies } from '../../application/copies/settings.copies';
import { accountDeletionCopies } from '../../application/use-cases/user/RequestAccountDeletion';
import { GenerateExpenseSummaryUseCase } from '../../application/use-cases/expense/GenerateExpenseSummaryUseCase';
import type { ResolveExpenseSummaryActionInput } from '../../application/use-cases/expense/ResolveExpenseSummaryActionUseCase';
import { SpreadsheetCategoryReader } from '../../infrastructure/adapters/sheets/SpreadsheetCategoryReader';
import type { SpreadsheetPort } from '../../domain/ports/services';
import { CategoryVocabulary } from '../../domain/entities/CategoryVocabulary';
import { CompleteExpenseClarification } from '../../application/use-cases/expense/CompleteExpenseClarification';
import { PresentUndoConfirmation } from '../../application/use-cases/expense/PresentUndoConfirmation';
import { TransitionConversationState } from '../../application/use-cases/conversation/TransitionConversationState';
import { SpreadsheetError } from '../../domain/errors/SpreadsheetError';
import { accessCopies } from '../../application/copies/access.copies';

const mockSendMessage = vi.fn().mockResolvedValue({ status: 'success' });
const mockNotifyContention = vi.fn().mockResolvedValue(undefined);
const mockGetConversationStateExecute = vi.fn();
const mockLoggerError = vi.fn();
const mockLoggerInfo = vi.fn();
const mockTransitionStateExecute = vi.fn<TransitionConversationState['execute']>();
const mockRecoverCorruptedStateExecute = vi.fn();
const mockUserRepoFindById = vi.fn();
const mockUserRepoFindByMessagingIdentity = vi.fn();
const mockRegisterExpenseInterpret = vi.fn();
const mockQueuePendingExpenseExecute = vi.fn();
const mockClassifyFreeTextExpenseIntentExecute = vi.fn();
const mockInitiateCloudConnectionExecute = vi.fn();
const mockCancelCloudConnectionExecute = vi.fn();
const mockCancelConversationFlowExecute = vi.fn();
const mockSpreadsheetConfigFindByUserId = vi.fn();
const mockHandleSpreadsheetFileSelectionExecute = vi.fn();
const mockHandleSheetSelectionExecute = vi.fn();
const mockValidateSpreadsheetAccessExecute = vi.fn();
const mockInferColumnMappingExecute = vi.fn();
const mockConfirmColumnMappingExecute = vi.fn();
const mockCorrectColumnMappingExecute = vi.fn();
const mockDetectCategoriesExecute = vi.fn<DetectCategories['execute']>();
const mockConfirmCategoriesExecute = vi.fn();
const mockModifyCategoryVocabularyExecute = vi.fn();
const mockLoadCorrectionState = vi.fn();
const mockSaveCorrectionState = vi.fn();
const mockAcquireLock = vi.fn();
const mockReleaseLock = vi.fn();
const LOCK_TOKEN_A = 'lock-token-a';
const LOCK_TOKEN_B = 'lock-token-b';
const mockClearCorrectionState = vi.fn();
const mockUserProfileGetDefaultCurrency = vi.fn();
const mockFindRecentCurrenciesByUserId = vi.fn();
const mockResolveExpenseSummaryActionExecute = vi.fn();
const mockResolveExpenseReviewReplyExecute = vi.fn();
const mockCorrectExpenseExecute = vi.fn();
const mockCancelExpenseRegistrationExecute = vi.fn();
const mockUndoLastExpenseExecute = vi.fn();
const mockRetryExpenseSaveExecute = vi.fn();
const mockStartSpreadsheetReconfigurationExecute = vi.fn();
const mockStartSettingsReauthorizationExecute = vi.fn();
const mockObserveSemanticRoutingExecute = vi.fn();
const mockDispatchExpenseSemanticActionExecute = vi.fn();
const mockDispatchControlSemanticActionExecute = vi.fn();
const mockDispatchOptionSelectionExecute = vi.fn();
const mockRecordOptionDispatch = vi.fn();
const mockRecordControlDispatch = vi.fn();
const mockSendGuidanceExecute = vi.fn();
const mockDeterministicRoutingDecide = vi.fn();

vi.mock('bullmq', () => ({
  Worker: vi.fn().mockImplementation(function () {
    const events: Record<string, Array<(...args: unknown[]) => void>> = {};
    return {
      opts: { concurrency: 2 },
      on: vi.fn().mockImplementation((event: string, handler: (...args: unknown[]) => void) => {
        if (!events[event]) events[event] = [];
        events[event].push(handler);
      }),
      emit: vi.fn().mockImplementation((event: string, ...args: unknown[]) => {
        (events[event] ?? []).forEach((handler) => handler(...args));
      }),
    };
  }),
}));

function buildMockDeps(): MessageWorkerDeps {
  const transitionState = {
    execute: mockTransitionStateExecute,
    runWithState: <T>(_state: ConversationState, operation: () => Promise<T>) => operation(),
    runForUser: <T>(_userId: string, operation: () => Promise<T>) => operation(),
    currentState: vi.fn().mockReturnValue(buildConversationState()),
    assertExecutionIsValid: vi.fn(),
    assertExecutionIsCurrent: vi.fn().mockResolvedValue(undefined),
    precondition: (state: ConversationState, expiry: 'unexpired' | 'expired' | 'any') => ({
      revision: state.revision,
      currentState: state.currentState,
      expiry,
    }),
  } as unknown as MessageWorkerDeps['transitionState'];
  const messagingPort = { sendMessage: mockSendMessage };
  return {
    redis: {} as unknown as MessageWorkerDeps['redis'],
    logger: {
      error: mockLoggerError,
      info: mockLoggerInfo,
    } as unknown as MessageWorkerDeps['logger'],
    userProcessingLock: {
      isOwned: vi.fn().mockResolvedValue(true),
      acquire: mockAcquireLock,
      renew: vi.fn().mockResolvedValue(true),
      release: mockReleaseLock,
    },
    registerExpense: {
      interpret: mockRegisterExpenseInterpret,
    } as unknown as MessageWorkerDeps['registerExpense'],
    queuePendingExpense: {
      execute: mockQueuePendingExpenseExecute,
    } as unknown as MessageWorkerDeps['queuePendingExpense'],
    classifyFreeTextExpenseIntent: {
      execute: mockClassifyFreeTextExpenseIntentExecute,
    },
    deterministicRoutingPolicy: {
      decide: mockDeterministicRoutingDecide,
    },
    observeSemanticRouting: {
      execute: mockObserveSemanticRoutingExecute,
      recordOptionDispatch: mockRecordOptionDispatch,
      recordControlDispatch: mockRecordControlDispatch,
    } as unknown as MessageWorkerDeps['observeSemanticRouting'],
    dispatchExpenseSemanticAction: {
      execute: mockDispatchExpenseSemanticActionExecute,
    } as unknown as MessageWorkerDeps['dispatchExpenseSemanticAction'],
    dispatchControlSemanticAction: {
      execute: mockDispatchControlSemanticActionExecute,
    } as unknown as NonNullable<MessageWorkerDeps['dispatchControlSemanticAction']>,
    dispatchOptionSelection: {
      execute: mockDispatchOptionSelectionExecute,
    } as unknown as NonNullable<MessageWorkerDeps['dispatchOptionSelection']>,
    completeExpenseClarification: new CompleteExpenseClarification({
      interpret: mockRegisterExpenseInterpret,
    }),
    sendGuidance: {
      execute: mockSendGuidanceExecute,
    } as unknown as MessageWorkerDeps['sendGuidance'],
    correctExpense: {
      execute: mockCorrectExpenseExecute,
    } as unknown as MessageWorkerDeps['correctExpense'],
    generateExpenseSummary: new GenerateExpenseSummaryUseCase(
      {
        findAverageAmountByUserId: vi.fn().mockResolvedValue(null),
      },
      10,
    ),
    resolveExpenseSummaryAction: {
      execute: mockResolveExpenseSummaryActionExecute,
    } as unknown as MessageWorkerDeps['resolveExpenseSummaryAction'],
    cancelExpenseRegistration: {
      execute: mockCancelExpenseRegistrationExecute,
    } as unknown as MessageWorkerDeps['cancelExpenseRegistration'],
    cancelConversationFlow: {
      execute: mockCancelConversationFlowExecute,
    } as unknown as MessageWorkerDeps['cancelConversationFlow'],
    spreadsheetConfigRepository: {
      findByUserId: mockSpreadsheetConfigFindByUserId,
    } as unknown as MessageWorkerDeps['spreadsheetConfigRepository'],
    resolveExpenseReviewReply: {
      execute: mockResolveExpenseReviewReplyExecute,
    } as unknown as MessageWorkerDeps['resolveExpenseReviewReply'],
    undoLastExpense: {
      execute: mockUndoLastExpenseExecute,
    } as unknown as MessageWorkerDeps['undoLastExpense'],
    presentUndoConfirmation: new PresentUndoConfirmation({ transitionState, messagingPort }),
    retryExpenseSave: {
      execute: mockRetryExpenseSaveExecute,
    } as unknown as RetryExpenseSaveUseCase,
    getConversationState: {
      execute: mockGetConversationStateExecute,
    } as unknown as MessageWorkerDeps['getConversationState'],
    transitionState,
    recoverCorruptedState: {
      execute: mockRecoverCorruptedStateExecute,
    } as unknown as MessageWorkerDeps['recoverCorruptedState'],
    userRepo: {
      findById: mockUserRepoFindById,
      findByMessagingIdentity: mockUserRepoFindByMessagingIdentity,
    } as unknown as MessageWorkerDeps['userRepo'],
    messagingAdapters: {
      telegram: { sendMessage: mockSendMessage },
      whatsapp: { sendMessage: mockSendMessage },
    },
    notifyMessageProcessingContention: {
      execute: mockNotifyContention,
    } as unknown as MessageWorkerDeps['notifyMessageProcessingContention'],
    expenseSummaryPresenterFactory: (messaging, chatId) => ({
      presentSummary: async (summary) => {
        const categoryMarker =
          summary.categoryStatus === 'ambiguous'
            ? ' (¿correcto?)'
            : summary.categoryStatus === 'fallback'
              ? ' (sugerida)'
              : '';
        const subcategoryMarker =
          summary.subcategoryStatus === 'fallback'
            ? ' (sugerida)'
            : summary.subcategoryStatus === 'ambiguous' ||
                (summary.subcategoryStatus === 'confirmed' &&
                  summary.subcategoryConfidence === 'baja')
              ? ' (¿correcto?)'
              : '';
        const subcategoryLine = summary.subcategoryEnabled
          ? `• Subcategoría: ${summary.subcategory || '❓ Sin subcategoría'}${subcategoryMarker}`
          : '';
        const text = [
          summary.isHighAmount ? '⚠️ *Monto inusualmente alto*' : '',
          '📋 *Resumen del gasto:*',
          `• Concepto: ${summary.concept.slice(0, 80)}`,
          `• Monto: ${summary.amount} ${summary.currency}`,
          `• Categoría: ${summary.category || '❓ Sin categoría'}${categoryMarker}`,
          subcategoryLine,
          `• Fecha: ${summary.date}`,
          '',
          '¿Confirmamos?',
        ]
          .filter(Boolean)
          .join('\n');
        return messaging.sendMessage(chatId, text);
      },
      showTimeoutWarning: async () => {
        await messaging.sendMessage(chatId, 'timeout warning');
      },
      notifyCancellation: async () => {
        await messaging.sendMessage(chatId, 'cancelled');
      },
      requestHighAmountConfirmation: async (summary) => {
        return messaging.sendMessage(chatId, `high amount ${summary.amount}`);
      },
    }),
    userProfilePort: {
      getDefaultCurrency: mockUserProfileGetDefaultCurrency,
    },
    expenseRecordRepo: {
      create: vi.fn(),
      findLatestByUserId: vi.fn(),
      findRecentCurrenciesByUserId: mockFindRecentCurrenciesByUserId,
      findAverageAmountByUserId: vi.fn().mockResolvedValue(null),
      softDelete: vi.fn(),
      softDeleteWithAudit: vi.fn(),
    },
    mappingCorrectionStateRepository: {
      load: mockLoadCorrectionState,
      save: mockSaveCorrectionState,
      clear: mockClearCorrectionState,
    },
    initiateCloudConnection: {
      execute: mockInitiateCloudConnectionExecute,
    } as unknown as InitiateCloudConnection,
    cancelCloudConnection: {
      execute: mockCancelCloudConnectionExecute,
    } as unknown as CancelCloudConnection,
    handleSpreadsheetFileSelection: {
      execute: mockHandleSpreadsheetFileSelectionExecute,
    } as unknown as HandleSpreadsheetFileSelection,
    handleSheetSelection: {
      execute: mockHandleSheetSelectionExecute,
    } as unknown as HandleSheetSelection,
    validateSpreadsheetAccess: {
      execute: mockValidateSpreadsheetAccessExecute,
    } as unknown as ValidateSpreadsheetAccess,
    inferColumnMapping: {
      execute: mockInferColumnMappingExecute,
    } as unknown as InferColumnMapping,
    confirmColumnMapping: {
      execute: mockConfirmColumnMappingExecute,
    } as unknown as ConfirmColumnMapping,
    correctColumnMapping: {
      execute: mockCorrectColumnMappingExecute,
    } as unknown as CorrectColumnMapping,
    detectCategories: {
      execute: mockDetectCategoriesExecute,
    } as unknown as DetectCategories,
    confirmCategories: {
      execute: mockConfirmCategoriesExecute,
    } as unknown as ConfirmCategories,
    modifyCategoryVocabulary: {
      execute: mockModifyCategoryVocabularyExecute,
    } as unknown as ModifyCategoryVocabulary,
    startSpreadsheetReconfiguration: {
      execute: mockStartSpreadsheetReconfigurationExecute,
    } as unknown as StartSpreadsheetReconfigurationUseCase,
    startSettingsReauthorization: {
      execute: mockStartSettingsReauthorizationExecute,
    } as unknown as StartSettingsReauthorization,
  };
}

function buildJob(data: ProcessMessageJobData): Job<ProcessMessageJobData> {
  return { data } as Job<ProcessMessageJobData>;
}

function buildConversationState(overrides: Partial<ConversationState> = {}): ConversationState {
  return {
    userId: 'user-123',
    revision: '0',
    currentState: 'IDLE',
    statePayload: null,
    enteredAt: new Date('2026-01-01T00:00:00Z'),
    expiresAt: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

function buildClarificationStatePayload(
  missingField: 'monto' | 'moneda',
  rawMessage: string,
): Record<string, unknown> {
  return {
    _type: 'ExpenseClarificationState',
    missingField,
    rawMessage,
    partialExtracted: {
      monto: missingField === 'monto' ? null : 850,
      moneda: missingField === 'moneda' ? null : 'ARS',
      categoriaRaw: 'café',
      subcategoriaRaw: null,
      fechaRaw: '2026-07-25',
      medioPago: null,
      confianzaCategoria: 'alta',
      confianzaSubcategoria: 'nula',
    },
  };
}

const EXPENSE_ID = '6f1d2a3e-4b5c-4d6e-8f70-123456789abc';
const PRESENTED_BINDING = {
  operationId: 'abcdefghijklmnopqrstuv',
  revision: 1,
  presentedAt: '2026-09-12T10:00:00.000Z',
};

function immediateUndoJob() {
  return {
    rawMessage: '',
    callbackData: { financialControl: encodeUndoImmediateCallback(EXPENSE_ID) },
  };
}

function undoConfirmJob(binding: { operationId: string; revision: number }) {
  return {
    rawMessage: '',
    callbackData: {
      financialControl: encodeUndoConfirmationCallback(
        'confirm',
        binding.operationId,
        binding.revision,
      ),
    },
  };
}

function presentedUndoState() {
  return buildConversationState({
    currentState: 'EXPENSE_UNDO_CONFIRMING',
    statePayload: { pendingExpenseId: 'expense-1', actionBinding: PRESENTED_BINDING },
    expiresAt: new Date(Date.now() + 60_000),
  });
}

const baseJobData: ProcessMessageJobData = {
  userId: 'user-123',
  rawMessage: 'Cafe 850',
  channel: 'telegram',
  externalId: '123456789',
  externalMessageId: 'msg-42',
  receivedAt: new Date().toISOString(),
};

describe('processMessageJob', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransitionStateExecute.mockImplementation((input) =>
      Promise.resolve({
        status: 'updated',
        state: buildConversationState({
          revision: '1',
          currentState: input.targetState,
          statePayload: input.payload ?? null,
          expiresAt: input.expiresAt ?? null,
        }),
      }),
    );
    mockAcquireLock.mockResolvedValue(LOCK_TOKEN_A);
    mockUserRepoFindByMessagingIdentity.mockResolvedValue({ userId: 'user-123' });
    mockResolveExpenseReviewReplyExecute.mockResolvedValue({
      status: 'action_handled',
      action: 'confirm',
    });
    mockClassifyFreeTextExpenseIntentExecute.mockReturnValue({ kind: 'non-financial' });
    mockQueuePendingExpenseExecute.mockResolvedValue({ status: 'queued', pendingCount: 1 });
    mockUserProfileGetDefaultCurrency.mockResolvedValue(null);
    mockFindRecentCurrenciesByUserId.mockResolvedValue([]);
    mockResolveExpenseSummaryActionExecute.mockImplementation(
      async (input: ResolveExpenseSummaryActionInput) => {
        if (input.action === 'confirm') {
          await mockSendMessage(input.chatId, expenseCopies.saving());
        } else if (input.action === 'cancel') {
          await mockTransitionStateExecute({ userId: input.userId, targetState: 'IDLE' });
          await mockSendMessage(input.chatId, expenseCopies.cancelled());
        }
      },
    );
    mockCorrectExpenseExecute.mockResolvedValue({ status: 'not_interpretable' });
    mockCancelExpenseRegistrationExecute.mockResolvedValue({ status: 'cancelled' });
    mockCancelConversationFlowExecute.mockResolvedValue({ status: 'cancelled' });
    mockSpreadsheetConfigFindByUserId.mockResolvedValue({ categoriesConfirmedAt: new Date() });
    mockUndoLastExpenseExecute.mockResolvedValue({
      status: 'deleted',
      expense: {
        id: 'expense-1',
        concepto: 'Café',
        monto: 4.5,
        moneda: 'EUR',
        savedAt: new Date(),
      },
    });
    mockRetryExpenseSaveExecute.mockResolvedValue({ status: 'handled' });
    mockObserveSemanticRoutingExecute.mockResolvedValue({
      status: 'deterministic',
      reason: 'state_off',
    });
    mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
      status: 'clarification_required',
      reason: 'unsupported_action',
    });
    mockDispatchControlSemanticActionExecute.mockResolvedValue({ status: 'cancelled' });
    mockDispatchOptionSelectionExecute.mockResolvedValue({ status: 'selected', target: 'file' });
    mockSendGuidanceExecute.mockResolvedValue(undefined);
    mockDeterministicRoutingDecide.mockReturnValue({ kind: 'fsm_handler' });
  });

  describe('contextual help through the existing semantic turn', () => {
    function helpWorker(review = false, mode: 'off' | 'shadow' | 'enabled' = 'enabled') {
      const deps = buildMockDeps();
      const state = { ...buildHelpConversation(review), userId: baseJobData.userId };
      const config = { ...buildHelpConfig(), userId: baseJobData.userId };
      mockGetConversationStateExecute.mockResolvedValue(state);
      mockSpreadsheetConfigFindByUserId.mockResolvedValue(config);
      const repository = {
        findByUserId: vi.fn().mockResolvedValue(state),
      } as unknown as IConversationStateRepository;
      const snapshotValidator = new ValidateConversationSnapshot(repository);
      const tokenRepository = { findByUserAndProvider: vi.fn().mockResolvedValue(null) };
      const settings = new GetSpreadsheetSettings(
        tokenRepository as never,
        deps.spreadsheetConfigRepository,
      );
      deps.getContextualHelp = new GetContextualHelp({
        users: deps.userRepo,
        configs: deps.spreadsheetConfigRepository,
        settings,
        snapshotValidator,
        capabilities: {
          googleSettings: true,
          catalogs: true,
          emailReplacement: true,
          accountDeletion: false,
          accessApproval: true,
        },
        logger: deps.logger,
      });
      const decide = vi
        .fn()
        .mockResolvedValue(
          buildProposedRouterResult({ action: 'request_contextual_help', topic: 'change_sheet' }),
        );
      const record = vi.fn();
      deps.observeSemanticRouting = new ObserveSemanticRouting({
        policy: new Sha256SemanticRoutingPolicy({
          stateModes: { IDLE: mode, EXPENSE_REVIEW: mode },
          cohortPercent: 100,
          shadowSamplePercent: 100,
          cohortSeed: 'help-test',
        }),
        projector: new ProjectSemanticRouterInput(),
        router: { decide },
        snapshotValidator,
        telemetry: { record },
      });
      deps.deterministicRoutingPolicy = new CurrentDeterministicRoutingPolicy(
        new ClassifyFreeTextExpenseIntent(),
      );
      return { deps, state, config, decide, record, tokenRepository };
    }

    it.each([false, true])(
      'answers before OAuth with no draft or configuration mutation (review=%s)',
      async (review) => {
        const h = helpWorker(review);
        const before = structuredClone(h.state);
        h.config.categoriesConfirmedAt = null;
        h.deps.accessRequests = {
          findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
        } as never;
        h.deps.requestAccess = { execute: vi.fn() } as never;
        const getValidAccessToken = vi.fn().mockRejectedValue(new Error('must not call OAuth'));
        h.deps.oauthAdmission = { getValidAccessToken } as never;
        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: '¿Cómo cambio de hoja?' }),
          h.deps,
        );
        expect(mockSendMessage).toHaveBeenCalledWith(
          baseJobData.externalId,
          expect.stringContaining('4. Cambiar hoja'),
        );
        expect(getValidAccessToken).not.toHaveBeenCalled();
        expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
        expect(h.state).toEqual(before);
        expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
        expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
        expect(h.decide).toHaveBeenCalledOnce();
        expect(h.record).toHaveBeenCalledWith(
          expect.objectContaining({
            proposedAction: 'request_contextual_help',
            helpTopic: 'change_sheet',
            toolDispatched: true,
            toolResultCode: 'setup_required',
            deliveryOutcome: 'success',
          }),
        );
      },
    );

    it('does not invoke help or the provider for an unapproved identity', async () => {
      const h = helpWorker();
      h.deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue(null),
        findPending: vi.fn().mockResolvedValue(null),
      } as never;
      h.deps.requestAccess = { execute: vi.fn().mockResolvedValue({ status: 'invalid' }) } as never;
      h.deps.oauthAdmission = { getValidAccessToken: vi.fn() } as never;
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '¿Qué puedo configurar?' }),
        h.deps,
      );
      expect(h.decide).not.toHaveBeenCalled();
      expect(h.tokenRepository.findByUserAndProvider).not.toHaveBeenCalled();
    });

    it('keeps mixed confirmation/help bounded and does not dispatch either effect', async () => {
      const h = helpWorker(true);
      h.decide.mockResolvedValue(
        buildProposedRouterResult({ action: 'request_clarification', reason: 'mixed_intents' }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Sí, pero ¿cómo cambio de hoja?' }),
        h.deps,
      );
      expect(h.tokenRepository.findByUserAndProvider).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(h.decide).toHaveBeenCalledOnce();
    });

    it('does not rerun a failed help response', async () => {
      const h = helpWorker(true);
      mockSendMessage.mockResolvedValueOnce({ status: 'failure', errorCode: 'NETWORK' });
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '¿Cómo cambio de hoja?' }),
        h.deps,
      );
      expect(h.decide).toHaveBeenCalledOnce();
      expect(mockSendMessage).toHaveBeenCalledOnce();
      expect(h.record).toHaveBeenCalledWith(
        expect.objectContaining({ deliveryOutcome: 'failure' }),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it.each(['sí', 'guardalo', 'cancelar', 'configuración', 'No quiero cancelar'])(
      'routes normal review text %s before choosing an intent without financial execution',
      async (rawMessage) => {
        const h = helpWorker(true);
        const lexical = vi.spyOn(h.deps.deterministicRoutingPolicy, 'decide');
        h.decide.mockResolvedValue(
          buildProposedRouterResult({ action: 'request_review_controls', intent: 'confirm' }),
        );
        h.deps.requestExpenseReviewControls = {
          execute: vi.fn().mockResolvedValue({ status: 'current_controls' }),
        };
        await processMessageJob(buildJob({ ...baseJobData, rawMessage }), h.deps);
        expect(h.decide).toHaveBeenCalledOnce();
        expect(lexical).not.toHaveBeenCalled();
        expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
        expect(mockCancelExpenseRegistrationExecute).not.toHaveBeenCalled();
        expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          baseJobData.externalId,
          reviewControlsGuidance,
        );
      },
    );

    it('a current Telegram callback bypasses the real semantic router even during outage', async () => {
      const h = helpWorker(true);
      h.decide.mockRejectedValue(new Error('router unavailable'));
      const binding = h.state.statePayload!.reviewBinding as {
        operationId: string;
        revision: number;
      };
      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          callbackData: {
            version: 1,
            action: 'confirm',
            operationId: binding.operationId,
            reviewRevision: binding.revision,
          },
        }),
        h.deps,
      );
      expect(h.decide).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).toHaveBeenCalledOnce();
    });

    it('the formal recovery escape uses no model call', async () => {
      const h = helpWorker(true);
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '/cancelar' }), h.deps);
      expect(h.decide).not.toHaveBeenCalled();
      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledWith(
        expect.objectContaining({ source: 'formal', rawMessage: '/cancelar' }),
      );
    });

    it.each(['off', 'shadow'] as const)(
      'keeps %s on button guidance without restoring legacy authorization',
      async (mode) => {
        const h = helpWorker(true, mode);
        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: '¿Cómo cambio de hoja?' }),
          h.deps,
        );
        expect(h.tokenRepository.findByUserAndProvider).not.toHaveBeenCalled();
        expect(h.decide).toHaveBeenCalledTimes(mode === 'shadow' ? 1 : 0);
        expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          baseJobData.externalId,
          reviewControlsGuidance,
        );
      },
    );
  });

  describe('access admission', () => {
    it('records an email request before any semantic or expense call', async () => {
      const deps = buildMockDeps();
      const submit = vi.fn().mockResolvedValue({
        status: 'submitted',
        result: {
          created: true,
          request: { id: 'request-1', email: 'user@example.com' },
          previousEmail: null,
        },
      });
      const sendAccessRequestNotice = vi.fn().mockResolvedValue(undefined);
      const markNotificationSent = vi.fn().mockResolvedValue(undefined);
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue(null),
        findPending: vi.fn().mockResolvedValue(null),
        markNotificationSent,
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = { execute: submit } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      deps.operatorMail = { sendAccessRequestNotice };
      const getValidAccessToken = vi.fn();
      deps.oauthAdmission = { getValidAccessToken } as unknown as NonNullable<
        MessageWorkerDeps['oauthAdmission']
      >;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'User@Example.com' }), deps);

      expect(submit).toHaveBeenCalledWith({
        userId: 'user-123',
        rawEmail: 'User@Example.com',
        kind: 'initial',
      });
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        [accessCopies.welcome(), accessCopies.pending()].join('\n\n'),
      );
      expect(submit.mock.invocationCallOrder[0]).toBeLessThan(
        mockSendMessage.mock.invocationCallOrder[0]!,
      );
      expect(sendAccessRequestNotice).toHaveBeenCalledWith({
        requestId: 'request-1',
        chatId: '123456789',
        email: 'user@example.com',
        kind: 'initial',
        previousEmail: null,
      });
      expect(markNotificationSent).toHaveBeenCalledWith('request-1');
      expect(mockLoggerInfo).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'ACCESS_REQUEST_MAIL_ACCEPTED',
          requestId: 'request-1',
        }),
      );
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('asks the user to retry without notifying the operator when initial persistence fails', async () => {
      const deps = buildMockDeps();
      const sendAccessRequestNotice = vi.fn();
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue(null),
        findPending: vi.fn().mockResolvedValue(null),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = {
        execute: vi.fn().mockRejectedValue(new Error('database unavailable')),
      } as unknown as NonNullable<MessageWorkerDeps['requestAccess']>;
      deps.operatorMail = { sendAccessRequestNotice };
      deps.oauthAdmission = { getValidAccessToken: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['oauthAdmission']
      >;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'user@example.com' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        [accessCopies.welcome(), accessCopies.requestSaveFailed()].join('\n\n'),
      );
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '123456789',
        expect.stringContaining(accessCopies.pending()),
      );
      expect(sendAccessRequestNotice).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'ACCESS_REQUEST_SUBMISSION_FAILED', kind: 'initial' }),
      );
    });

    it('keeps email-change settings open and asks for retry when replacement persistence fails', async () => {
      const deps = buildMockDeps();
      const sendAccessRequestNotice = vi.fn();
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue({ email: 'current@example.com' }),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = {
        execute: vi.fn().mockRejectedValue(new Error('database unavailable')),
      } as unknown as NonNullable<MessageWorkerDeps['requestAccess']>;
      deps.operatorMail = { sendAccessRequestNotice };
      deps.oauthAdmission = {
        getValidAccessToken: vi.fn().mockResolvedValue('usable-token'),
      } as unknown as NonNullable<MessageWorkerDeps['oauthAdmission']>;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          statePayload: { screen: 'email_change' },
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'new@example.com' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        accessCopies.replacementSaveFailed(),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(sendAccessRequestNotice).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'ACCESS_REQUEST_SUBMISSION_FAILED', kind: 'replacement' }),
      );
    });

    it('reports a database timestamp failure separately after Gmail accepts the notice', async () => {
      const deps = buildMockDeps();
      const sendAccessRequestNotice = vi.fn().mockResolvedValue(undefined);
      const markNotificationSent = vi.fn().mockRejectedValue(new Error('database unavailable'));
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue(null),
        findPending: vi.fn().mockResolvedValue(null),
        markNotificationSent,
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = {
        execute: vi.fn().mockResolvedValue({
          status: 'submitted',
          result: {
            created: true,
            request: { id: 'request-1', email: 'user@example.com' },
            previousEmail: null,
          },
        }),
      } as unknown as NonNullable<MessageWorkerDeps['requestAccess']>;
      deps.operatorMail = { sendAccessRequestNotice };
      deps.oauthAdmission = { getValidAccessToken: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['oauthAdmission']
      >;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'user@example.com' }), deps);

      expect(sendAccessRequestNotice).toHaveBeenCalledOnce();
      expect(markNotificationSent).toHaveBeenCalledWith('request-1');
      expect(mockLoggerInfo).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'ACCESS_REQUEST_MAIL_ACCEPTED', requestId: 'request-1' }),
      );
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'ACCESS_REQUEST_NOTIFICATION_PERSIST_FAILED',
          requestId: 'request-1',
        }),
      );
      expect(mockLoggerError).not.toHaveBeenCalledWith(
        expect.objectContaining({ code: 'ACCESS_REQUEST_MAIL_FAILED' }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        [accessCopies.welcome(), accessCopies.pending()].join('\n\n'),
      );
    });

    it('welcomes a new Telegram user who writes hola instead of an email', async () => {
      const deps = buildMockDeps();
      const initialState = buildConversationState({
        currentState: 'ONBOARDING_START',
        statePayload: { promptShown: false },
      });
      mockGetConversationStateExecute.mockResolvedValueOnce(initialState).mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_START',
          statePayload: { promptShown: false, accessWelcomeShown: true },
        }),
      );
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue(null),
        findPending: vi.fn().mockResolvedValue(null),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = {
        execute: vi
          .fn()
          .mockResolvedValueOnce({ status: 'invalid' })
          .mockResolvedValueOnce({ status: 'invalid' })
          .mockResolvedValueOnce({
            status: 'submitted',
            result: { created: true, request: { id: 'request-1' }, previousEmail: null },
          }),
      } as unknown as NonNullable<MessageWorkerDeps['requestAccess']>;
      deps.oauthAdmission = { getValidAccessToken: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['oauthAdmission']
      >;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'hola' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        [accessCopies.welcome(), accessCopies.askEmail()].join('\n\n'),
      );
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          targetState: 'ONBOARDING_START',
          payload: { promptShown: false, accessWelcomeShown: true },
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'nicolasmace' }), deps);

      expect(mockSendMessage).toHaveBeenNthCalledWith(2, '123456789', accessCopies.invalidEmail());

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'user@example.com' }), deps);

      expect(mockSendMessage).toHaveBeenNthCalledWith(3, '123456789', accessCopies.pending());
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('requires continuar and blocks semantic routing when OAuth is missing', async () => {
      const deps = buildMockDeps();
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue({ id: 'approved-1' }),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = { execute: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      deps.oauthAdmission = {
        getValidAccessToken: vi
          .fn()
          .mockRejectedValue(new SpreadsheetError('missing', { code: 'AUTH_ERROR' })),
      } as unknown as NonNullable<MessageWorkerDeps['oauthAdmission']>;

      await processMessageJob(buildJob(baseJobData), deps);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accessCopies.continue());
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'continuar' }), deps);
      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-123', rawMessage: 'google' }),
      );
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('lets an approved user cancel pending OAuth before credential admission', async () => {
      const deps = buildMockDeps();
      const pendingState = buildConversationState({
        currentState: 'ONBOARDING_DRIVE',
        statePayload: { provider: 'google', state: 'old-nonce' },
      });
      mockGetConversationStateExecute.mockResolvedValue(pendingState);
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = { execute: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      deps.oauthAdmission = {
        getValidAccessToken: vi
          .fn()
          .mockRejectedValue(new SpreadsheetError('missing', { code: 'AUTH_ERROR' })),
      } as unknown as NonNullable<MessageWorkerDeps['oauthAdmission']>;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      expect(mockCancelConversationFlowExecute).toHaveBeenCalledOnce();
      expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
    });

    it('renews pending OAuth without transitioning through ONBOARDING_START', async () => {
      const deps = buildMockDeps();
      const pendingState = buildConversationState({
        currentState: 'ONBOARDING_DRIVE',
        statePayload: { provider: 'google', state: 'old-nonce' },
      });
      mockGetConversationStateExecute.mockResolvedValue(pendingState);
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = { execute: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      deps.oauthAdmission = {
        getValidAccessToken: vi
          .fn()
          .mockRejectedValue(new SpreadsheetError('missing', { code: 'AUTH_ERROR' })),
      } as unknown as NonNullable<MessageWorkerDeps['oauthAdmission']>;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'continuar' }), deps);
      expect(mockTransitionStateExecute).not.toHaveBeenCalledWith(
        expect.objectContaining({ targetState: 'ONBOARDING_START' }),
      );
      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledWith(
        expect.objectContaining({ resumeFrom: pendingState }),
      );
    });

    it('keeps a financial claim protected when credentials are missing', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: {
            executionClaim: {
              claimId: 'claim-1',
              kind: 'retry',
              operationId: 'operation-1',
              sourceMessageId: null,
              status: 'outcome_unknown',
              target: {},
            },
          },
        }),
      );
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = { execute: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      deps.oauthAdmission = {
        getValidAccessToken: vi
          .fn()
          .mockRejectedValue(new SpreadsheetError('missing', { code: 'AUTH_ERROR' })),
      } as unknown as NonNullable<MessageWorkerDeps['oauthAdmission']>;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'continuar' }), deps);
      expect(mockCancelConversationFlowExecute).not.toHaveBeenCalled();
      expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.financialOutcomeUnknown(),
      );
    });

    it('keeps another active flow intact until the user explicitly cancels', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_FILE',
          statePayload: { provider: 'google', step: 'searching' },
        }),
      );
      deps.accessRequests = {
        findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
      } as unknown as NonNullable<MessageWorkerDeps['accessRequests']>;
      deps.requestAccess = { execute: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      deps.oauthAdmission = {
        getValidAccessToken: vi
          .fn()
          .mockRejectedValue(new SpreadsheetError('missing', { code: 'AUTH_ERROR' })),
      } as unknown as NonNullable<MessageWorkerDeps['oauthAdmission']>;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'continuar' }), deps);
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accessCopies.activeFlowNeedsExit());
    });
  });

  describe('onboarding buttons', () => {
    const files = [
      { id: 'f1', name: 'Gastos', mimeType: 'sheet', modifiedAt: '2026-12-01T10:00:00.000Z' },
      { id: 'f2', name: 'Viajes', mimeType: 'sheet', modifiedAt: '2026-12-01T10:00:00.000Z' },
    ];
    const subject = { provider: 'google', fileList: files };
    const presentedFileState = () =>
      buildConversationState({
        currentState: 'ONBOARDING_FILE',
        revision: '4',
        statePayload: {
          ...subject,
          onboardingPresentation: {
            version: 1,
            reference: 'abcdefghijklmnopqrstuv',
            screen: 'file',
            bindingHash: onboardingBindingHash(subject),
            options: [
              { position: 1, label: 'Gastos' },
              { position: 2, label: 'Viajes' },
            ],
            actions: ['o', 'n', 'x'],
            presentedAt: '2026-01-01T00:00:00.000Z',
            expiresAt: '2099-01-01T00:00:00.000Z',
          },
        },
      });

    it('routes a current file tap to the displayed-file entry point', async () => {
      const deps = buildMockDeps();
      const selectDisplayedFile = vi.fn().mockResolvedValue({ nextState: 'ONBOARDING_SHEET' });
      deps.handleSpreadsheetFileSelection = {
        execute: mockHandleSpreadsheetFileSelectionExecute,
        selectDisplayedFile,
      } as unknown as HandleSpreadsheetFileSelection;
      mockGetConversationStateExecute.mockResolvedValue(presentedFileState());

      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          callbackData: { onboarding: 'ob1:o:abcdefghijklmnopqrstuv:2' },
        }),
        deps,
      );

      expect(selectDisplayedFile).toHaveBeenCalledOnce();
      expect(selectDisplayedFile).toHaveBeenCalledWith(expect.objectContaining({ position: 2 }));
      expect(mockHandleSpreadsheetFileSelectionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalledWith('123456789', expenseCopies.noActiveReview());
    });

    it('answers an old onboarding tap with the stale copy and no selection', async () => {
      const deps = buildMockDeps();
      const selectDisplayedFile = vi.fn();
      deps.handleSpreadsheetFileSelection = {
        execute: mockHandleSpreadsheetFileSelectionExecute,
        selectDisplayedFile,
      } as unknown as HandleSpreadsheetFileSelection;
      mockGetConversationStateExecute.mockResolvedValue(presentedFileState());

      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          callbackData: { onboarding: 'ob1:o:zzzzzzzzzzzzzzzzzzzzzz:1' },
        }),
        deps,
      );

      expect(selectDisplayedFile).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', onboardingCopies.controlsStale());
    });
  });

  describe('spreadsheet settings', () => {
    const settingsState = () =>
      buildConversationState({
        currentState: 'SETTINGS_MENU',
        revision: '7',
        statePayload: { flowId: 'flow-1' },
        expiresAt: new Date(Date.now() + 60_000),
      });

    it('opens account deletion from settings without touching account data', async () => {
      mockGetConversationStateExecute.mockResolvedValue(settingsState());
      const deps = buildMockDeps();
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '/eliminar_cuenta' }), deps);
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          targetState: 'SETTINGS_MENU',
          payload: { screen: 'account_deletion' },
        }),
      );
      const requestTransition = mockTransitionStateExecute.mock.calls[0]?.[0];
      expect(requestTransition?.expiresAt).toBeInstanceOf(Date);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accountDeletionCopies.request);
      expect(accountDeletionCopies.request).toContain(
        '\n\nEscribí ELIMINAR MI CUENTA en los próximos 10 minutos para confirmar.\n\nEscribí cancelar si quieres salir.',
      );
      expect(mockUserRepoFindByMessagingIdentity).toHaveBeenCalledWith('telegram', '123456789');
      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
    });

    it('consumes exact confirmation without claiming deletion completed', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          statePayload: { screen: 'account_deletion' },
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'ELIMINAR MI CUENTA' }),
        buildMockDeps(),
      );
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({ targetState: 'IDLE', payload: null }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accountDeletionCopies.unavailable);
    });

    it('starts the durable deletion barrier only after exact confirmation', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          statePayload: { screen: 'account_deletion' },
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );
      const confirm = vi.fn().mockResolvedValue(true);
      const add = vi.fn().mockResolvedValue(undefined);
      const deps = buildMockDeps();
      deps.accountDeletion = { confirm, queue: { add } };
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'eliminar mi cuenta' }), deps);
      expect(confirm).not.toHaveBeenCalled();
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'ELIMINAR MI CUENTA' }), deps);
      expect(confirm).toHaveBeenCalledWith({
        userId: 'user-123',
        channel: 'telegram',
        externalId: '123456789',
        revision: '0',
      });
      expect(add).toHaveBeenCalledWith('delete', { userId: 'user-123' });
    });

    it('expires a pending request without deleting account data', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          statePayload: { screen: 'account_deletion' },
          expiresAt: new Date(Date.now() - 1),
        }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'ELIMINAR MI CUENTA' }),
        buildMockDeps(),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accountDeletionCopies.expired);
    });

    it('cancels a pending request and rejects a repeated confirmation', async () => {
      mockGetConversationStateExecute
        .mockResolvedValueOnce(
          buildConversationState({
            currentState: 'SETTINGS_MENU',
            statePayload: { screen: 'account_deletion' },
            expiresAt: new Date(Date.now() + 60_000),
          }),
        )
        .mockResolvedValueOnce(buildConversationState());
      const deps = buildMockDeps();
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accountDeletionCopies.cancelled);
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'ELIMINAR MI CUENTA' }), deps);
      expect(mockTransitionStateExecute).toHaveBeenCalledTimes(1);
    });

    it('does not start a request for a mismatched messaging identity', async () => {
      mockUserRepoFindByMessagingIdentity.mockResolvedValue({ userId: 'other-user' });
      await expect(
        processMessageJob(
          buildJob({ ...baseJobData, rawMessage: '/eliminar_cuenta' }),
          buildMockDeps(),
        ),
      ).rejects.toThrow('Messaging identity does not match job user');
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('keeps the deletion action disabled in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      try {
        mockGetConversationStateExecute.mockResolvedValue(settingsState());
        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: '/eliminar_cuenta' }),
          buildMockDeps(),
        );
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          accountDeletionCopies.unavailable,
        );
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('allows the reviewed production activation flag to open the deletion request', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      try {
        mockGetConversationStateExecute.mockResolvedValue(settingsState());
        const deps = buildMockDeps();
        deps.accountDeletionEnabled = true;
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: '/eliminar_cuenta' }), deps);
        expect(mockSendMessage).toHaveBeenCalledWith('123456789', accountDeletionCopies.request);
      } finally {
        vi.unstubAllEnvs();
      }
    });

    it('allows the recovery command before access approval and OAuth checks', async () => {
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());
      const deps = buildMockDeps();
      const findApproved = vi.fn().mockResolvedValue(null);
      deps.accessRequests = { findApproved } as unknown as NonNullable<
        MessageWorkerDeps['accessRequests']
      >;
      deps.requestAccess = { execute: vi.fn() } as unknown as NonNullable<
        MessageWorkerDeps['requestAccess']
      >;
      const getValidAccessToken = vi.fn();
      deps.oauthAdmission = { getValidAccessToken } as unknown as NonNullable<
        MessageWorkerDeps['oauthAdmission']
      >;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '/eliminar_cuenta' }), deps);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', accountDeletionCopies.request);
      expect(findApproved).not.toHaveBeenCalled();
      expect(getValidAccessToken).not.toHaveBeenCalled();
    });

    it('requires explicit entry after cancelling a conflicting sheet flow', async () => {
      const sheetState = buildConversationState({ currentState: 'ONBOARDING_SHEET' });
      mockGetConversationStateExecute
        .mockResolvedValueOnce(sheetState)
        .mockResolvedValueOnce(buildConversationState({ currentState: 'IDLE' }));
      const deps = buildMockDeps();
      const startFile = vi.fn().mockResolvedValue(undefined);
      deps.settingsDestinationFlow = { startFile } as unknown as NonNullable<
        MessageWorkerDeps['settingsDestinationFlow']
      >;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      expect(mockCancelConversationFlowExecute).toHaveBeenCalledWith(
        expect.objectContaining({ state: sheetState }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'configuración' }), deps);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsControlCopies.recovery);
      expect(startFile).not.toHaveBeenCalled();
    });

    it('observes idle settings text and keeps disabled entry closed while consuming immediate undo', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ statePayload: { immediateUndoExpenseId: 'old' } }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Configuración' }),
        buildMockDeps(),
      );
      expect(mockObserveSemanticRoutingExecute).toHaveBeenCalled();
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({ targetState: 'IDLE', payload: null }),
      );
      expect(
        mockTransitionStateExecute.mock.calls.some(
          ([input]) => input.targetState === 'SETTINGS_MENU',
        ),
      ).toBe(false);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsControlCopies.recovery);
    });

    it('legacy WhatsApp: shows stored status and refreshes the deadline', async () => {
      mockGetConversationStateExecute.mockResolvedValue(settingsState());
      const deps = buildMockDeps();
      deps.getSpreadsheetSettings = {
        execute: vi.fn().mockResolvedValue({
          credentialStatus: 'available',
          provider: 'google',
          fileName: 'Gastos',
          sheetName: 'Octubre',
        }),
      } as unknown as NonNullable<MessageWorkerDeps['getSpreadsheetSettings']>;
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '1' }),
        deps,
      );
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          targetState: 'SETTINGS_MENU',
          expected: { revision: '7', currentState: 'SETTINGS_MENU', expiry: 'unexpired' },
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expect.stringContaining('El acceso actual no se verificó'),
      );
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('legacy WhatsApp: starts Google reauthorization from option 2', async () => {
      const state = settingsState();
      mockGetConversationStateExecute.mockResolvedValue(state);
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '2' }),
        buildMockDeps(),
      );
      expect(mockStartSettingsReauthorizationExecute).toHaveBeenCalledWith({
        state,
        externalId: '123456789',
        channel: 'whatsapp',
      });
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('legacy WhatsApp: starts a sheet candidate from option 4 before semantic routing', async () => {
      const state = settingsState();
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const startSheet = vi.fn().mockResolvedValue(undefined);
      deps.settingsDestinationFlow = {
        startSheet,
      } as unknown as NonNullable<MessageWorkerDeps['settingsDestinationFlow']>;
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '4' }),
        deps,
      );
      expect(startSheet).toHaveBeenCalledWith(state, '123456789', 'whatsapp');
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('legacy WhatsApp: starts a file candidate from option 3 before semantic routing', async () => {
      const state = settingsState();
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const startFile = vi.fn().mockResolvedValue(undefined);
      deps.settingsDestinationFlow = { startFile } as unknown as NonNullable<
        MessageWorkerDeps['settingsDestinationFlow']
      >;
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '3' }),
        deps,
      );
      expect(startFile).toHaveBeenCalledWith(state, '123456789', 'whatsapp');
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('legacy WhatsApp: opens category draft from option 5', async () => {
      const state = settingsState();
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const start = vi.fn().mockResolvedValue(undefined);
      deps.settingsVocabularyFlow = { start } as unknown as NonNullable<
        MessageWorkerDeps['settingsVocabularyFlow']
      >;
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '5' }),
        deps,
      );
      expect(start).toHaveBeenCalledWith({ state, externalId: '123456789', kind: 'categories' });
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('legacy WhatsApp: opens payment draft from option 6', async () => {
      const state = settingsState();
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const start = vi.fn().mockResolvedValue(undefined);
      deps.settingsVocabularyFlow = { start } as unknown as NonNullable<
        MessageWorkerDeps['settingsVocabularyFlow']
      >;
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '6' }),
        deps,
      );
      expect(start).toHaveBeenCalledWith({
        state,
        externalId: '123456789',
        kind: 'payment_methods',
      });
    });

    it('routes draft commands before menu choices', async () => {
      const state = buildConversationState({
        currentState: 'SETTINGS_MENU',
        revision: '7',
        statePayload: {
          screen: 'categories',
          flowId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          sourceConfigId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          subcategoryColumnMapped: false,
          baseline: { categories: [], subcategories: [] },
          draft: { categories: [], subcategories: [] },
        },
        expiresAt: new Date(Date.now() + 60_000),
      });
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const reply = vi.fn().mockResolvedValue(undefined);
      deps.settingsVocabularyFlow = { reply } as unknown as NonNullable<
        MessageWorkerDeps['settingsVocabularyFlow']
      >;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '1' }), deps);
      expect(reply).toHaveBeenCalledWith({ state, externalId: '123456789', rawMessage: '1' });
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('discards an owned category draft on cancellation', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          revision: '7',
          statePayload: {
            screen: 'categories',
            flowId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            sourceConfigId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            subcategoryColumnMapped: false,
            baseline: { categories: [], subcategories: [] },
            draft: { categories: [], subcategories: [] },
          },
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'cancelar' }),
        buildMockDeps(),
      );
      expect(mockCancelConversationFlowExecute).toHaveBeenCalledOnce();
    });

    it('expires a category draft without invoking the editor', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          revision: '7',
          statePayload: { screen: 'categories', flowId: 'flow' },
          expiresAt: new Date(Date.now() - 1_000),
        }),
      );
      const deps = buildMockDeps();
      const reply = vi.fn().mockResolvedValue(undefined);
      deps.settingsVocabularyFlow = { reply } as unknown as NonNullable<
        MessageWorkerDeps['settingsVocabularyFlow']
      >;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'confirmar' }), deps);
      expect(reply).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({ targetState: 'IDLE', payload: null }),
      );
    });

    it('reopens configuración on the current draft without discarding it', async () => {
      const draft = { categories: [], subcategories: [] };
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'SETTINGS_MENU',
          revision: '7',
          statePayload: {
            screen: 'categories',
            flowId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            sourceConfigId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            subcategoryColumnMapped: false,
            baseline: draft,
            draft,
          },
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );
      const deps = buildMockDeps();
      const render = vi.fn().mockReturnValue('Borrador actual');
      deps.settingsVocabularyFlow = { render } as unknown as NonNullable<
        MessageWorkerDeps['settingsVocabularyFlow']
      >;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'configuración' }), deps);
      expect(render).toHaveBeenCalledWith(draft, false);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', 'Borrador actual');
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({ targetState: 'SETTINGS_MENU' }),
      );
    });

    it('routes a malformed category draft to recovery instead of menu choice handling', async () => {
      const state = buildConversationState({
        currentState: 'SETTINGS_MENU',
        revision: '7',
        statePayload: { screen: 'categories', flowId: 'bad', draft: 'invalid' },
        expiresAt: new Date(Date.now() + 60_000),
      });
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const reply = vi.fn().mockResolvedValue(undefined);
      deps.settingsVocabularyFlow = { reply } as unknown as NonNullable<
        MessageWorkerDeps['settingsVocabularyFlow']
      >;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '1' }), deps);
      expect(reply).toHaveBeenCalledWith({ state, externalId: '123456789', rawMessage: '1' });
      expect(mockSendMessage).not.toHaveBeenCalledWith('123456789', settingsCopies.choose());
    });

    it('routes a queued legacy WhatsApp sheet choice with its validated channel', async () => {
      const state = buildConversationState({
        currentState: 'SETTINGS_SHEET',
        statePayload: {
          origin: 'sheet',
          flowId: 'flow-1',
          sourceConfigId: 'config-1',
          fileId: 'file-1',
          fileName: 'Expenses',
        },
        expiresAt: new Date(Date.now() + 60_000),
      });
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const reply = vi.fn().mockResolvedValue(undefined);
      deps.settingsDestinationFlow = { reply } as unknown as NonNullable<
        MessageWorkerDeps['settingsDestinationFlow']
      >;
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: '2' }),
        deps,
      );
      expect(reply).toHaveBeenCalledWith(state, '2', '123456789', 'whatsapp');
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('routes an owned file choice directly to settings review', async () => {
      const state = buildConversationState({
        currentState: 'SETTINGS_FILE',
        statePayload: {
          flowId: 'flow-1',
          sourceConfigId: 'config-1',
          fileId: 'file-1',
          fileName: 'Expenses',
        },
        expiresAt: new Date(Date.now() + 60_000),
      });
      mockGetConversationStateExecute.mockResolvedValue(state);
      const deps = buildMockDeps();
      const reply = vi.fn().mockResolvedValue(undefined);
      deps.settingsDestinationFlow = { reply } as unknown as NonNullable<
        MessageWorkerDeps['settingsDestinationFlow']
      >;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '1' }), deps);
      expect(reply).toHaveBeenCalledWith(state, '1', '123456789', 'telegram');
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it.each(['3', '4'])('reports option %s as unavailable', async (rawMessage) => {
      mockGetConversationStateExecute.mockResolvedValue(settingsState());
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage }),
        buildMockDeps(),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsCopies.unavailable());
    });

    it('legacy WhatsApp: delegates settings cancellation before semantic routing', async () => {
      mockGetConversationStateExecute.mockResolvedValue(settingsState());
      await processMessageJob(
        buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: 'cancelar' }),
        buildMockDeps(),
      );
      const cancellationInput = mockCancelConversationFlowExecute.mock.calls[0]?.[0] as {
        state: ConversationState;
        source: string;
      };
      expect(cancellationInput.state.revision).toBe('7');
      expect(cancellationInput.source).toBe('text');
      expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
    });

    it('cancels an owned OAuth flow before cleaning up its nonce and reminder', async () => {
      const cleanup = vi.fn();
      const deps = buildMockDeps();
      deps.settingsOAuthCleanup = { execute: cleanup } as unknown as SettingsOAuthCleanup;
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
        expiresAt: new Date(Date.now() + 60_000),
      });
      mockGetConversationStateExecute.mockResolvedValue(state);
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      expect(mockCancelConversationFlowExecute).toHaveBeenCalledWith(
        expect.objectContaining({ state, source: 'text' }),
      );
      expect(cleanup).not.toHaveBeenCalled();
    });

    it('expires only the observed flow', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ ...settingsState(), expiresAt: new Date(Date.now() - 1000) }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '1' }), buildMockDeps());
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          targetState: 'IDLE',
          payload: null,
          expected: { revision: '7', currentState: 'SETTINGS_MENU', expiry: 'expired' },
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsCopies.expired());
    });

    it('keeps an active expense and unresolved financial claim protected', async () => {
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_REVIEW' }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'configuración' }),
        buildMockDeps(),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        settingsControlCopies.blocked(buildConversationState({ currentState: 'EXPENSE_REVIEW' })),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      mockSendMessage.mockClear();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          statePayload: {
            executionClaim: {
              claimId: 'claim',
              kind: 'save',
              operationId: 'op',
              sourceMessageId: null,
              status: 'outcome_unknown',
              target: {},
            },
          },
        }),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'configuración' }),
        buildMockDeps(),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.financialOutcomeUnknown(),
      );
    });
  });

  it('rejects malformed payloads before identity lookup or lock acquisition', async () => {
    const deps = buildMockDeps();
    const invalidJob = buildJob({ ...baseJobData, receivedAt: 'not-a-timestamp' });

    await expect(processMessageJob(invalidJob, deps)).rejects.toThrow(InvalidJobPayloadError);
    expect(mockUserRepoFindByMessagingIdentity).not.toHaveBeenCalled();
    expect(mockAcquireLock).not.toHaveBeenCalled();
  });

  it('rejects a job whose messaging identity belongs to another user before side effects', async () => {
    const deps = buildMockDeps();
    mockUserRepoFindByMessagingIdentity.mockResolvedValue({ userId: 'other-user' });

    await expect(processMessageJob(buildJob(baseJobData), deps)).rejects.toThrow(
      'Messaging identity does not match job user',
    );
    expect(mockAcquireLock).not.toHaveBeenCalled();
    expect(mockGetConversationStateExecute).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it.each(['reintentar', 'reconfigurar', 'cancelar'])(
    'blocks %s while a financial outcome remains unresolved',
    async (rawMessage) => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: {
            executionClaim: {
              claimId: 'claim-1',
              kind: 'retry',
              operationId: 'abcdefghijklmnopqrstuv',
              sourceMessageId: 'message-1',
              status: 'outcome_unknown',
              target: { attemptCount: 2 },
            },
          },
          expiresAt: new Date(Date.now() - 1),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);

      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
      expect(mockStartSpreadsheetReconfigurationExecute).not.toHaveBeenCalled();
      expect(mockCancelExpenseRegistrationExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.financialOutcomeUnknown(),
      );
    },
  );

  describe('IDLE / EXPENSE_RECEIVING state', () => {
    it('dispatches one enabled registration with the original message and presents review only', async () => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState();
      const rawMessage =
        'Fecha: 11 sept 2026, 21:09\nComercio: Mercadona\nImporte: 16,55\u00a0€\nTarjeta: CREDITO SANTANDER\nNombre: Mercadona\nTransacción: Mercadona';
      const reviewPayload = buildReviewStatePayload({
        rawMessage,
        extracted: {
          monto: 16.55,
          moneda: 'EUR',
          categoriaRaw: 'Mercadona',
          subcategoriaRaw: null,
          fechaRaw: '2026-09-11',
          medioPago: 'CREDITO SANTANDER',
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
        resolvedDate: '2026-09-11',
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: { action: 'register_expense' },
        expected: { revision: '0', currentState: 'IDLE', expiry: 'unexpired' },
      });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'review_required',
        payload: reviewPayload,
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);

      expect(mockObserveSemanticRoutingExecute).toHaveBeenCalledOnce();
      expect(mockDispatchExpenseSemanticActionExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          rawMessage,
          conversationState,
          decision: { action: 'register_expense' },
        }),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(String(mockSendMessage.mock.calls[0]?.[1])).toContain('16.55 EUR');
      expect(String(mockSendMessage.mock.calls[0]?.[1])).not.toContain('Gasto guardado');
    });

    it('returns controlled guidance for an enabled router failure without extraction or state effects', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'clarification',
        reason: 'unsupported_action',
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockDispatchExpenseSemanticActionExecute).not.toHaveBeenCalled();
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.semanticExpenseGuidance('unsupported_action'),
      );
    });

    it('observes a lexically rejected bank notification and preserves deterministic guidance', async () => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState();
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockDeterministicRoutingDecide.mockReturnValue({ kind: 'expense_guidance' });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'El banco informa que tu saldo cambió' }),
        deps,
      );

      expect(mockObserveSemanticRoutingExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          rawMessage: 'El banco informa que tu saldo cambió',
          conversationState,
          deterministicDecision: { kind: 'expense_guidance' },
        }),
      );
      expect(mockSendGuidanceExecute).toHaveBeenCalledTimes(1);
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('runs deterministic guidance once when shadow observation fails unexpectedly', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());
      mockObserveSemanticRoutingExecute.mockRejectedValue(new Error('router failure'));
      mockDeterministicRoutingDecide.mockReturnValue({ kind: 'expense_guidance' });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'El banco informa que tu saldo cambió' }),
        deps,
      );

      expect(mockSendGuidanceExecute).toHaveBeenCalledTimes(1);
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it.each([
      { rawMessage: '', callbackData: { action: 'confirm' as const } },
      { rawMessage: 'deshacer' },
    ])('passes deterministic callback/command bypass to observation', async (jobOverride) => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());
      mockDeterministicRoutingDecide.mockReturnValue(
        jobOverride.callbackData
          ? { kind: 'typed_callback' }
          : { kind: 'sensitive_command', command: 'undo' },
      );

      await processMessageJob(buildJob({ ...baseJobData, ...jobOverride }), deps);

      const [observed] = mockObserveSemanticRoutingExecute.mock.calls[0] as [
        { deterministicDecision: { kind: string } },
      ];
      expect(observed.deterministicDecision.kind).toBe(
        jobOverride.callbackData ? 'typed_callback' : 'sensitive_command',
      );
    });
    it.each(['deshacer', 'UNDO', 'borrar el último'])(
      'offers a delayed button confirmation for written undo %s on Telegram without deleting',
      async (rawMessage) => {
        const deps = buildMockDeps();
        const savedAt = new Date('2026-08-02T10:00:00Z');
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ statePayload: { immediateUndoExpenseId: EXPENSE_ID } }),
        );
        mockUndoLastExpenseExecute.mockResolvedValue({
          status: 'confirmation_required',
          expense: { id: EXPENSE_ID, concepto: 'Café', monto: 4.5, moneda: 'EUR', savedAt },
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);

        // Written undo never carries the immediate grant, so it cannot delete in the request turn.
        expect(mockUndoLastExpenseExecute).toHaveBeenCalledOnce();
        expect(mockUndoLastExpenseExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          action: 'request',
          provenance: 'deterministic_command',
        });
        expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expenseCopies.undoConfirmationRequired('Café', 4.5, 'EUR', savedAt),
        );
        expect(mockSendMessage).not.toHaveBeenCalledWith(
          '123456789',
          expenseCopies.undoDeleted('Café', 4.5, 'EUR'),
        );
      },
    );

    it('does not invoke undo when the typed immediate grant cannot be consumed', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ statePayload: { immediateUndoExpenseId: EXPENSE_ID } }),
      );
      mockTransitionStateExecute.mockRejectedValueOnce(new Error('state unavailable'));

      await processMessageJob(buildJob({ ...baseJobData, ...immediateUndoJob() }), deps);

      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.fallbackError());
    });

    it('keeps the typed immediate grant consumed when spreadsheet deletion fails', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ statePayload: { immediateUndoExpenseId: EXPENSE_ID } }),
      );
      mockUndoLastExpenseExecute.mockResolvedValue({
        status: 'deletion_failed',
        errorType: 'AUTH_ERROR',
      });

      await processMessageJob(buildJob({ ...baseJobData, ...immediateUndoJob() }), deps);

      expect(mockTransitionStateExecute).toHaveBeenCalledTimes(1);
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
        payload: null,
      });
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.undoDeletionFailed());
    });

    it('rejects a repeated immediate undo control once its grant is consumed', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());

      await processMessageJob(buildJob({ ...baseJobData, ...immediateUndoJob() }), deps);

      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.staleFinancialAction(),
      );
    });

    it('requires confirmation for delayed undo without deleting in the request turn', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());
      mockUndoLastExpenseExecute.mockResolvedValue({
        status: 'confirmation_required',
        expense: {
          id: 'expense-1',
          concepto: 'Café',
          monto: 4.5,
          moneda: 'EUR',
          savedAt: new Date('2026-08-02T10:00:00Z'),
        },
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'deshacer' }), deps);

      expect(mockUndoLastExpenseExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'request',
        provenance: 'deterministic_command',
      });
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          targetState: 'EXPENSE_UNDO_CONFIRMING',
        }),
      );
      expect(JSON.stringify(mockTransitionStateExecute.mock.calls[0]?.[0])).toContain(
        '"pendingExpenseId":"expense-1"',
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expect.stringContaining("¿Querés eliminar 'Café, 4.5 EUR'"),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('clears immediate undo eligibility before processing any non-undo message', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ statePayload: { immediateUndoExpenseId: 'expense-1' } }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'monto',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Taxi 20 EUR' }), deps);

      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
        payload: null,
        expiresAt: null,
        expected: { currentState: 'IDLE', revision: '0', expiry: 'unexpired' },
      });
      expect(mockRegisterExpenseInterpret).toHaveBeenCalled();
    });

    it('clears immediate undo eligibility before a global cancellation command', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ statePayload: { immediateUndoExpenseId: 'expense-1' } }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);

      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
        payload: null,
        expiresAt: null,
        expected: { currentState: 'IDLE', revision: '0', expiry: 'unexpired' },
      });
      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalled();
    });

    it('cancels from IDLE before expense interpretation', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);

      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        chatId: '123456789',
        currentState: 'IDLE',
        source: 'text',
        channel: 'telegram',
      });
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('cancels from EXPENSE_RECEIVING before expense interpretation', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'stop' }), deps);

      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledWith(
        expect.objectContaining({ currentState: 'EXPENSE_RECEIVING', source: 'text' }),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('can process a new expense immediately after cancellation', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValueOnce(buildConversationState({ currentState: 'EXPENSE_CLARIFYING' }))
        .mockResolvedValueOnce(buildConversationState({ currentState: 'IDLE' }));
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'monto',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Taxi' }), deps);

      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledWith(
        expect.objectContaining({ currentState: 'EXPENSE_CLARIFYING' }),
      );
      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Taxi',
          channel: 'telegram',
        }),
      );
    });
    it('sends clarification question when expense is missing monto', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'monto',
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockGetConversationStateExecute).toHaveBeenCalledWith({ userId: 'user-123' });
      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Cafe 850',
          channel: 'telegram',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationAmount(),
      );
    });

    it('asks for reconnection when authorization fails before interpretation', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({ status: 'authorization_required' });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.saveAuthorizationFailure(),
      );
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
    });

    it('sends one hierarchy-aware expense summary when interpretation succeeds', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Cafe 850',
          extracted: {
            monto: '850',
            moneda: 'ARS',
            subcategoriaRaw: 'Restaurante',
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'alta',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Comida',
          resolvedCategoryId: 'category-1',
          categoryStatus: 'confirmed',
          resolvedSubcategory: 'Restaurante',
          resolvedSubcategoryId: 'subcategory-1',
          subcategoryStatus: 'confirmed',
          subcategoryEnabled: true,
        },
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('850 ARS');
      expect(sentText).toContain('Comida');
      expect(sentText).toContain('Subcategoría: Restaurante');
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('surfaces ambiguity hint in the expense summary', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Cafe o cine',
          extracted: {
            monto: 850,
            moneda: 'ARS',
            subcategoriaRaw: null,
            confianzaCategoria: 'baja',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Ocio',
          categoryStatus: 'ambiguous',
        },
      });

      await processMessageJob(buildJob(baseJobData), deps);

      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('Ocio');
      expect(sentText).toContain('(¿correcto?)');
    });

    it('surfaces fallback hint in the expense summary', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Pagué el entretenimiento',
          extracted: {
            monto: 850,
            moneda: 'ARS',
            subcategoriaRaw: null,
            confianzaCategoria: 'baja',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Comida',
          categoryStatus: 'fallback',
        },
      });

      await processMessageJob(buildJob(baseJobData), deps);

      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('Comida');
      expect(sentText).toContain('(sugerida)');
    });

    it('shows the empty-category placeholder when no category is detected', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Gasté 850',
          extracted: {
            monto: 850,
            moneda: 'ARS',
            subcategoriaRaw: null,
            confianzaCategoria: 'nula',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: null,
          categoryStatus: 'none',
        },
      });

      await processMessageJob(buildJob(baseJobData), deps);

      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('Sin categoría');
    });

    it('sends unavailable copy when registerExpense is null', async () => {
      const deps = buildMockDeps();
      deps.registerExpense = null;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.expenseRegistrationUnavailable(),
      );
    });

    it('sends zero-amount confirmation copy when interpretation needs zero confirmation', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_zero_confirmation',
        payload: {
          rawMessage: 'Cafe 0',
          extracted: {
            monto: 0,
            moneda: 'ARS',
            subcategoriaRaw: null,
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Comida',
          categoryStatus: 'confirmed',
        },
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Cafe 850',
          channel: 'telegram',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.zeroAmountConfirmation(),
      );
    });

    it('sends currency clarification when interpretation has ambiguous currency', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'moneda',
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Cafe 850',
          channel: 'telegram',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationCurrency(),
      );
    });
  });

  function buildReviewStatePayload(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      rawMessage: 'Cafe 850',
      extracted: {
        monto: 850,
        moneda: 'ARS',
        categoriaRaw: 'café',
        subcategoriaRaw: null,
        fechaRaw: '2026-07-25',
        medioPago: null,
        confianzaCategoria: 'alta',
        confianzaSubcategoria: 'nula',
      },
      resolvedDate: '2026-07-25',
      resolvedCategory: 'Comida',
      resolvedCategoryId: null,
      categoryStatus: 'confirmed',
      resolvedSubcategory: null,
      resolvedSubcategoryId: null,
      subcategoryStatus: 'none',
      subcategoryEnabled: false,
      paymentMethodSelection: {
        status: 'legacy',
        sourceConfigId: null,
        paymentMethodId: null,
        canonicalName: null,
        unresolvedRaw: null,
      },
      ...overrides,
    };
  }

  describe('enabled semantic clarification and review actions', () => {
    it.each([
      { missingField: 'monto' as const, rawMessage: '25' },
      { missingField: 'moneda' as const, rawMessage: 'euros' },
    ])('completes a short $missingField answer through one semantic dispatch', async (scenario) => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState({
        currentState: 'EXPENSE_CLARIFYING',
        statePayload: buildClarificationStatePayload(
          scenario.missingField,
          scenario.missingField === 'monto' ? 'Taxi en euros' : 'Taxi 25',
        ),
      });
      const reviewPayload = buildReviewStatePayload({
        rawMessage: scenario.missingField === 'monto' ? 'Taxi en euros 25' : 'Taxi 25 euros',
        extracted: {
          monto: 25,
          moneda: 'EUR',
          categoriaRaw: 'Taxi',
          subcategoriaRaw: null,
          fechaRaw: '2026-09-15',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: { action: 'provide_missing_expense_data' },
        expected: {
          revision: '0',
          currentState: 'EXPENSE_CLARIFYING',
          expiry: 'unexpired',
        },
      });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'review_required',
        payload: reviewPayload,
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: scenario.rawMessage }), deps);

      expect(mockDispatchExpenseSemanticActionExecute).toHaveBeenCalledOnce();
      expect(mockDispatchExpenseSemanticActionExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          rawMessage: scenario.rawMessage,
          decision: { action: 'provide_missing_expense_data' },
        }),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(String(mockSendMessage.mock.calls[0]?.[1])).toContain('Monto: 25 EUR');
    });

    it('replaces a clarification with a complete notification and announces the interruption', async () => {
      const deps = buildMockDeps();
      const rawMessage =
        'Fecha: 11 sept 2026, 21:09\nComercio: Mercadona\nImporte: 16,55\u00a0€\nTarjeta: CREDITO SANTANDER';
      const conversationState = buildConversationState({
        currentState: 'EXPENSE_CLARIFYING',
        statePayload: buildClarificationStatePayload('monto', 'Borrador anterior'),
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: { action: 'register_expense' },
        expected: {
          revision: '0',
          currentState: 'EXPENSE_CLARIFYING',
          expiry: 'unexpired',
        },
      });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'review_required',
        payload: buildReviewStatePayload({
          rawMessage,
          extracted: {
            monto: 16.55,
            moneda: 'EUR',
            categoriaRaw: 'Mercadona',
            subcategoriaRaw: null,
            fechaRaw: '2026-09-11',
            medioPago: 'CREDITO SANTANDER',
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-09-11',
        }),
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);

      expect(mockDispatchExpenseSemanticActionExecute).toHaveBeenCalledWith(
        expect.objectContaining({ rawMessage, decision: { action: 'register_expense' } }),
      );
      expect(mockSendMessage).toHaveBeenNthCalledWith(
        1,
        '123456789',
        expenseCopies.clarificationInterrupted(),
      );
      expect(String(mockSendMessage.mock.calls[1]?.[1])).toContain('Monto: 16.55 EUR');
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('keeps an ambiguous clarification interruption unchanged and repeats the pending question', async () => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState({
        currentState: 'EXPENSE_CLARIFYING',
        statePayload: buildClarificationStatePayload('moneda', 'Taxi 25'),
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'clarification',
        reason: 'mixed_intents',
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'euros, y también otro taxi' }),
        deps,
      );

      expect(mockDispatchExpenseSemanticActionExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationCurrency(),
      );
    });

    it('presents a corrected amount for a mixed affirmative without saving or queueing', async () => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState({
        currentState: 'EXPENSE_REVIEW',
        statePayload: buildReviewStatePayload(),
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: { action: 'correct_expense' },
        expected: { revision: '0', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
      });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'review_required',
        payload: buildReviewStatePayload({
          extracted: {
            monto: 25,
            moneda: 'ARS',
            categoriaRaw: 'café',
            subcategoriaRaw: null,
            fechaRaw: '2026-07-25',
            medioPago: null,
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'nula',
          },
          reviewBinding: {
            operationId: 'abcdefghijklmnopqrstuv',
            revision: 2,
            presentedAt: null,
          },
        }),
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'sí, pero cambia el importe a 25' }),
        deps,
      );

      expect(mockDispatchExpenseSemanticActionExecute).toHaveBeenCalledOnce();
      expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(String(mockSendMessage.mock.calls[0]?.[1])).toContain('Monto: 25 ARS');
    });

    it.each([1, 2] as const)(
      'acknowledges semantic admission with %s waiting expenses without replacing the review',
      async (pendingCount) => {
        const deps = buildMockDeps();
        const conversationState = buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        });
        mockGetConversationStateExecute.mockResolvedValue(conversationState);
        mockObserveSemanticRoutingExecute.mockResolvedValue({
          status: 'expense_action',
          decision: { action: 'register_expense' },
          expected: { revision: '0', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
        });
        mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
          status: 'expense_queued',
          pendingCount,
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Taxi 20 euros TC' }), deps);

        expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
          '123456789',
          expenseCopies.expenseQueued(pendingCount),
        );
        expect(mockDispatchExpenseSemanticActionExecute.mock.invocationCallOrder[0]).toBeLessThan(
          mockSendMessage.mock.invocationCallOrder[0]!,
        );
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
        expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
        expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      },
    );

    it('reports semantic review queue overflow without changing the active review', async () => {
      const deps = buildMockDeps();
      const activePayload = buildReviewStatePayload();
      const conversationState = buildConversationState({
        currentState: 'EXPENSE_REVIEW',
        statePayload: activePayload,
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: { action: 'register_expense' },
        expected: { revision: '0', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
      });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'queue_full',
        pendingCount: 2,
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Taxi 25 EUR' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.expenseQueueFull());
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
      expect(conversationState.statePayload).toBe(activePayload);
    });

    it.each([
      {
        name: 'invalid subcategory',
        state: 'EXPENSE_REVIEW' as const,
        statePayload: buildReviewStatePayload(),
        decision: { action: 'correct_expense' as const },
        reason: 'invalid_subcategory' as const,
        expectedCopy: reviewControlsGuidance,
      },
      {
        name: 'correction failure',
        state: 'EXPENSE_REVIEW' as const,
        statePayload: buildReviewStatePayload(),
        decision: { action: 'correct_expense' as const },
        reason: 'dispatch_failed' as const,
        expectedCopy:
          'No pude completar la corrección. Revisá el gasto actual antes de volver a intentarlo.\n\n' +
          reviewControlsGuidance,
      },
      {
        name: 'replacement extraction failure',
        state: 'EXPENSE_CLARIFYING' as const,
        statePayload: buildClarificationStatePayload('monto', 'Taxi en EUR'),
        decision: { action: 'register_expense' as const },
        reason: 'dispatch_failed' as const,
        expectedCopy: expenseCopies.clarificationAmount(),
      },
    ])('keeps state unchanged after $name', async (scenario) => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState({
        currentState: scenario.state,
        statePayload: scenario.statePayload,
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: scenario.decision,
        expected: { revision: '0', currentState: scenario.state, expiry: 'unexpired' },
      });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'clarification_required',
        reason: scenario.reason,
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'mensaje' }), deps);

      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', scenario.expectedCopy);
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationInterrupted(),
      );
    });

    it('rejects the old review binding and accepts the corrected binding exactly once', async () => {
      const deps = buildMockDeps();
      const originalState = buildConversationState({
        currentState: 'EXPENSE_REVIEW',
        statePayload: buildReviewStatePayload({
          reviewBinding: {
            operationId: 'abcdefghijklmnopqrstuv',
            revision: 1,
            presentedAt: '2026-09-15T09:00:00.000Z',
          },
        }),
      });
      const correctedPayload = buildReviewStatePayload({
        extracted: {
          monto: 25,
          moneda: 'ARS',
          categoriaRaw: 'café',
          subcategoriaRaw: null,
          fechaRaw: '2026-07-25',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
        reviewBinding: {
          operationId: 'abcdefghijklmnopqrstuv',
          revision: 2,
          presentedAt: '2026-09-15T10:00:00.000Z',
        },
      });
      const correctedState = buildConversationState({
        revision: '1',
        currentState: 'EXPENSE_REVIEW',
        statePayload: correctedPayload,
      });
      mockGetConversationStateExecute
        .mockResolvedValueOnce(originalState)
        .mockResolvedValue(correctedState);
      mockObserveSemanticRoutingExecute
        .mockResolvedValueOnce({
          status: 'expense_action',
          decision: { action: 'correct_expense' },
          expected: { revision: '0', currentState: 'EXPENSE_REVIEW', expiry: 'unexpired' },
        })
        .mockResolvedValue({ status: 'deterministic', reason: 'deterministic_bypass' });
      mockDispatchExpenseSemanticActionExecute.mockResolvedValue({
        status: 'review_required',
        payload: correctedPayload,
      });
      let saveCount = 0;
      mockResolveExpenseSummaryActionExecute.mockImplementation(
        (input: ResolveExpenseSummaryActionInput) => {
          const authorization = input.authorization;
          if (
            authorization?.kind !== 'callback' ||
            !('version' in authorization.callbackData) ||
            authorization.callbackData.reviewRevision !== 2 ||
            saveCount > 0
          ) {
            return { status: 'stale' };
          }
          saveCount += 1;
          return { status: 'handled' };
        },
      );

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'sí, pero cambia el importe a 25' }),
        deps,
      );
      const oldCallback = {
        version: 1 as const,
        action: 'confirm' as const,
        operationId: 'abcdefghijklmnopqrstuv',
        reviewRevision: 1,
      };
      const correctedCallback = { ...oldCallback, reviewRevision: 2 };
      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          externalMessageId: 'old',
          callbackData: oldCallback,
        }),
        deps,
      );
      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          externalMessageId: 'current',
          callbackData: correctedCallback,
        }),
        deps,
      );
      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          externalMessageId: 'duplicate',
          callbackData: correctedCallback,
        }),
        deps,
      );

      expect(mockDispatchExpenseSemanticActionExecute).toHaveBeenCalledOnce();
      expect(mockResolveExpenseSummaryActionExecute).toHaveBeenCalledTimes(3);
      expect(saveCount).toBe(1);
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
    });
  });

  describe('semantic shadow non-interference across deterministic handlers', () => {
    it.each([
      {
        name: 'clarification',
        rawMessage: '850',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'EXPENSE_CLARIFYING',
              statePayload: buildClarificationStatePayload('monto', 'Cafe'),
            }),
          );
          mockRegisterExpenseInterpret.mockResolvedValue({
            status: 'needs_clarification',
            missingField: 'moneda',
          });
        },
        assertDeterministic: () => expect(mockRegisterExpenseInterpret).toHaveBeenCalledOnce(),
      },
      {
        name: 'review',
        rawMessage: 'corregir el monto',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'EXPENSE_REVIEW',
              statePayload: buildReviewStatePayload(),
            }),
          );
        },
        assertDeterministic: () => {
          expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
          expect(mockSendMessage).toHaveBeenCalledWith(
            baseJobData.externalId,
            reviewControlsGuidance,
          );
        },
      },
      {
        name: 'selection',
        rawMessage: '1',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'ONBOARDING_FILE',
              statePayload: { fileList: [{ id: 'file-1', name: 'Casa' }] },
            }),
          );
          mockHandleSpreadsheetFileSelectionExecute.mockResolvedValue({
            nextState: 'ONBOARDING_SHEET',
            message: 'selected',
          });
        },
        assertDeterministic: () =>
          expect(mockHandleSpreadsheetFileSelectionExecute).toHaveBeenCalledOnce(),
      },
      {
        name: 'cancellation',
        rawMessage: 'para',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'EXPENSE_CLARIFYING',
              statePayload: buildClarificationStatePayload('monto', 'Cafe'),
            }),
          );
        },
        assertDeterministic: () =>
          expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledOnce(),
      },
      {
        name: 'written retry',
        rawMessage: 'reintentar',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'EXPENSE_SAVING_RETRY',
              statePayload: {
                expense: buildReviewStatePayload(),
                failureCode: 'NETWORK_ERROR',
                firstAttemptAt: '2026-09-14T10:00:00.000Z',
                attemptCount: 1,
                actionBinding: {
                  operationId: 'abcdefghijklmnopqrstuv',
                  revision: 1,
                  presentedAt: '2026-09-14T10:00:00.000Z',
                },
              },
              expiresAt: new Date(Date.now() + 60_000),
            }),
          );
        },
        assertDeterministic: () => expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled(),
      },
      {
        name: 'written reconfiguration',
        rawMessage: 'reconfigurar',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'EXPENSE_SAVING_RETRY',
              statePayload: {
                expense: buildReviewStatePayload(),
                failureCode: 'STRUCTURE_ERROR',
                firstAttemptAt: '2026-09-14T10:00:00.000Z',
                attemptCount: 1,
                actionBinding: {
                  operationId: 'abcdefghijklmnopqrstuv',
                  revision: 1,
                  presentedAt: '2026-09-14T10:00:00.000Z',
                },
              },
              expiresAt: new Date(Date.now() + 60_000),
            }),
          );
        },
        assertDeterministic: () =>
          expect(mockStartSpreadsheetReconfigurationExecute).not.toHaveBeenCalled(),
      },
      {
        name: 'written confirmation',
        rawMessage: 'sí',
        arrange: () => {
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'EXPENSE_UNDO_CONFIRMING',
              statePayload: {
                pendingExpenseId: 'expense-1',
                actionBinding: {
                  operationId: 'abcdefghijklmnopqrstuv',
                  revision: 1,
                  presentedAt: '2026-09-14T10:00:00.000Z',
                },
              },
              expiresAt: new Date(Date.now() + 60_000),
            }),
          );
        },
        assertDeterministic: () => expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled(),
      },
    ])('runs $name exactly once regardless of the shadow proposal', async (scenario) => {
      const deps = buildMockDeps();
      scenario.arrange();
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        policyOutcome: 'allowed_shadow',
        proposedAction: 'out_of_scope',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: scenario.rawMessage }), deps);

      expect(mockObserveSemanticRoutingExecute).toHaveBeenCalledOnce();
      scenario.assertDeterministic();
    });
  });

  describe('enabled semantic control actions', () => {
    it.each([
      'EXPENSE_RECEIVING',
      'EXPENSE_CLARIFYING',
      'EXPENSE_REVIEW',
      'EXPENSE_CORRECTING',
    ] as const)(
      'hands natural cancellation in %s to exactly one typed dispatcher',
      async (currentState) => {
        const deps = buildMockDeps();
        const conversationState = buildConversationState({
          revision: '6',
          currentState,
          statePayload: { bounded: true },
        });
        mockGetConversationStateExecute.mockResolvedValue(conversationState);
        mockObserveSemanticRoutingExecute.mockResolvedValue({
          status: 'control_action',
          decision: { action: 'cancel_current_flow' },
          expected: { revision: '6', currentState, expiry: 'unexpired' },
          provenance: { kind: 'semantic_proposal', sourceMessageId: 'msg-42' },
        });

        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: 'mejor dejemos este registro' }),
          deps,
        );

        expect(mockDispatchControlSemanticActionExecute).toHaveBeenCalledOnce();
        expect(mockDispatchControlSemanticActionExecute).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'user-123',
            conversationState,
            decision: { action: 'cancel_current_flow' },
            provenance: { kind: 'semantic_proposal', sourceMessageId: 'msg-42' },
          }),
        );
        expect(mockRecordControlDispatch).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'control_action' }),
          { status: 'cancelled' },
        );
        expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
        expect(mockCorrectExpenseExecute).not.toHaveBeenCalled();
        expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      },
    );

    it.each([null, { immediateUndoExpenseId: 'expense-1' }])(
      'hands inferred undo to confirmation-only dispatch with IDLE payload %j',
      async (statePayload) => {
        const deps = buildMockDeps();
        const conversationState = buildConversationState({ revision: '9', statePayload });
        mockGetConversationStateExecute.mockResolvedValue(conversationState);
        const turn = {
          status: 'control_action' as const,
          decision: { action: 'undo_last_expense' as const },
          expected: { revision: '9', currentState: 'IDLE', expiry: 'unexpired' as const },
          provenance: { kind: 'semantic_proposal' as const, sourceMessageId: 'msg-42' },
        };
        mockObserveSemanticRoutingExecute.mockResolvedValue(turn);
        mockDispatchControlSemanticActionExecute.mockResolvedValue({
          status: 'undo_confirmation_presented',
          pendingExpenseId: 'expense-1',
        });

        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: 'quisiera quitar el último gasto' }),
          deps,
        );

        expect(mockDispatchControlSemanticActionExecute).toHaveBeenCalledOnce();
        expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
        expect(mockRecordControlDispatch).toHaveBeenCalledWith(turn, {
          status: 'undo_confirmation_presented',
          pendingExpenseId: 'expense-1',
        });
      },
    );

    it('renders bounded guidance for a stale control proposal without deterministic fallthrough', async () => {
      const deps = buildMockDeps();
      const conversationState = buildConversationState({
        revision: '6',
        currentState: 'EXPENSE_RECEIVING',
        statePayload: { raw_message: 'Taxi 12 EUR' },
      });
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'control_action',
        decision: { action: 'cancel_current_flow' },
        expected: { revision: '6', currentState: 'EXPENSE_RECEIVING', expiry: 'unexpired' },
        provenance: { kind: 'semantic_proposal', sourceMessageId: 'msg-42' },
      });
      mockDispatchControlSemanticActionExecute.mockResolvedValue({
        status: 'clarification_required',
        reason: 'stale_context',
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        recoveryGuidance(
          { action: expenseCopies.semanticControlGuidance('stale_context') },
          'cancellable',
        ),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockCancelExpenseRegistrationExecute).not.toHaveBeenCalled();
    });

    it.each(['telegram', 'whatsapp'] as const)(
      'renders request-only retry guidance through one typed %s handoff',
      async (channel) => {
        const deps = buildMockDeps();
        const conversationState = buildConversationState({
          revision: '11',
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: { bounded: true },
          expiresAt: new Date(Date.now() + 60_000),
        });
        mockGetConversationStateExecute.mockResolvedValue(conversationState);
        const turn = {
          status: 'control_action' as const,
          decision: { action: 'request_save_retry' as const },
          expected: {
            revision: '11',
            currentState: 'EXPENSE_SAVING_RETRY' as const,
            expiry: 'unexpired' as const,
          },
          provenance: { kind: 'semantic_proposal' as const, sourceMessageId: 'msg-42' },
        };
        mockObserveSemanticRoutingExecute.mockResolvedValue(turn);
        mockDispatchControlSemanticActionExecute.mockResolvedValue({
          status: 'explicit_command_required',
          command: 'reintentar',
        });

        await processMessageJob(
          buildJob({ ...baseJobData, channel, rawMessage: 'probemos guardarlo de nuevo' }),
          deps,
        );

        expect(mockDispatchControlSemanticActionExecute).toHaveBeenCalledOnce();
        expect(mockDispatchControlSemanticActionExecute).toHaveBeenCalledWith(
          expect.objectContaining({ channel, decision: turn.decision, expected: turn.expected }),
        );
        expect(mockSendMessage).toHaveBeenCalledWith(
          baseJobData.externalId,
          expenseCopies.saveRetryRecoveryChoice(),
        );
        expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
        expect(mockStartSpreadsheetReconfigurationExecute).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
        expect(mockRecordControlDispatch).toHaveBeenCalledWith(turn, {
          status: 'explicit_command_required',
          command: 'reintentar',
        });
      },
    );

    it.each(['telegram', 'whatsapp'] as const)(
      'hands semantic reconfiguration to one bounded %s dispatcher',
      async (channel) => {
        const deps = buildMockDeps();
        const conversationState = buildConversationState({
          revision: '12',
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: { bounded: true },
          expiresAt: new Date(Date.now() + 60_000),
        });
        mockGetConversationStateExecute.mockResolvedValue(conversationState);
        const turn = {
          status: 'control_action' as const,
          decision: { action: 'request_reconfiguration' as const },
          expected: {
            revision: '12',
            currentState: 'EXPENSE_SAVING_RETRY' as const,
            expiry: 'unexpired' as const,
          },
          provenance: { kind: 'semantic_proposal' as const, sourceMessageId: 'msg-43' },
        };
        mockObserveSemanticRoutingExecute.mockResolvedValue(turn);
        mockDispatchControlSemanticActionExecute.mockResolvedValue({
          status: 'reconfiguration_started',
        });

        await processMessageJob(
          buildJob({ ...baseJobData, channel, rawMessage: 'revisemos la planilla' }),
          deps,
        );

        expect(mockDispatchControlSemanticActionExecute).toHaveBeenCalledOnce();
        expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
        expect(mockStartSpreadsheetReconfigurationExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockRecordControlDispatch).toHaveBeenCalledWith(turn, {
          status: 'reconfiguration_started',
        });
      },
    );
  });

  describe('enabled semantic file selection', () => {
    const fileState = () =>
      buildConversationState({
        revision: '7',
        currentState: 'ONBOARDING_FILE',
        statePayload: {
          fileList: [
            {
              id: 'provider-file-1',
              name: 'Gastos 2026',
              mimeType: 'application/vnd.google-apps.spreadsheet',
              modifiedAt: '2026-09-17T10:00:00.000Z',
            },
          ],
        },
      });

    it('dispatches one typed handoff and does not run the lexical file handler', async () => {
      const deps = buildMockDeps();
      const conversationState = fileState();
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'option_selection',
        decision: { action: 'select_option', userReference: 'el de gastos' },
        expected: { revision: '7', currentState: 'ONBOARDING_FILE', expiry: 'unexpired' },
        snapshot: {
          revision: '7',
          state: 'ONBOARDING_FILE',
          substep: null,
          options: [{ position: 1, label: 'Gastos 2026' }],
        },
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'el de gastos' }), deps);

      expect(mockObserveSemanticRoutingExecute).toHaveBeenCalledOnce();
      expect(mockDispatchOptionSelectionExecute).toHaveBeenCalledOnce();
      expect(mockDispatchOptionSelectionExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationState,
          decision: { action: 'select_option', userReference: 'el de gastos' },
        }),
      );
      expect(mockHandleSpreadsheetFileSelectionExecute).not.toHaveBeenCalled();
      expect(mockRecordOptionDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'option_selection' }),
        { status: 'selected', target: 'file' },
      );
    });

    it('sends bounded option guidance and performs no deterministic handoff when unresolved', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(fileState());
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'option_selection',
        decision: { action: 'select_option', userReference: 'gastos' },
        expected: { revision: '7', currentState: 'ONBOARDING_FILE', expiry: 'unexpired' },
        snapshot: {
          revision: '7',
          state: 'ONBOARDING_FILE',
          substep: null,
          options: [{ position: 1, label: 'Gastos 2026' }],
        },
      });
      mockDispatchOptionSelectionExecute.mockResolvedValue({
        status: 'clarification_required',
        reason: 'ambiguous_reference',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'gastos' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        recoveryGuidance({ action: onboardingCopies.ambiguousFileReference() }, 'cancellable'),
      );
      expect(mockHandleSpreadsheetFileSelectionExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });
  });

  describe('enabled semantic sheet selection', () => {
    const sheetState = () =>
      buildConversationState({
        revision: '8',
        currentState: 'ONBOARDING_SHEET',
        statePayload: {
          selectedFileId: 'provider-file-1',
          selectedFileName: 'Gastos 2026',
          provider: 'google',
          sheetList: [{ name: 'Movimientos', index: 0 }],
        },
      });

    it('dispatches one typed sheet handoff without running the lexical sheet handler', async () => {
      const deps = buildMockDeps();
      const conversationState = sheetState();
      mockGetConversationStateExecute.mockResolvedValue(conversationState);
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'option_selection',
        decision: { action: 'select_option', userReference: 'la de movimientos' },
        expected: { revision: '8', currentState: 'ONBOARDING_SHEET', expiry: 'unexpired' },
        snapshot: {
          revision: '8',
          state: 'ONBOARDING_SHEET',
          substep: null,
          options: [{ position: 1, label: 'Movimientos' }],
        },
      });
      mockDispatchOptionSelectionExecute.mockResolvedValue({
        status: 'selected',
        target: 'sheet',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'la de movimientos' }), deps);

      expect(mockDispatchOptionSelectionExecute).toHaveBeenCalledOnce();
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
      expect(mockRecordOptionDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'option_selection' }),
        { status: 'selected', target: 'sheet' },
      );
    });

    it.each([
      ['ambiguous_reference', onboardingCopies.ambiguousSheetReference()],
      ['not_found', onboardingCopies.sheetReferenceNotFound()],
      ['stale_context', onboardingCopies.staleSheetReference()],
    ] as const)(
      'sends bounded %s sheet guidance without a lexical effect',
      async (reason, copy) => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(sheetState());
        mockObserveSemanticRoutingExecute.mockResolvedValue({
          status: 'option_selection',
          decision: { action: 'select_option', userReference: 'movimientos' },
          expected: { revision: '8', currentState: 'ONBOARDING_SHEET', expiry: 'unexpired' },
          snapshot: {
            revision: '8',
            state: 'ONBOARDING_SHEET',
            substep: null,
            options: [{ position: 1, label: 'Movimientos' }],
          },
        });
        mockDispatchOptionSelectionExecute.mockResolvedValue({
          status: 'clarification_required',
          reason,
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'movimientos' }), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          recoveryGuidance({ action: copy }, 'cancellable'),
        );
        expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      },
    );
  });

  describe('EXPENSE_UNDO_CONFIRMING state', () => {
    it('deletes only through the presented confirm control and returns to IDLE', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(presentedUndoState());

      await processMessageJob(
        buildJob({ ...baseJobData, ...undoConfirmJob(PRESENTED_BINDING) }),
        deps,
      );

      expect(mockUndoLastExpenseExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'confirm',
        pendingExpenseId: 'expense-1',
        authorization: {
          kind: 'control',
          operationId: PRESENTED_BINDING.operationId,
          revision: PRESENTED_BINDING.revision,
          receivedAt: baseJobData.receivedAt,
          sourceMessageId: baseJobData.externalMessageId,
        },
      });
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.undoDeleted('Café', 4.5, 'EUR'),
      );
    });

    it('rejects a confirm control from a superseded binding revision', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(presentedUndoState());

      await processMessageJob(
        buildJob({
          ...baseJobData,
          ...undoConfirmJob({ ...PRESENTED_BINDING, revision: PRESENTED_BINDING.revision + 1 }),
        }),
        deps,
      );

      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.staleFinancialAction(),
      );
    });

    it('treats written confirmation on Telegram as guidance and never deletes', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(presentedUndoState());

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.undoPendingGuidance(),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('re-presents a legacy undo offer and does not consume the triggering confirmation', async () => {
      const deps = buildMockDeps();
      const expiresAt = new Date(Date.now() + 60_000);
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_UNDO_CONFIRMING',
          statePayload: { pendingExpenseId: 'expense-1' },
          expiresAt,
        }),
      );
      mockUndoLastExpenseExecute.mockResolvedValue({
        status: 'confirmation_required',
        expense: {
          id: 'expense-1',
          concepto: 'Café',
          monto: 4.5,
          moneda: 'EUR',
          savedAt: new Date('2026-09-12T10:00:00.000Z'),
        },
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

      expect(mockUndoLastExpenseExecute).toHaveBeenCalledOnce();
      expect(mockUndoLastExpenseExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'request',
        provenance: 'deterministic_command',
      });
      expect(mockTransitionStateExecute).toHaveBeenCalledTimes(2);
      expect(mockTransitionStateExecute).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: 'user-123',
          targetState: 'EXPENSE_UNDO_CONFIRMING',
        }),
      );
      expect(mockTransitionStateExecute.mock.calls[0]?.[0].expiresAt).toBeInstanceOf(Date);
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '123456789',
        expenseCopies.undoDeleted('Café', 4.5, 'EUR'),
      );
    });

    it('cancels without invoking the undo use case', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_UNDO_CONFIRMING',
          statePayload: { pendingExpenseId: 'expense-1' },
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);

      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      const cancellationInput = mockCancelConversationFlowExecute.mock.calls[0]?.[0] as {
        state: ConversationState;
      };
      expect(cancellationInput.state.currentState).toBe('EXPENSE_UNDO_CONFIRMING');
    });
  });

  describe('EXPENSE_REVIEW legacy WhatsApp state', () => {
    const legacyReviewJob = (input: Partial<ProcessMessageJobData> = {}) =>
      buildJob({ ...baseJobData, ...input, channel: 'whatsapp' });
    it('removes only the immediate grant when the Telegram control undoes it during review', async () => {
      const deps = buildMockDeps();
      const reviewPayload = buildReviewStatePayload({ immediateUndoExpenseId: EXPENSE_ID });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: reviewPayload,
          expiresAt: new Date('2026-08-02T10:10:00Z'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, ...immediateUndoJob() }), deps);

      const { immediateUndoExpenseId: _consumed, ...remaining } = reviewPayload;
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'EXPENSE_REVIEW',
        payload: remaining,
        expiresAt: new Date('2026-08-02T10:10:00Z'),
      });
      expect(mockUndoLastExpenseExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'request',
        provenance: 'typed_control',
        immediateExpenseId: EXPENSE_ID,
      });
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
    });

    it('does not let written undo delete from an open Telegram review', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload({ immediateUndoExpenseId: EXPENSE_ID }),
          expiresAt: new Date('2026-08-02T10:10:00Z'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'deshacer' }), deps);

      expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
    });
    it('routes an exact payment selection through the bound resolution use case', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload({
        paymentMethodSelection: {
          status: 'unresolved',
          sourceConfigId: 'config-1',
          paymentMethodId: null,
          canonicalName: null,
          unresolvedRaw: 'Mastercard',
        },
        extracted: {
          monto: 850,
          moneda: 'ARS',
          categoriaRaw: 'café',
          subcategoriaRaw: null,
          fechaRaw: '2026-07-25',
          medioPago: 'Mastercard',
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
      });
      const observed = buildConversationState({
        currentState: 'EXPENSE_REVIEW',
        statePayload: payload,
      });
      mockGetConversationStateExecute.mockResolvedValue(observed);
      const resolvePayment = vi.fn().mockResolvedValue({
        status: 'updated',
        payload: {
          ...payload,
          paymentMethodSelection: {
            status: 'matched',
            sourceConfigId: 'config-1',
            paymentMethodId: 'visa-id',
            canonicalName: 'Visa',
            unresolvedRaw: null,
          },
        },
        added: false,
      });
      deps.resolveExpensePaymentMethod = { execute: resolvePayment } as unknown as NonNullable<
        MessageWorkerDeps['resolveExpensePaymentMethod']
      >;
      vi.spyOn(deps.transitionState, 'currentState').mockReturnValue(observed);
      await processMessageJob(
        legacyReviewJob({ ...baseJobData, rawMessage: 'medio de pago: Visa' }),
        deps,
      );
      expect(resolvePayment).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          action: { kind: 'select', name: 'Visa' },
          expected: {
            revision: observed.revision,
            currentState: 'EXPENSE_REVIEW',
            expiry: 'unexpired',
          },
        }),
      );
      expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
    });
    it('consumes queued-review immediate eligibility and forwards its exact expense ID', async () => {
      const deps = buildMockDeps();
      const reviewPayload = buildReviewStatePayload({ immediateUndoExpenseId: 'expense-1' });
      const consumedPayload = { ...reviewPayload };
      delete consumedPayload.immediateUndoExpenseId;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: reviewPayload,
          expiresAt: new Date('2026-08-02T10:10:00Z'),
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'deshacer' }), deps);

      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'EXPENSE_REVIEW',
        payload: consumedPayload,
        expiresAt: new Date('2026-08-02T10:10:00Z'),
      });
      expect(mockUndoLastExpenseExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      });
      expect(mockTransitionStateExecute.mock.invocationCallOrder[0]!).toBeLessThan(
        mockUndoLastExpenseExecute.mock.invocationCallOrder[0]!,
      );
      expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
    });

    it('keeps correction routing ahead of queue admission', async () => {
      const deps = buildMockDeps();
      mockClassifyFreeTextExpenseIntentExecute.mockReturnValue({ kind: 'expense-like' });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(
        legacyReviewJob({ ...baseJobData, rawMessage: 'no, fueron 15' }),
        deps,
      );

      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith(
        expect.objectContaining({ rawMessage: 'no, fueron 15' }),
      );
    });

    it('delegates an additional expense to queue admission without mutating the active review', async () => {
      const deps = buildMockDeps();
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({
        status: 'expense_queued',
        pendingCount: 1,
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'Taxi 12 EUR' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith(
        expect.objectContaining({ rawMessage: 'Taxi 12 EUR' }),
      );
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
        '123456789',
        expenseCopies.expenseQueued(1),
      );
    });

    it('reports a full queue without changing the active review', async () => {
      const deps = buildMockDeps();
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({
        status: 'queue_full',
        pendingCount: 2,
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'Taxi 12 EUR' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.expenseQueueFull());
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('delegates a standard text confirmation to the application resolver', async () => {
      const deps = buildMockDeps();
      const hierarchyPayload = buildReviewStatePayload({
        extracted: {
          monto: 850,
          moneda: 'ARS',
          categoriaRaw: 'comida',
          subcategoriaRaw: 'Restaurante',
          fechaRaw: '2026-07-25',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'alta',
        },
        resolvedCategoryId: 'category-food',
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'subcategory-restaurant',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: hierarchyPayload,
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'sí' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: 'sí',
        payload: hierarchyPayload,
        chatId: '123456789',
        channel: 'whatsapp',
        receivedAt: baseJobData.receivedAt,
        sourceMessageId: baseJobData.externalMessageId,
      });
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('normalizes a legacy review before confirmation', async () => {
      const deps = buildMockDeps();
      const legacyPayload = buildReviewStatePayload();
      delete legacyPayload.resolvedSubcategory;
      delete legacyPayload.resolvedSubcategoryId;
      delete legacyPayload.subcategoryStatus;
      delete legacyPayload.subcategoryEnabled;
      const extracted = legacyPayload.extracted as Record<string, unknown>;
      delete extracted.subcategoriaRaw;
      delete extracted.confianzaSubcategoria;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: legacyPayload,
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'sí' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: 'sí',
        payload: buildReviewStatePayload(),
        chatId: '123456789',
        channel: 'whatsapp',
        receivedAt: baseJobData.receivedAt,
        sourceMessageId: baseJobData.externalMessageId,
      });
    });

    it('logs and safely resets a malformed review before text resolution', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValue(buildConversationState())
        .mockResolvedValueOnce(
          buildConversationState({
            currentState: 'EXPENSE_REVIEW',
            statePayload: { rawMessage: 'incomplete' },
          }),
        );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'sí' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).not.toHaveBeenCalled();
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'INVALID_REVIEW_PAYLOAD', userId: 'user-123' }),
      );
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
      });
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.fallbackError());
    });

    it('delegates a regional text confirmation to the application resolver', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'órale' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith(
        expect.objectContaining({ rawMessage: 'órale' }),
      );
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('delegates text cancellation to the application resolver', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith(
        expect.objectContaining({ rawMessage: 'cancelar' }),
      );
    });

    it('asks for clarification on ambiguous response', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({ status: 'not_interpretable' });

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'maybe' }), deps);

      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledTimes(1);
      expect(mockCorrectExpenseExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.ambiguousResponse());
    });

    it('applies the reported multi-field correction without queueing it', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: payload,
        }),
      );
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({
        status: 'corrected',
        payload: {
          ...payload,
          extracted: {
            ...(payload.extracted as Record<string, unknown>),
            monto: 35,
            moneda: 'EUR',
            categoriaRaw: 'transporte',
          },
          resolvedCategory: 'Transporte',
        },
      });

      await processMessageJob(
        legacyReviewJob({
          ...baseJobData,
          rawMessage: 'eran 35 EUR y la categoria es transporte',
        }),
        deps,
      );

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'eran 35 EUR y la categoria es transporte',
          channel: 'whatsapp',
        }),
      );
      expect(mockCorrectExpenseExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Monto: 35 EUR');
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Categoría: Transporte');
    });

    it('completes the reported correction and follow-up sequence without hanging or switching language', async () => {
      const deps = buildMockDeps();
      const originalPayload = buildReviewStatePayload({
        rawMessage: 'Pague 30 euros por taxi',
        extracted: {
          monto: 30,
          moneda: 'EUR',
          categoriaRaw: 'transporte',
          subcategoriaRaw: null,
          fechaRaw: null,
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'nula',
        },
        resolvedCategory: 'Transporte',
      });
      const correctedPayload = buildReviewStatePayload({
        ...originalPayload,
        extracted: {
          ...(originalPayload.extracted as Record<string, unknown>),
          monto: 35,
          moneda: 'EUR',
          categoriaRaw: 'transporte',
        },
        resolvedCategory: 'Transporte',
      });
      mockGetConversationStateExecute
        .mockResolvedValueOnce(
          buildConversationState({
            currentState: 'EXPENSE_REVIEW',
            statePayload: originalPayload,
          }),
        )
        .mockResolvedValueOnce(
          buildConversationState({
            currentState: 'EXPENSE_REVIEW',
            statePayload: correctedPayload,
          }),
        );
      mockResolveExpenseReviewReplyExecute
        .mockResolvedValueOnce({ status: 'corrected', payload: correctedPayload })
        .mockResolvedValueOnce({ status: 'not_interpretable', pendingCount: 0 });

      await processMessageJob(
        legacyReviewJob({
          ...baseJobData,
          externalMessageId: 'msg-correction',
          rawMessage: 'eran 35 EUR y la categoria es transporte',
        }),
        deps,
      );
      await processMessageJob(
        legacyReviewJob({
          ...baseJobData,
          externalMessageId: 'msg-follow-up',
          rawMessage: 'y?',
        }),
        deps,
      );

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledTimes(2);
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledTimes(2);
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Monto: 35 EUR');
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Categoría: Transporte');
      expect(mockSendMessage.mock.calls[1]?.[1]).toBe(expenseCopies.ambiguousResponse());
      expect(mockSendMessage.mock.calls.flat().join('\n')).not.toMatch(
        /You still have|Shall we confirm|more in the queue/,
      );
    });

    it('renders the queue-aware reminder in Spanish when a real pending expense exists', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({
        status: 'not_interpretable',
        pendingCount: 1,
      });

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'y?' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        'Todavía tenés un gasto pendiente de confirmación y 1 más en la cola.\n\n¿Querés confirmar o corregir el actual?\n\nEscribí cancelar si quieres salir.',
      );
    });

    it('keeps the review state and sends the ambiguity prompt when direct correction is not interpretable', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: payload,
        }),
      );
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({ status: 'not_interpretable' });

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: '🤔' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledTimes(1);
      expect(mockCorrectExpenseExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.ambiguousResponse());
    });

    it('sends one guidance message for a rejected direct child correction', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_REVIEW', statePayload: payload }),
      );
      const rejection = {
        status: 'invalid_subcategory' as const,
        parentCategory: 'Comida',
        attemptedSubcategory: 'Peajes',
        allowedSubcategories: ['Restaurante', 'Supermercado'],
      };
      mockResolveExpenseReviewReplyExecute.mockResolvedValue(rejection);

      await processMessageJob(
        legacyReviewJob({ ...baseJobData, rawMessage: 'la subcategoría es Peajes' }),
        deps,
      );

      expect(mockSendMessage).toHaveBeenCalledOnce();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.invalidSubcategory(rejection),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
    });

    it('starts a guarded category choice without saving the reviewed expense', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      const observed = buildConversationState({
        currentState: 'EXPENSE_REVIEW',
        statePayload: payload,
      });
      mockGetConversationStateExecute.mockResolvedValue(observed);
      vi.spyOn(deps.transitionState, 'currentState').mockReturnValue(observed);
      const choice = {
        _type: 'ExpenseCategoryChoice' as const,
        choiceId: 'choice-1',
        stage: 'choose' as const,
        attemptedName: 'Mascotas',
        suggestedName: null,
        sourceConfigId: 'sheet-1',
        baseline: {
          categories: [{ id: 'cat-1', name: 'Comida', normalizedName: 'comida', isActive: true }],
          subcategories: [],
        },
        original: payload,
        proposed: payload,
        correctionCycles: 0,
      };
      const start = vi.fn().mockResolvedValue({ status: 'choose', choice });
      deps.resolveExpenseCategoryChoice = { start } as unknown as NonNullable<
        MessageWorkerDeps['resolveExpenseCategoryChoice']
      >;
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({
        status: 'unresolved_category',
        attemptedName: 'Mascotas',
        suggestedName: null,
        candidates: ['Comida'],
        sourceConfigId: 'sheet-1',
        payload,
        correctionCycles: 0,
      });

      await processMessageJob(
        legacyReviewJob({ ...baseJobData, rawMessage: 'categoría: Mascotas' }),
        deps,
      );

      expect(start).toHaveBeenCalledOnce();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.categoryChoice(choice),
      );
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
    });

    it('re-presents one hierarchy-aware summary after zero-amount confirmation', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload({
        rawMessage: 'Cafe 0',
        extracted: {
          monto: 0,
          moneda: 'ARS',
          categoriaRaw: 'café',
          subcategoriaRaw: 'Restaurante',
          fechaRaw: '2026-07-25',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'alta',
        },
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'subcategory-1',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
        awaitingZeroConfirmation: true,
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: payload,
        }),
      );
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({ status: 'corrected', payload });

      await processMessageJob(legacyReviewJob({ ...baseJobData, rawMessage: 'sí' }), deps);

      expect(mockResolveExpenseReviewReplyExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'sí',
          chatId: '123456789',
        }),
      );
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Subcategoría: Restaurante');
    });

    it('re-presents one legacy review without adding a subcategory line', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      delete payload.resolvedSubcategory;
      delete payload.resolvedSubcategoryId;
      delete payload.subcategoryStatus;
      delete payload.subcategoryEnabled;
      const extracted = payload.extracted as Record<string, unknown>;
      delete extracted.subcategoriaRaw;
      delete extracted.confianzaSubcategoria;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_REVIEW', statePayload: payload }),
      );
      mockResolveExpenseReviewReplyExecute.mockResolvedValue({ status: 'corrected', payload });

      await processMessageJob(
        legacyReviewJob({ ...baseJobData, rawMessage: 'mantenelo así' }),
        deps,
      );

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      const text = mockSendMessage.mock.calls[0]?.[1] as string;
      expect(text).toContain('Categoría: Comida');
      expect(text).not.toContain('Subcategoría:');
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('resolves confirm callback via inline button', async () => {
      const deps = buildMockDeps();
      const hierarchyPayload = buildReviewStatePayload({
        extracted: {
          monto: 850,
          moneda: 'ARS',
          categoriaRaw: 'comida',
          subcategoriaRaw: 'Restaurante',
          fechaRaw: '2026-07-25',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'alta',
        },
        resolvedCategoryId: 'category-food',
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'subcategory-restaurant',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: hierarchyPayload,
        }),
      );

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '', callbackData: { action: 'confirm' } }),
        deps,
      );

      expect(mockResolveExpenseSummaryActionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'confirm',
        chatId: '123456789',
        channel: 'telegram',
        authorization: {
          kind: 'callback',
          callbackData: { action: 'confirm' },
          receivedAt: baseJobData.receivedAt,
          sourceMessageId: baseJobData.externalMessageId,
        },
      });
    });

    it('resolves cancel callback via inline button', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '', callbackData: { action: 'cancel' } }),
        deps,
      );

      expect(mockResolveExpenseSummaryActionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'cancel',
        chatId: '123456789',
        cancellationSource: 'callback',
        channel: 'telegram',
        authorization: {
          kind: 'callback',
          callbackData: { action: 'cancel' },
          receivedAt: baseJobData.receivedAt,
          sourceMessageId: baseJobData.externalMessageId,
        },
      });
    });

    it('resolves correct callback via inline button', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_REVIEW',
          statePayload: buildReviewStatePayload(),
        }),
      );

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '', callbackData: { action: 'correct' } }),
        deps,
      );

      expect(mockResolveExpenseSummaryActionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        action: 'correct',
        chatId: '123456789',
        channel: 'telegram',
        authorization: {
          kind: 'callback',
          callbackData: { action: 'correct' },
          receivedAt: baseJobData.receivedAt,
          sourceMessageId: baseJobData.externalMessageId,
        },
      });
    });
  });

  describe('EXPENSE_CORRECTING state', () => {
    it('keeps a new expense-like reply inside the pending category choice', async () => {
      const deps = buildMockDeps();
      const review = buildReviewStatePayload();
      const choice = {
        _type: 'ExpenseCategoryChoice',
        choiceId: 'choice-1',
        stage: 'choose',
        attemptedName: 'Mascotas',
        suggestedName: null,
        sourceConfigId: 'sheet-1',
        baseline: { categories: [], subcategories: [] },
        original: review,
        proposed: review,
        correctionCycles: 0,
      };
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: choice,
        }),
      );
      const reply = vi.fn().mockResolvedValue({ status: 'invalid' });
      deps.resolveExpenseCategoryChoice = { reply } as unknown as NonNullable<
        MessageWorkerDeps['resolveExpenseCategoryChoice']
      >;

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Taxi 12 EUR' }), deps);

      expect(reply).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
    });

    it('rejects an old review callback while a category choice is pending', async () => {
      const deps = buildMockDeps();
      const review = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCategoryChoice',
            choiceId: 'choice-1',
            stage: 'choose',
            attemptedName: 'Mascotas',
            suggestedName: null,
            sourceConfigId: 'sheet-1',
            baseline: { categories: [], subcategories: [] },
            original: review,
            proposed: review,
            correctionCycles: 0,
          },
        }),
      );
      const reply = vi.fn();
      deps.resolveExpenseCategoryChoice = { reply } as unknown as NonNullable<
        MessageWorkerDeps['resolveExpenseCategoryChoice']
      >;

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '', callbackData: { action: 'confirm' } }),
        deps,
      );

      expect(reply).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.noActiveReview());
    });

    it('cancels before correction handling', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: { _type: 'ExpenseCorrectionState' },
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'salir' }), deps);

      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledWith(
        expect.objectContaining({ currentState: 'EXPENSE_CORRECTING', source: 'text' }),
      );
      expect(mockCorrectExpenseExecute).not.toHaveBeenCalled();
    });

    it('routes correction messages through CorrectExpenseUseCase and presents one summary', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload,
            correctionCycles: 2,
            pendingHighAmountConfirmation: false,
          },
        }),
      );
      mockCorrectExpenseExecute.mockResolvedValue({ status: 'corrected', payload });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'ponlo en transporte' }),
        deps,
      );

      expect(mockCorrectExpenseExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          rawMessage: 'ponlo en transporte',
        }),
      );
      const correctingInput = mockCorrectExpenseExecute.mock.calls[0]?.[0] as {
        state: { correctionCycles: number };
      };
      expect(correctingInput.state.correctionCycles).toBe(2);
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['la categoria es regalos', { action: 'request_clarification', reason: 'ambiguous_intent' }],
      ['lo pague con tarjeta de credito', { action: 'out_of_scope' }],
    ] as const)(
      'applies "%s" through the correction parser when the enabled router only offers guidance',
      async (rawMessage, decision) => {
        const deps = buildMockDeps();
        const payload = buildReviewStatePayload();
        const correcting = buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          expiresAt: new Date(Date.now() + 600_000),
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload,
            correctionCycles: 1,
            pendingHighAmountConfirmation: false,
          },
        });
        mockGetConversationStateExecute.mockResolvedValue(correcting);
        mockCorrectExpenseExecute.mockResolvedValue({ status: 'corrected', payload });
        const decide = vi.fn().mockResolvedValue(buildProposedRouterResult(decision));
        const record = vi.fn();
        deps.observeSemanticRouting = new ObserveSemanticRouting({
          policy: new Sha256SemanticRoutingPolicy({
            stateModes: { EXPENSE_CORRECTING: 'enabled' },
            cohortPercent: 100,
            shadowSamplePercent: 100,
            cohortSeed: 'correction-loop-test',
          }),
          projector: new ProjectSemanticRouterInput(),
          router: { decide },
          snapshotValidator: {
            execute: vi.fn().mockResolvedValue({ status: 'current', state: correcting }),
          },
          telemetry: { record },
        });
        deps.deterministicRoutingPolicy = new CurrentDeterministicRoutingPolicy(
          new ClassifyFreeTextExpenseIntent(),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);

        expect(decide).toHaveBeenCalledOnce();
        expect(record).toHaveBeenCalledWith(
          expect.objectContaining({ policyOutcome: 'deferred_to_deterministic' }),
        );
        expect(mockCorrectExpenseExecute).toHaveBeenCalledWith(
          expect.objectContaining({ rawMessage }),
        );
        expect(mockSendMessage).not.toHaveBeenCalledWith(
          baseJobData.externalId,
          expect.stringContaining('¿Qué querés corregir?'),
        );
      },
    );

    it('queues a typed new expense without mutating the active correction', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload,
            correctionCycles: 2,
            pendingHighAmountConfirmation: false,
          },
        }),
      );
      mockCorrectExpenseExecute.mockResolvedValue({ status: 'new_expense' });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Taxi 12 EUR' }), deps);

      expect(mockQueuePendingExpenseExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: 'Taxi 12 EUR',
        channel: 'telegram',
      });
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
        '123456789',
        expenseCopies.expenseQueued(1),
      );
    });

    it('sends the cycle-limit copy and does not present another summary', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload,
            correctionCycles: 5,
          },
        }),
      );
      mockCorrectExpenseExecute.mockResolvedValue({ status: 'cycle_limit', payload });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'otra corrección' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.correctionCycleLimitReached(),
      );
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
    });

    it('sends the ambiguity copy without changing data for an uninterpretable correction', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload,
            correctionCycles: 1,
          },
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'uh-huh' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.ambiguousResponse());
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('sends one guidance message for a rejected inline child correction', async () => {
      const deps = buildMockDeps();
      const payload = buildReviewStatePayload();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload,
            correctionCycles: 2,
            pendingHighAmountConfirmation: false,
          },
        }),
      );
      const rejection = {
        status: 'invalid_subcategory' as const,
        parentCategory: 'Comida',
        attemptedSubcategory: 'Peajes',
        allowedSubcategories: ['Restaurante'],
      };
      mockCorrectExpenseExecute.mockResolvedValue(rejection);

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'la subcategoría es Peajes' }),
        deps,
      );

      expect(mockSendMessage).toHaveBeenCalledOnce();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.invalidSubcategory(rejection),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
    });

    it('recovers an invalid correction state and logs the validation failure', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValue(buildConversationState())
        .mockResolvedValueOnce(
          buildConversationState({
            currentState: 'EXPENSE_CORRECTING',
            statePayload: {
              _type: 'ExpenseCorrectionState',
              payload: { invalid: true },
              correctionCycles: 0,
            },
          }),
        );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'corrige el monto' }), deps);

      expect(mockCorrectExpenseExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
      });
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({
          endpoint: 'handleExpenseCorrection',
          code: 'INVALID_CORRECTION_PAYLOAD',
          userId: 'user-123',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.fallbackError());
    });

    it('presents a high-amount correction once and keeps it unsaved for confirmation', async () => {
      const deps = buildMockDeps();
      const basePayload = buildReviewStatePayload();
      const payload = buildReviewStatePayload({
        extracted: {
          ...(basePayload.extracted as Record<string, unknown>),
          monto: 1500,
        },
      });
      deps.generateExpenseSummary = new GenerateExpenseSummaryUseCase(
        {
          findAverageAmountByUserId: vi.fn().mockResolvedValue(100),
        },
        10,
      );
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload: basePayload,
            correctionCycles: 0,
          },
        }),
      );
      mockCorrectExpenseExecute.mockResolvedValue({
        status: 'high_amount_confirmation',
        payload,
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'fueron 1500' }), deps);

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Monto inusualmente alto');
      expect(mockSendMessage.mock.calls[0]?.[1]).toContain('Monto: 1500 ARS');
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('presents exactly one updated summary for an atomic multi-field correction', async () => {
      const deps = buildMockDeps();
      const basePayload = buildReviewStatePayload();
      const payload = buildReviewStatePayload({
        extracted: {
          ...(basePayload.extracted as Record<string, unknown>),
          monto: 15,
          moneda: 'EUR',
          categoriaRaw: 'transporte',
          fechaRaw: '2026-07-28',
        },
        resolvedDate: '2026-07-28',
        resolvedCategory: 'Transporte',
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CORRECTING',
          statePayload: {
            _type: 'ExpenseCorrectionState',
            payload: basePayload,
            correctionCycles: 0,
          },
        }),
      );
      mockCorrectExpenseExecute.mockResolvedValue({ status: 'corrected', payload });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: '15 euros en transporte el 28 de julio' }),
        deps,
      );

      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      const summary = mockSendMessage.mock.calls[0]?.[1] as string;
      expect(summary).toContain('Monto: 15 EUR');
      expect(summary).toContain('Categoría: Transporte');
      expect(summary).toContain('Fecha: 2026-07-28');
    });
  });

  describe('EXPENSE_CLARIFYING state', () => {
    it('cancels before clarification handling', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'para' }), deps);

      expect(mockCancelExpenseRegistrationExecute).toHaveBeenCalledWith(
        expect.objectContaining({ currentState: 'EXPENSE_CLARIFYING', source: 'text' }),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('delegates one hierarchy-aware summary when clarification resolves', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Cafe 850',
          extracted: {
            monto: '850',
            moneda: 'ARS',
            subcategoriaRaw: 'Cafetería',
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'baja',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Comida',
          resolvedCategoryId: 'category-1',
          categoryStatus: 'confirmed',
          resolvedSubcategory: 'Cafetería',
          resolvedSubcategoryId: 'subcategory-1',
          subcategoryStatus: 'ambiguous',
          subcategoryEnabled: true,
        },
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '850 pesos' }), deps);

      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Cafe 850 pesos',
          channel: 'telegram',
        }),
      );
      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('Resumen del gasto');
      expect(sentText).toContain('Subcategoría: Cafetería (¿correcto?)');
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
    });

    it('surfaces ambiguity hint in the updated summary', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Cafe o cine',
          extracted: {
            monto: 850,
            moneda: 'ARS',
            subcategoriaRaw: null,
            confianzaCategoria: 'baja',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Ocio',
          categoryStatus: 'ambiguous',
        },
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '850 pesos' }), deps);

      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('Resumen del gasto');
      expect(sentText).toContain('(¿correcto?)');
    });

    it('asks again when clarification still needs more info', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'moneda',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '850' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationCurrency(),
      );
    });

    it('sends unavailable copy when registerExpense is null', async () => {
      const deps = buildMockDeps();
      deps.registerExpense = null;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '850' }), deps);

      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.expenseRegistrationUnavailable(),
      );
    });

    it('cancels previous clarification and processes a new expense', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Pagué 30 euros por el café',
          extracted: {
            monto: 30,
            moneda: 'EUR',
            subcategoriaRaw: null,
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-01-15',
          resolvedCategory: 'Comida',
          categoryStatus: 'confirmed',
        },
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Pagué 30 euros por el café' }),
        deps,
      );

      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationInterrupted(),
      );
      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Pagué 30 euros por el café',
          channel: 'telegram',
        }),
      );
      const sentText = mockSendMessage.mock.calls[
        mockSendMessage.mock.calls.length - 1
      ]![1] as string;
      expect(sentText).toContain('Resumen del gasto');
    });

    it('reformulates the currency question when the user answers invalidly', async () => {
      const deps = buildMockDeps();
      mockUserProfileGetDefaultCurrency.mockResolvedValue('ARS');
      mockFindRecentCurrenciesByUserId.mockResolvedValue(['USD', 'EUR']);
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('moneda', 'Gasté 100'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'no sé' }), deps);

      expect(mockUserProfileGetDefaultCurrency).toHaveBeenCalledWith('user-123');
      expect(mockFindRecentCurrenciesByUserId).toHaveBeenCalledWith('user-123', 5);
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        '¿El gasto fue en pesos argentinos (ARS), dólares (USD) o euros (EUR)?\n\nEscribí cancelar si quieres salir.',
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('reformulates the amount question when the user answers invalidly', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe en euros'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'ni idea' }), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationAmount(),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('treats a short amount+currency pair as a clarification answer', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'moneda',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '850 pesos' }), deps);

      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Cafe 850 pesos',
          channel: 'telegram',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationCurrency(),
      );
    });
  });

  describe('ONBOARDING states', () => {
    it('preserves the reconnect-only flag when empezar launches OAuth', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_START',
          statePayload: { promptShown: true, reauthorizationOnly: true },
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'empezar' }), deps);

      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: 'empezar',
        externalId: '123456789',
        channel: 'telegram',
        reauthorizationOnly: true,
      });
    });

    it('delegates recovery empezar to InitiateCloudConnection without expense interpretation', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_START',
          statePayload: { promptShown: true },
        }),
      );
      mockInitiateCloudConnectionExecute.mockResolvedValue({
        nextState: 'ONBOARDING_DRIVE',
        message: 'Auth link sent.',
      });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'empezar' }), deps);

      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        rawMessage: 'empezar',
        externalId: '123456789',
        channel: 'telegram',
      });
      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledTimes(1);
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockClassifyFreeTextExpenseIntentExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('sends welcome prompt and marks promptShown on first ONBOARDING_START interaction', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_START',
          statePayload: { promptShown: false },
        }),
      );

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockSendMessage).toHaveBeenCalledWith('123456789', onboardingCopies.welcomePrompt());
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_START',
        payload: { promptShown: true },
      });
      expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
    });

    it('falls back to placeholder when ONBOARDING_START and InitiateCloudConnection is not wired', async () => {
      const deps = buildMockDeps();
      deps.initiateCloudConnection = null;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_START',
          statePayload: { promptShown: true },
        }),
      );

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        onboardingCopies.onboardingPlaceholder(),
      );
      expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
    });

    describe('ONBOARDING_DRIVE', () => {
      it.each(['cancelar', 'cancel'])(
        'delegates onboarding cancellation for %s',
        async (message) => {
          const deps = buildMockDeps();
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'ONBOARDING_DRIVE',
              statePayload: { provider: 'google', state: 'csrf-state-123' },
            }),
          );
          await processMessageJob(buildJob({ ...baseJobData, rawMessage: message }), deps);

          const cancellationInput = mockCancelConversationFlowExecute.mock.calls[0]?.[0] as {
            state: ConversationState;
            userId: string;
            externalId: string;
            channel: string;
            source: string;
            messagingPort: MessageWorkerDeps['messagingAdapters']['telegram'];
          };
          expect(cancellationInput).toMatchObject({
            userId: 'user-123',
            externalId: '123456789',
            channel: 'telegram',
            source: 'text',
            messagingPort: deps.messagingAdapters.telegram,
          });
          expect(cancellationInput.state.currentState).toBe('ONBOARDING_DRIVE');
          expect(mockCancelCloudConnectionExecute).not.toHaveBeenCalled();
          expect(mockSendMessage).not.toHaveBeenCalled();
        },
      );

      it('sends wait prompt for non-cancelar messages', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_DRIVE',
            statePayload: { provider: 'google', state: 'csrf-state-123' },
          }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'anything else' }), deps);

        expect(mockCancelCloudConnectionExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.waitForAuthPrompt(),
        );
      });

      it('falls back to placeholder when CancelCloudConnection is not wired', async () => {
        const deps = buildMockDeps();
        deps.cancelCloudConnection = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_DRIVE' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
        expect(mockCancelCloudConnectionExecute).not.toHaveBeenCalled();
      });
    });

    describe('ONBOARDING_FILE', () => {
      it('delegates to HandleSpreadsheetFileSelection when wired', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_FILE',
            statePayload: { provider: 'google', fileList: [{ id: 'f1', name: 'file1' }] },
          }),
        );
        mockHandleSpreadsheetFileSelectionExecute.mockResolvedValue({
          nextState: 'ONBOARDING_SHEET',
          message: 'File selected.',
        });

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockHandleSpreadsheetFileSelectionExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          rawMessage: 'Cafe 850',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: { provider: 'google', fileList: [{ id: 'f1', name: 'file1' }] },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('falls back to placeholder when HandleSpreadsheetFileSelection is not wired', async () => {
        const deps = buildMockDeps();
        deps.handleSpreadsheetFileSelection = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_FILE' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
        expect(mockHandleSpreadsheetFileSelectionExecute).not.toHaveBeenCalled();
      });
    });

    describe('ONBOARDING_SHEET', () => {
      it('delegates to HandleSheetSelection when wired', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_SHEET',
            statePayload: { selectedFileId: 'f1', selectedFileName: 'file1', provider: 'google' },
          }),
        );
        mockHandleSheetSelectionExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: 'Sheet selected.',
        });

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockHandleSheetSelectionExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          rawMessage: 'Cafe 850',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: { selectedFileId: 'f1', selectedFileName: 'file1', provider: 'google' },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('falls back to placeholder when HandleSheetSelection is not wired', async () => {
        const deps = buildMockDeps();
        deps.handleSheetSelection = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_SHEET' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
        expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
      });
    });

    describe('ONBOARDING_VALIDATING_ACCESS', () => {
      it('delegates to ValidateSpreadsheetAccess when wired', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_VALIDATING_ACCESS',
            statePayload: {
              selectedFileId: 'f1',
              selectedFileName: 'file1',
              selectedSheetName: 'Gastos',
              provider: 'google',
            },
          }),
        );
        mockValidateSpreadsheetAccessExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: '',
        });

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockValidateSpreadsheetAccessExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: {
            selectedFileId: 'f1',
            selectedFileName: 'file1',
            selectedSheetName: 'Gastos',
            provider: 'google',
          },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('falls back to placeholder when ValidateSpreadsheetAccess is not wired', async () => {
        const deps = buildMockDeps();
        deps.validateSpreadsheetAccess = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_VALIDATING_ACCESS' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
        expect(mockValidateSpreadsheetAccessExecute).not.toHaveBeenCalled();
      });
    });

    describe('ONBOARDING_MAPPING', () => {
      const mappingPayload = {
        selectedFileId: 'f1',
        selectedFileName: 'file1',
        selectedSheetName: 'Gastos',
        provider: 'google',
        mappings: [
          { gasttoField: 'fecha' as const, columnIndex: 0, columnHeader: 'Fecha' },
          { gasttoField: 'monto' as const, columnIndex: 1, columnHeader: 'Monto' },
        ],
      };

      it('delegates to InferColumnMapping when there is no mapping proposal', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: {
              selectedFileId: 'f1',
              selectedFileName: 'file1',
              selectedSheetName: 'Gastos',
              provider: 'google',
              preview: { provider: 'google', fileId: 'f1', sheetName: 'Gastos', rows: [] },
            },
          }),
        );
        mockInferColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: 'Mapping proposal sent.',
        });

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockInferColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: {
            selectedFileId: 'f1',
            selectedFileName: 'file1',
            selectedSheetName: 'Gastos',
            provider: 'google',
            preview: { provider: 'google', fileId: 'f1', sheetName: 'Gastos', rows: [] },
          },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockConfirmColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
      });

      it('delegates to ConfirmColumnMapping on confirm intent with an existing proposal', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: mappingPayload,
          }),
        );
        mockConfirmColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_CATEGORIES',
          message: onboardingCopies.mappingConfirmedNextStep(),
          payload: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
          },
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockConfirmColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: mappingPayload,
        });
        expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockDetectCategoriesExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
          },
        });
        expect(mockConfirmColumnMappingExecute.mock.invocationCallOrder[0]).toBeLessThan(
          mockDetectCategoriesExecute.mock.invocationCallOrder[0]!,
        );
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('prompts only data categories when a title precedes headers on row 2', async () => {
        const deps = buildMockDeps();
        const getUniqueValues = vi
          .fn()
          .mockImplementation(
            (_fileId: string, _columnIndex: number, _sheetName: string, dataStartRow: number) => {
              if (dataStartRow !== 3) {
                return ['Categoría'];
              }
              return ['Comida', 'Transporte'];
            },
          );
        const categoryReader = new SpreadsheetCategoryReader({
          getUniqueValues,
        } as unknown as SpreadsheetPort);
        deps.detectCategories = new DetectCategories({
          categoryReaderPortFactory: {
            create: vi.fn().mockReturnValue(categoryReader),
          },
          categoryHierarchyReaderPortFactory: {
            create: vi.fn(),
          },
          oauthAccessTokenService: {
            getValidAccessToken: vi.fn().mockResolvedValue({
              accessToken: 'access-token',
              expiresAt: new Date('2026-08-31T13:00:00Z'),
              refreshed: false,
            }),
            forceRefreshAccessToken: vi.fn(),
          },
          spreadsheetConfigRepository: {
            findByUserId: vi.fn().mockResolvedValue({
              id: 'config-1',
              userId: 'user-123',
              isActive: true,
              provider: 'google',
              fileId: 'file-123',
              sheetName: 'Gastos',
              headerRowIndex: 2,
            }),
          } as unknown as DetectCategoriesDeps['spreadsheetConfigRepository'],
          columnMappingRepository: {
            findBySpreadsheetId: vi.fn().mockResolvedValue([
              {
                spreadsheetId: 'config-1',
                confirmedAt: new Date('2026-08-31T10:00:00Z'),
                GasttoField: 'categoria',
                columnIndex: 2,
                columnHeader: 'Categoría',
              },
            ]),
          } as unknown as DetectCategoriesDeps['columnMappingRepository'],
          messagingPort: { sendMessage: mockSendMessage },
          transitionState: {
            execute: mockTransitionStateExecute,
            currentState: vi.fn().mockReturnValue(null),
            precondition: deps.transitionState.precondition.bind(deps.transitionState),
          } as unknown as DetectCategoriesDeps['transitionState'],
          categoryVocabularyRepository: {
            findBySpreadsheetId: vi.fn().mockResolvedValue(null),
            save: vi.fn().mockResolvedValue(undefined),
          },
        });
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: {
              ...mappingPayload,
              preview: {
                rows: [
                  { index: 1, values: ['Resumen mensual'] },
                  { index: 2, values: ['Fecha', 'Monto', 'Categoría'] },
                  { index: 3, values: ['2026-08-31', '12', 'Comida'] },
                ],
              },
              headerRowIndex: 2,
            },
          }),
        );
        mockConfirmColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_CATEGORIES',
          message: onboardingCopies.mappingConfirmedNextStep(),
          payload: {
            provider: 'google',
            fileId: 'file-123',
            sheetName: 'Gastos',
            headerRowIndex: 2,
          },
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(getUniqueValues).toHaveBeenCalledWith('file-123', 2, 'Gastos', 3);
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expect.stringContaining('• comida'),
        );
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expect.stringContaining('• transporte'),
        );
        expect(mockSendMessage).not.toHaveBeenCalledWith(
          '123456789',
          expect.stringContaining('• categoría'),
        );
      });

      it('confirms mapping proposal even when payload still carries step no-header', async () => {
        const deps = buildMockDeps();
        const staleNoHeaderPayload = {
          ...mappingPayload,
          step: 'no-header',
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: staleNoHeaderPayload,
          }),
        );
        mockConfirmColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_CATEGORIES',
          message: onboardingCopies.mappingConfirmedNextStep(),
          payload: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
          },
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockConfirmColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: staleNoHeaderPayload,
        });
        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockDetectCategoriesExecute).toHaveBeenCalledOnce();
        expect(mockSendMessage).not.toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.invalidDataStartRowPrompt(),
        );
      });

      it('does not detect categories when mapping confirmation does not advance the FSM', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: mappingPayload,
          }),
        );
        mockConfirmColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: onboardingCopies.noMappingToConfirm(),
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockConfirmColumnMappingExecute).toHaveBeenCalledOnce();
        expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
      });

      it('delegates to CorrectColumnMapping on correction message with an existing proposal', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: mappingPayload,
          }),
        );
        mockCorrectColumnMappingExecute.mockResolvedValue({
          kind: 'updated',
          nextState: 'ONBOARDING_MAPPING',
          message: onboardingCopies.mappingUpdatedConfirmation(mappingPayload.mappings, []),
        });

        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: 'la categoría está en la columna E' }),
          deps,
        );

        expect(mockCorrectColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          rawMessage: 'la categoría está en la columna E',
          statePayload: mappingPayload,
        });
        expect(mockConfirmColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('lists the columns through CorrectColumnMapping.listColumns for list-columns intent', async () => {
        const deps = buildMockDeps();
        const listColumns = vi.fn().mockResolvedValue({ kind: 'rejected' });
        deps.correctColumnMapping = {
          execute: mockCorrectColumnMappingExecute,
          listColumns,
        } as unknown as CorrectColumnMapping;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: mappingPayload,
          }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'mostrar columnas' }), deps);

        expect(listColumns).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: mappingPayload,
        });
        expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockConfirmColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
      });

      it('falls back to placeholder when InferColumnMapping is not wired and no proposal exists', async () => {
        const deps = buildMockDeps();
        deps.inferColumnMapping = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_MAPPING' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockConfirmColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
      });

      it('falls back to placeholder when ConfirmColumnMapping is not wired and user confirms', async () => {
        const deps = buildMockDeps();
        deps.confirmColumnMapping = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: mappingPayload,
          }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
        expect(mockConfirmColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
      });

      it('discards a snapshot when the FSM has no authoritative proposal', async () => {
        const basePayload = {
          selectedFileId: 'f1',
          selectedFileName: 'file1',
          selectedSheetName: 'Gastos',
          provider: 'google',
        };
        const snapshot = {
          originalMapping: [
            {
              id: 'mapping-1',
              spreadsheetId: 'config-1',
              GasttoField: 'fecha' as const,
              columnIndex: 0,
              columnHeader: 'Fecha',
              inferred: true,
              confirmedAt: null,
            },
          ],
          corrections: [
            {
              field: 'fecha' as const,
              columnIndex: 2,
              columnHeader: 'Fecha real',
            },
          ],
          status: 'correcting' as const,
          proposalId: 'proposal-1',
          spreadsheetId: 'config-1',
          provider: 'google' as const,
          fileId: 'file-1',
          sheetName: 'Gastos',
        };
        mockLoadCorrectionState.mockResolvedValue(snapshot);
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: basePayload,
          }),
        );

        const deps = buildMockDeps();
        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockLoadCorrectionState).toHaveBeenCalledWith('user-123');
        expect(mockClearCorrectionState).toHaveBeenCalledWith('user-123');
        expect(mockInferColumnMappingExecute).toHaveBeenCalledWith(
          expect.objectContaining({ userId: 'user-123', statePayload: basePayload }),
        );
      });

      it('regenerates the proposal when a legacy resume payload has no mappings', async () => {
        const snapshot = {
          originalMapping: [
            {
              id: 'mapping-1',
              spreadsheetId: 'config-1',
              GasttoField: 'fecha' as const,
              columnIndex: 0,
              columnHeader: 'Fecha',
              inferred: true,
              confirmedAt: null,
            },
          ],
          corrections: [
            {
              field: 'fecha' as const,
              columnIndex: 2,
              columnHeader: 'Fecha real',
            },
          ],
          status: 'correcting' as const,
          proposalId: 'proposal-1',
          spreadsheetId: 'config-1',
          provider: 'google' as const,
          fileId: 'file-1',
          sheetName: 'Gastos',
        };
        mockLoadCorrectionState.mockResolvedValue(snapshot);
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: {
              step: 'resume',
              proposalId: 'proposal-1',
              fileId: 'file-1',
              sheetName: 'Gastos',
            },
          }),
        );

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockLoadCorrectionState).toHaveBeenCalledWith('user-123');
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockInferColumnMappingExecute).toHaveBeenCalledWith(
          expect.objectContaining({ userId: 'user-123' }),
        );
      });

      it('clears snapshot and falls back to inference when user declines resume prompt', async () => {
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: { step: 'resume' },
          }),
        );
        mockInferColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: 'Mapping proposal sent.',
        });

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'no' }), deps);

        expect(mockClearCorrectionState).toHaveBeenCalledWith('user-123');
        expect(mockInferColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: { step: 'resume' },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('falls back to inference when resume snapshot expired while prompt was shown', async () => {
        mockLoadCorrectionState.mockResolvedValue(null);
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: { step: 'resume' },
          }),
        );
        mockInferColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: 'Mapping proposal sent.',
        });

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockLoadCorrectionState).toHaveBeenCalledWith('user-123');
        expect(mockInferColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: { step: 'resume' },
        });
      });

      it('parses valid data-start row and delegates to InferColumnMapping with headerRowIndex', async () => {
        const noHeaderPayload = {
          selectedFileId: 'f1',
          selectedFileName: 'file1',
          selectedSheetName: 'Gastos',
          provider: 'google',
          preview: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
            rows: [
              { index: 1, values: ['', '', ''] },
              { index: 2, values: ['', '', ''] },
              { index: 3, values: ['', '', ''] },
              { index: 4, values: ['Fecha', 'Monto', 'Categoria'] },
              { index: 5, values: ['01/01/2026', '100.50', 'Comida'] },
            ],
          },
          step: 'no-header',
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: noHeaderPayload,
          }),
        );
        mockInferColumnMappingExecute.mockResolvedValue({
          nextState: 'ONBOARDING_MAPPING',
          message: 'Mapping proposal sent.',
        });

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: '5' }), deps);

        expect(mockInferColumnMappingExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: { ...noHeaderPayload, headerRowIndex: 4 },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      });

      it('re-prompts when no-header reply is not a valid row number', async () => {
        const noHeaderPayload = {
          selectedFileId: 'f1',
          selectedFileName: 'file1',
          selectedSheetName: 'Gastos',
          provider: 'google',
          preview: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
            rows: [{ index: 1, values: ['Fecha', 'Monto', 'Categoria'] }],
          },
          step: 'no-header',
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: noHeaderPayload,
          }),
        );

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cinco' }), deps);

        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.invalidDataStartRowPrompt(),
        );
        expect(mockTransitionStateExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          targetState: 'ONBOARDING_MAPPING',
          payload: { ...noHeaderPayload, step: 'no-header' },
        });
      });

      it('re-prompts when data-start row is less than 2', async () => {
        const noHeaderPayload = {
          selectedFileId: 'f1',
          preview: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
            rows: [{ index: 1, values: ['Fecha', 'Monto', 'Categoria'] }],
          },
          step: 'no-header',
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: noHeaderPayload,
          }),
        );

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: '1' }), deps);

        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.invalidDataStartRowPrompt(),
        );
        expect(mockTransitionStateExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          targetState: 'ONBOARDING_MAPPING',
          payload: { ...noHeaderPayload, step: 'no-header' },
        });
      });

      it('re-prompts when computed header row is not in the preview', async () => {
        const noHeaderPayload = {
          selectedFileId: 'f1',
          preview: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
            rows: [{ index: 1, values: ['Fecha', 'Monto', 'Categoria'] }],
          },
          step: 'no-header',
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: noHeaderPayload,
          }),
        );

        const deps = buildMockDeps();
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: '10' }), deps);

        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.invalidDataStartRowPrompt(),
        );
        expect(mockTransitionStateExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          targetState: 'ONBOARDING_MAPPING',
          payload: { ...noHeaderPayload, step: 'no-header' },
        });
      });

      it('falls back to placeholder when no-header reply is valid but InferColumnMapping is not wired', async () => {
        const noHeaderPayload = {
          selectedFileId: 'f1',
          preview: {
            provider: 'google',
            fileId: 'f1',
            sheetName: 'Gastos',
            rows: [
              { index: 1, values: ['Fecha', 'Monto', 'Categoria'] },
              { index: 2, values: ['01/01/2026', '100.50', 'Comida'] },
            ],
          },
          step: 'no-header',
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_MAPPING',
            statePayload: noHeaderPayload,
          }),
        );

        const deps = buildMockDeps();
        deps.inferColumnMapping = null;
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: '2' }), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
      });
    });

    describe('ONBOARDING_CATEGORIES', () => {
      it.each(['ok', 'sí', 'confirmar'])(
        're-presents an unpresented draft on %s and waits for a new reply',
        async (rawMessage) => {
          const deps = buildMockDeps();
          let observed = buildConversationState({
            currentState: 'ONBOARDING_CATEGORIES',
            statePayload: {
              ...buildPresentedCategoryPayload({ categories: ['Food'] }),
              categoryPresentation: null,
            },
          });
          mockGetConversationStateExecute.mockImplementation(() => Promise.resolve(observed));
          mockTransitionStateExecute.mockImplementation((input) => {
            observed = buildConversationState({
              currentState: input.targetState,
              statePayload: input.payload ?? null,
              revision: String(Number(observed.revision) + 1),
            });
            return Promise.resolve({ status: 'updated', state: observed });
          });
          vi.spyOn(deps.transitionState, 'currentState').mockImplementation(() => observed);
          const detectPayments = vi.fn().mockResolvedValue({ names: ['Visa'], columnMapped: true });
          const commit = vi.fn();
          const save = vi.fn();
          deps.confirmCategories = new ConfirmCategories({
            spreadsheetConfigRepository: {
              findByUserId: vi.fn().mockResolvedValue({
                id: 'config-1',
                userId: 'user-123',
                isActive: true,
                provider: 'google',
                fileId: 'file-123',
                sheetName: 'Gastos',
                headerRowIndex: 1,
              }),
            } as unknown as ConfirmCategoriesDeps['spreadsheetConfigRepository'],
            columnMappingRepository: {
              findBySpreadsheetId: vi.fn().mockResolvedValue(buildConfirmedMappings()),
            } as unknown as NonNullable<ConfirmCategoriesDeps['columnMappingRepository']>,
            categoryVocabularyRepository: { findBySpreadsheetId: vi.fn(), save },
            userRepository: {
              updateStatus: vi.fn(),
            } as unknown as ConfirmCategoriesDeps['userRepository'],
            transitionState: deps.transitionState,
            messagingPort: { sendMessage: mockSendMessage },
            detectPaymentMethods: { execute: detectPayments } as unknown as NonNullable<
              ConfirmCategoriesDeps['detectPaymentMethods']
            >,
            onboardingCommit: { execute: commit },
          });
          await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);
          expect(mockSendMessage).toHaveBeenLastCalledWith(
            '123456789',
            expect.stringContaining('Food'),
          );
          expect(observed.statePayload?.paymentReview).toBeUndefined();
          expect(detectPayments).not.toHaveBeenCalled();
          expect(commit).not.toHaveBeenCalled();
          expect(save).not.toHaveBeenCalled();
          await processMessageJob(
            buildJob({ ...baseJobData, rawMessage, externalMessageId: 'next-confirm' }),
            deps,
          );
          expect(detectPayments).toHaveBeenCalledOnce();
          expect(observed.statePayload?.paymentReview).toBe(true);
          expect(commit).not.toHaveBeenCalled();
        },
      );

      it('delegates to DetectCategories on first entry when categories are not yet in payload', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_CATEGORIES' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockDetectCategoriesExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: null,
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it.each([true, false])(
        'stops after prerequisite recovery instead of confirming hidden defaults (missingConfig=%s)',
        async (missingConfig) => {
          const deps = buildMockDeps();
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({ currentState: 'ONBOARDING_CATEGORIES', statePayload: null }),
          );
          deps.detectCategories = new DetectCategories({
            spreadsheetConfigRepository: {
              findByUserId: vi.fn().mockResolvedValue(
                missingConfig
                  ? null
                  : {
                      id: 'config-1',
                      userId: 'user-123',
                      isActive: true,
                      provider: 'google',
                      fileId: 'file',
                      sheetName: 'Gastos',
                    },
              ),
            } as unknown as DetectCategoriesDeps['spreadsheetConfigRepository'],
            columnMappingRepository: {
              findBySpreadsheetId: vi.fn().mockResolvedValue([]),
            } as unknown as DetectCategoriesDeps['columnMappingRepository'],
            categoryReaderPortFactory: { create: vi.fn() },
            categoryHierarchyReaderPortFactory: { create: vi.fn() },
            oauthAccessTokenService: {
              getValidAccessToken: vi.fn(),
              forceRefreshAccessToken: vi.fn(),
            },
            categoryVocabularyRepository: { findBySpreadsheetId: vi.fn(), save: vi.fn() },
            messagingPort: { sendMessage: mockSendMessage },
            transitionState: deps.transitionState,
          });
          await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'ok' }), deps);
          expect(mockConfirmCategoriesExecute).not.toHaveBeenCalled();
          expect(mockTransitionStateExecute).toHaveBeenCalledWith(
            expect.objectContaining({
              targetState: missingConfig ? 'ONBOARDING_START' : 'ONBOARDING_MAPPING',
            }),
          );
          expect(mockSendMessage).not.toHaveBeenCalledWith(
            expect.anything(),
            onboardingCopies.onboardingPlaceholder(),
          );
          expect(mockSendMessage).not.toHaveBeenCalledWith(
            expect.anything(),
            onboardingCopies.onboardingComplete(),
          );
        },
      );

      it('falls back to placeholder on first entry when DetectCategories is not wired', async () => {
        const deps = buildMockDeps();
        deps.detectCategories = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_CATEGORIES' }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
      });

      it.each(['sí', 'confirmar'])(
        'delegates to ConfirmCategories on %s when categories are already in payload',
        async (reply) => {
          const deps = buildMockDeps();
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'ONBOARDING_CATEGORIES',
              statePayload: { categories: ['comida', 'transporte'] },
            }),
          );
          mockConfirmCategoriesExecute.mockResolvedValue({
            nextState: 'IDLE',
            message: onboardingCopies.onboardingComplete(),
          });

          await processMessageJob(buildJob({ ...baseJobData, rawMessage: reply }), deps);

          expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
          expect(mockConfirmCategoriesExecute).toHaveBeenCalledWith({
            userId: 'user-123',
            externalId: '123456789',
            channel: 'telegram',
            statePayload: { categories: ['comida', 'transporte'] },
          });
          expect(mockSendMessage).not.toHaveBeenCalled();
        },
      );

      it('finishes payment review after removing methods and sending confirmar', async () => {
        const deps = buildMockDeps();
        let observed = buildConversationState({
          currentState: 'ONBOARDING_CATEGORIES',
          revision: '1',
          statePayload: buildPresentedCategoryPayload({
            categories: ['comida'],
            paymentReview: true,
            paymentColumnMapped: true,
            paymentMethods: ['B', 'TC', 'TR', 'CREDITO SANTANDER', 'efectivo', 'tarjeta de débito'],
          }),
        });
        mockGetConversationStateExecute.mockImplementation(() => Promise.resolve(observed));
        mockTransitionStateExecute.mockImplementation((input) => {
          observed = buildConversationState({
            currentState: input.targetState,
            revision: String(Number(observed.revision) + 1),
            statePayload: input.payload ?? null,
          });
          return Promise.resolve({ status: 'updated', state: observed });
        });
        vi.spyOn(deps.transitionState, 'currentState').mockImplementation(() => observed);
        mockSpreadsheetConfigFindByUserId.mockResolvedValue({
          id: 'config-1',
          userId: 'user-123',
          isActive: true,
          provider: 'google',
          fileId: 'file-123',
          sheetName: 'Gastos',
          headerRowIndex: 1,
        });
        const commit = vi.fn().mockImplementation(() => {
          observed = buildConversationState({
            currentState: 'IDLE',
            revision: '4',
            statePayload: null,
          });
          return Promise.resolve('committed');
        });
        deps.confirmCategories = new ConfirmCategories({
          spreadsheetConfigRepository: {
            findByUserId: mockSpreadsheetConfigFindByUserId,
          } as unknown as ConfirmCategoriesDeps['spreadsheetConfigRepository'],
          categoryVocabularyRepository: {
            findBySpreadsheetId: vi.fn().mockResolvedValue(buildConfirmedMappings()),
            save: vi.fn(),
          },
          userRepository: {
            updateStatus: vi.fn(),
          } as unknown as ConfirmCategoriesDeps['userRepository'],
          messagingPort: { sendMessage: mockSendMessage },
          transitionState: deps.transitionState,
          columnMappingRepository: {
            findBySpreadsheetId: vi.fn().mockResolvedValue(buildConfirmedMappings()),
          } as unknown as NonNullable<ConfirmCategoriesDeps['columnMappingRepository']>,
          detectPaymentMethods: {
            execute: vi.fn(),
          } as unknown as NonNullable<ConfirmCategoriesDeps['detectPaymentMethods']>,
          onboardingCommit: { execute: commit },
        });

        for (const [index, rawMessage] of [
          'quitar efectivo',
          'quitar tarjeta de débito',
          'confirmar',
        ].entries()) {
          await processMessageJob(
            buildJob({ ...baseJobData, rawMessage, externalMessageId: `msg-${index}` }),
            deps,
          );
        }

        expect(commit).toHaveBeenCalledOnce();
        expect(commit).toHaveBeenCalledWith(
          expect.objectContaining({
            categories: [{ name: 'comida', subcategories: [] }],
            paymentMethods: ['B', 'TC', 'TR', 'CREDITO SANTANDER'],
          }),
        );
        expect(observed).toMatchObject({ currentState: 'IDLE', statePayload: null });
        expect(mockSendMessage).toHaveBeenLastCalledWith(
          '123456789',
          onboardingCopies.onboardingComplete(),
        );
      });

      it('routes the next message to expense interpretation after repeated category confirmation', async () => {
        const deps = buildMockDeps();
        const findSpreadsheetConfig = vi.fn().mockResolvedValue({
          id: 'config-1',
          userId: 'user-123',
          isActive: true,
          provider: 'google',
          fileId: 'file-123',
          sheetName: 'Gastos',
          headerRowIndex: 1,
          categoriesConfirmedAt: new Date('2026-08-30T10:00:00Z'),
        });
        const updateCategoriesConfirmed = vi.fn();
        const updateUserStatus = vi.fn().mockResolvedValue(undefined);
        const vocabulary = new CategoryVocabulary('config-1');
        vocabulary.addCategory('comida');
        vocabulary.addCategory('transporte');
        const saveVocabulary = vi.fn().mockResolvedValue(undefined);

        deps.confirmCategories = new ConfirmCategories({
          columnMappingRepository: {
            findBySpreadsheetId: vi.fn().mockResolvedValue(buildConfirmedMappings()),
          } as unknown as NonNullable<ConfirmCategoriesDeps['columnMappingRepository']>,
          spreadsheetConfigRepository: {
            findByUserId: findSpreadsheetConfig,
            updateCategoriesConfirmed,
          } as unknown as ConfirmCategoriesDeps['spreadsheetConfigRepository'],
          categoryVocabularyRepository: {
            findBySpreadsheetId: vi.fn().mockResolvedValue(vocabulary),
            save: saveVocabulary,
          },
          userRepository: {
            updateStatus: updateUserStatus,
          } as unknown as ConfirmCategoriesDeps['userRepository'],
          messagingPort: { sendMessage: mockSendMessage },
          transitionState: {
            execute: mockTransitionStateExecute,
            assertExecutionIsValid: vi.fn(),
            assertExecutionIsCurrent: vi.fn().mockResolvedValue(undefined),
            currentState: vi.fn().mockReturnValue(
              buildConversationState({
                currentState: 'ONBOARDING_CATEGORIES',
                statePayload: buildPresentedCategoryPayload({
                  categories: ['comida', 'transporte'],
                }),
              }),
            ),
          } as unknown as ConfirmCategoriesDeps['transitionState'],
        });
        mockGetConversationStateExecute
          .mockResolvedValueOnce(
            buildConversationState({
              currentState: 'ONBOARDING_CATEGORIES',
              statePayload: buildPresentedCategoryPayload({ categories: ['comida', 'transporte'] }),
              expiresAt: new Date('2026-08-31T12:00:00Z'),
            }),
          )
          .mockResolvedValueOnce(buildConversationState({ currentState: 'IDLE' }));
        mockRegisterExpenseInterpret.mockResolvedValue({
          status: 'success',
          payload: {
            rawMessage: 'cafe 12 euros',
            extracted: {
              monto: 12,
              moneda: 'EUR',
              subcategoriaRaw: null,
              confianzaCategoria: 'alta',
              confianzaSubcategoria: 'nula',
            },
            resolvedDate: '2026-08-31',
            resolvedCategory: 'comida',
            categoryStatus: 'confirmed',
          },
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);
        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: 'cafe 12 euros', externalMessageId: 'msg-43' }),
          deps,
        );

        expect(findSpreadsheetConfig).toHaveBeenCalledOnce();
        expect(saveVocabulary).toHaveBeenCalledWith(vocabulary);
        expect(updateCategoriesConfirmed).not.toHaveBeenCalled();
        expect(updateUserStatus).toHaveBeenCalledWith('user-123', 'active');
        expect(mockTransitionStateExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          targetState: 'IDLE',
          payload: null,
          expiresAt: null,
        });
        expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'user-123',
            rawMessage: 'cafe 12 euros',
            channel: 'telegram',
          }),
        );
        expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
        expect(mockModifyCategoryVocabularyExecute).not.toHaveBeenCalled();
        expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
        expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockConfirmColumnMappingExecute).not.toHaveBeenCalled();
        expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
      });

      it('falls back to placeholder on confirm reply when ConfirmCategories is not wired', async () => {
        const deps = buildMockDeps();
        deps.confirmCategories = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_CATEGORIES',
            statePayload: { categories: ['comida', 'transporte'] },
          }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'sí' }), deps);

        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          onboardingCopies.onboardingPlaceholder(),
        );
      });

      it('delegates to ModifyCategoryVocabulary on non-confirm reply when categories are already in payload', async () => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_CATEGORIES',
            statePayload: { categories: ['comida', 'transporte'] },
          }),
        );
        mockModifyCategoryVocabularyExecute.mockResolvedValue({
          categories: ['comida', 'transporte', 'salud'],
          message: onboardingCopies.categoryUpdatedPrompt(['comida', 'transporte', 'salud']),
        });

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'falta Salud' }), deps);

        expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
        expect(mockConfirmCategoriesExecute).not.toHaveBeenCalled();
        expect(mockModifyCategoryVocabularyExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          rawMessage: 'falta Salud',
          statePayload: { categories: ['comida', 'transporte'] },
        });
        expect(mockSendMessage).not.toHaveBeenCalled();
      });

      it('re-sends confirmation prompt on non-confirm reply when ModifyCategoryVocabulary is not wired', async () => {
        const deps = buildMockDeps();
        deps.modifyCategoryVocabulary = null;
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_CATEGORIES',
            statePayload: { categories: ['comida', 'transporte'] },
          }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'falta Salud' }), deps);

        expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
        expect(mockConfirmCategoriesExecute).not.toHaveBeenCalled();
        expect(mockModifyCategoryVocabularyExecute).not.toHaveBeenCalled();
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expect.stringContaining('comida'),
        );
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expect.stringContaining('transporte'),
        );
      });

      it('recognizes a canonical hierarchy payload and delegates confirmation without re-detection', async () => {
        const deps = buildMockDeps();
        const statePayload = {
          categories: [{ name: 'food', subcategories: ['restaurant'] }],
          orphanSubcategories: ['streaming'],
          subcategoryColumnMapped: true,
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_CATEGORIES', statePayload }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'yes' }), deps);

        expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
        expect(mockConfirmCategoriesExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload,
        });
      });

      it.each([
        {
          categories: [{ name: 'food', subcategories: 'restaurant' }],
          orphanSubcategories: [],
          subcategoryColumnMapped: true,
        },
        {
          categories: [{ name: 'food', subcategories: [42] }],
          orphanSubcategories: [],
          subcategoryColumnMapped: true,
        },
      ])('delegates malformed canonical payloads back to detection', async (statePayload) => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({ currentState: 'ONBOARDING_CATEGORIES', statePayload }),
        );

        await processMessageJob(buildJob(baseJobData), deps);

        expect(mockDetectCategoriesExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload,
        });
        expect(mockConfirmCategoriesExecute).not.toHaveBeenCalled();
        expect(mockModifyCategoryVocabularyExecute).not.toHaveBeenCalled();
      });

      it.each(['telegram', 'whatsapp'] as const)(
        're-sends the shared nested proposal through %s when hierarchy modification is unavailable',
        async (channel) => {
          const deps = buildMockDeps();
          deps.modifyCategoryVocabulary = null;
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({
              currentState: 'ONBOARDING_CATEGORIES',
              statePayload: {
                categories: [{ name: 'food', subcategories: ['restaurant'] }],
                orphanSubcategories: ['streaming'],
                subcategoryColumnMapped: true,
              },
            }),
          );

          await processMessageJob(buildJob({ ...baseJobData, channel, rawMessage: 'what?' }), deps);

          expect(mockSendMessage).toHaveBeenCalledWith(
            '123456789',
            expect.stringContaining('  ◦ restaurant'),
          );
          expect(mockSendMessage).toHaveBeenCalledWith(
            '123456789',
            expect.stringContaining('streaming'),
          );
        },
      );

      it('routes a hierarchy modification followed by confirmation without a new FSM state', async () => {
        const deps = buildMockDeps();
        const initialPayload = {
          categories: [{ name: 'Transport', subcategories: [] }],
          orphanSubcategories: [],
          subcategoryColumnMapped: true,
        };
        const modifiedPayload = {
          categories: [{ name: 'Transport', subcategories: ['Tolls'] }],
          orphanSubcategories: [],
          subcategoryColumnMapped: true,
        };
        mockGetConversationStateExecute
          .mockResolvedValueOnce(
            buildConversationState({
              currentState: 'ONBOARDING_CATEGORIES',
              statePayload: initialPayload,
            }),
          )
          .mockResolvedValueOnce(
            buildConversationState({
              currentState: 'ONBOARDING_CATEGORIES',
              statePayload: modifiedPayload,
            }),
          );

        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: 'add Tolls to Transport' }),
          deps,
        );
        await processMessageJob(
          buildJob({ ...baseJobData, rawMessage: 'yes', externalMessageId: 'msg-43' }),
          deps,
        );

        expect(mockModifyCategoryVocabularyExecute).toHaveBeenCalledOnce();
        expect(mockConfirmCategoriesExecute).toHaveBeenCalledOnce();
        expect(mockConfirmCategoriesExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'telegram',
          statePayload: modifiedPayload,
        });
        expect(FSM_STATES.filter((state) => state === 'ONBOARDING_CATEGORIES')).toEqual([
          'ONBOARDING_CATEGORIES',
        ]);
        expect(FSM_STATES).toHaveLength(21);
      });

      it('passes canonical confirmation through WhatsApp unchanged', async () => {
        const deps = buildMockDeps();
        const statePayload = {
          categories: [{ name: 'Food', subcategories: ['Restaurant'] }],
          orphanSubcategories: [],
          subcategoryColumnMapped: true,
        };
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'ONBOARDING_CATEGORIES',
            statePayload,
          }),
        );

        await processMessageJob(
          buildJob({ ...baseJobData, channel: 'whatsapp', rawMessage: 'sí' }),
          deps,
        );

        expect(mockConfirmCategoriesExecute).toHaveBeenCalledWith({
          userId: 'user-123',
          externalId: '123456789',
          channel: 'whatsapp',
          statePayload,
        });
        expect(mockModifyCategoryVocabularyExecute).not.toHaveBeenCalled();
      });

      it.each(['telegram', 'whatsapp'] as const)(
        'passes the same canonical hierarchy contract once through %s',
        async (channel) => {
          const deps = buildMockDeps();
          const statePayload = {
            categories: [{ name: 'food', subcategories: ['restaurant'] }],
            orphanSubcategories: [],
            subcategoryColumnMapped: true,
          };
          mockGetConversationStateExecute.mockResolvedValue(
            buildConversationState({ currentState: 'ONBOARDING_CATEGORIES', statePayload }),
          );

          await processMessageJob(
            buildJob({ ...baseJobData, channel, rawMessage: 'add tolls to transport' }),
            deps,
          );

          expect(mockModifyCategoryVocabularyExecute).toHaveBeenCalledTimes(1);
          expect(mockModifyCategoryVocabularyExecute).toHaveBeenCalledWith({
            userId: 'user-123',
            externalId: '123456789',
            channel,
            rawMessage: 'add tolls to transport',
            statePayload,
          });
          expect(mockSendMessage).not.toHaveBeenCalled();
        },
      );
    });
  });

  describe('unknown / corrupted state', () => {
    it('sends recovery message when RecoverCorruptedState recovers', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'UNKNOWN_STATE' as ConversationState['currentState'],
        }),
      );
      mockRecoverCorruptedStateExecute.mockResolvedValue({
        recovered: true,
        message: 'Recovered from bad state.',
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockRecoverCorruptedStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        observedState: 'UNKNOWN_STATE',
        observedRevision: '0',
      });
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', 'Recovered from bad state.');
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('transitions to IDLE and sends fallback when RecoverCorruptedState does not recover', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValue(buildConversationState())
        .mockResolvedValueOnce(buildConversationState({ currentState: 'EXPENSE_SAVING' }));
      mockRecoverCorruptedStateExecute.mockResolvedValue({ recovered: false, message: '' });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockRecoverCorruptedStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        observedState: 'EXPENSE_SAVING',
        observedRevision: '0',
      });
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
      });
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.fallbackError());
    });
  });

  describe('per-user lock', () => {
    it('releases the lock after successful processing', async () => {
      mockAcquireLock.mockResolvedValue(LOCK_TOKEN_A);
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'ONBOARDING_CATEGORIES' }),
      );

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockAcquireLock).toHaveBeenCalledWith('user-123', expect.any(Number));
      expect(mockReleaseLock).toHaveBeenCalledWith('user-123', LOCK_TOKEN_A);
    });

    it('releases the lock even when the handler throws unexpectedly', async () => {
      mockAcquireLock.mockResolvedValue(LOCK_TOKEN_A);
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'ONBOARDING_SHEET' }),
      );
      mockHandleSheetSelectionExecute.mockRejectedValue(new Error('boom'));

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockReleaseLock).toHaveBeenCalledWith('user-123', LOCK_TOKEN_A);
    });

    it('logs but does not fail when releasing the lock throws', async () => {
      mockAcquireLock.mockResolvedValue(LOCK_TOKEN_A);
      mockReleaseLock.mockRejectedValue(new Error('redis down'));
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'ONBOARDING_CATEGORIES' }),
      );

      await expect(processMessageJob(buildJob(baseJobData), deps)).resolves.toBeUndefined();

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'LOCK_RELEASE_FAILED',
          endpoint: 'processMessageJob',
          userId: 'user-123',
          error: 'redis down',
        }),
      );
    });

    it('throws UserAlreadyProcessingError when lock is not acquired', async () => {
      mockAcquireLock.mockResolvedValue(null);
      const deps = buildMockDeps();

      await expect(processMessageJob(buildJob(baseJobData), deps)).rejects.toThrow(
        UserAlreadyProcessingError,
      );

      expect(mockGetConversationStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(mockReleaseLock).not.toHaveBeenCalled();
    });

    it('different users can both acquire the lock', async () => {
      mockAcquireLock.mockResolvedValueOnce(LOCK_TOKEN_A);
      mockAcquireLock.mockResolvedValueOnce(LOCK_TOKEN_B);
      mockUserRepoFindByMessagingIdentity
        .mockResolvedValueOnce({ userId: 'user-123' })
        .mockResolvedValueOnce({ userId: 'user-456' });
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'ONBOARDING_CATEGORIES' }),
      );

      await processMessageJob(buildJob(baseJobData), deps);
      await processMessageJob(buildJob({ ...baseJobData, userId: 'user-456' }), deps);

      expect(mockAcquireLock).toHaveBeenNthCalledWith(1, 'user-123', expect.any(Number));
      expect(mockAcquireLock).toHaveBeenNthCalledWith(2, 'user-456', expect.any(Number));
      expect(mockReleaseLock).toHaveBeenNthCalledWith(1, 'user-123', LOCK_TOKEN_A);
      expect(mockReleaseLock).toHaveBeenNthCalledWith(2, 'user-456', LOCK_TOKEN_B);
    });
  });

  describe('missing state', () => {
    it('defaults to IDLE when no conversation state exists', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(null);
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'monto',
      });

      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockRegisterExpenseInterpret).toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationAmount(),
      );
    });
  });

  describe('invalid extracted expense dates', () => {
    beforeEach(() => {
      mockReleaseLock.mockResolvedValue(undefined);
    });
    it('sends date-specific resend guidance only for the committed recovery revision', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValueOnce(buildConversationState())
        .mockResolvedValue(buildConversationState({ revision: '44' }));
      mockRegisterExpenseInterpret.mockRejectedValueOnce(
        new RecoveredExpenseExtractionError(
          new ExpenseDateInvalidError('invalid-calendar-date'),
          '44',
        ),
      );
      await processMessageJob(buildJob(baseJobData), deps);
      expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
        '123456789',
        expenseCopies.invalidDateRecovered(),
      );
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'EXPENSE_DATE_INVALID',
          stage: 'expense_date_validation',
          reason: 'invalid-calendar-date',
        }),
      );
      const log: unknown = mockLoggerError.mock.calls.at(-1)?.[0];
      expect(log).not.toHaveProperty('error');
      expect(log).not.toHaveProperty('rawMessage');
    });

    it('suppresses recovery notification when the worker lease renewal is lost', async () => {
      vi.useFakeTimers();
      try {
        const deps = buildMockDeps();
        deps.transitionState.invalidateExecution = vi.fn();
        deps.userProcessingLock.renew = vi
          .fn<typeof deps.userProcessingLock.renew>()
          .mockResolvedValue(false);
        mockGetConversationStateExecute
          .mockResolvedValueOnce(buildConversationState())
          .mockResolvedValue(buildConversationState({ revision: '44' }));
        mockRegisterExpenseInterpret.mockImplementationOnce(async () => {
          await vi.advanceTimersByTimeAsync(30_000);
          throw new RecoveredExpenseExtractionError(
            new ExpenseDateInvalidError('unsupported-format'),
            '44',
          );
        });
        await processMessageJob(buildJob(baseJobData), deps);
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockLoggerError).toHaveBeenCalledWith(
          expect.objectContaining({ code: 'LOCK_RENEW_LOST' }),
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not claim a reset when the effective recovery state cannot be loaded', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValueOnce(buildConversationState())
        .mockRejectedValueOnce(new Error('read failed'));
      mockRegisterExpenseInterpret.mockRejectedValueOnce(
        new RecoveredExpenseExtractionError(
          new ExpenseDateInvalidError('unsupported-format'),
          '44',
        ),
      );
      await processMessageJob(buildJob(baseJobData), deps);
      expect(mockSendMessage).not.toHaveBeenCalled();
    });

    it('uses administrator guidance if current persisted state contains a financial claim', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValueOnce(buildConversationState())
        .mockResolvedValue(
          buildConversationState({
            currentState: 'EXPENSE_RECEIVING',
            statePayload: {
              executionClaim: {
                claimId: 'claim',
                kind: 'save',
                operationId: 'op',
                sourceMessageId: null,
                status: 'outcome_unknown',
                target: {},
              },
            },
          }),
        );
      mockRegisterExpenseInterpret.mockRejectedValueOnce(
        new ExpenseDateInvalidError('unsupported-format'),
      );
      await processMessageJob(buildJob(baseJobData), deps);
      expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
        '123456789',
        expenseCopies.financialOutcomeUnknown(),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it.each(['IDLE', 'EXPENSE_REVIEW'] as const)(
      'suppresses a stale recovery notice after a newer %s revision',
      async (currentState) => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute
          .mockResolvedValueOnce(buildConversationState())
          .mockResolvedValue(buildConversationState({ revision: '45', currentState }));
        mockRegisterExpenseInterpret.mockRejectedValueOnce(
          new RecoveredExpenseExtractionError(
            new ExpenseDateInvalidError('unsupported-format'),
            '44',
          ),
        );
        await processMessageJob(buildJob(baseJobData), deps);
        expect(mockSendMessage).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      },
    );

    it('does not notify after invalidated execution', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(buildConversationState());
      mockRegisterExpenseInterpret.mockRejectedValueOnce(
        new StaleConversationStateError({ status: 'stale' }),
      );
      await processMessageJob(buildJob(baseJobData), deps);
      expect(mockSendMessage).not.toHaveBeenCalled();
      expect(mockLoggerError).not.toHaveBeenCalled();
    });

    it('does not promise recovery when its persistence fails', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_RECEIVING' }),
      );
      mockRegisterExpenseInterpret.mockRejectedValueOnce(new Error('recovery write failed'));
      await processMessageJob(buildJob(baseJobData), deps);
      expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
        '123456789',
        expenseCopies.fallbackError('cancellable'),
      );
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '123456789',
        expenseCopies.invalidDateRecovered(),
      );
    });

    it('retains the old clarification and queue count when a replacement has an invalid date', async () => {
      const deps = buildMockDeps();
      const payload = {
        ...buildClarificationStatePayload('monto', 'Cafe'),
        queueRegisteredCount: 2,
      };
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'EXPENSE_CLARIFYING', statePayload: payload }),
      );
      mockRegisterExpenseInterpret.mockRejectedValueOnce(
        new ExpenseDateInvalidError('unsupported-format'),
      );
      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Pagué 30 euros por el café' }),
        deps,
      );
      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({ queueRegisteredCount: 2 }),
      );
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledExactlyOnceWith(
        '123456789',
        expenseCopies.invalidDate('cancellable'),
      );
      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationInterrupted(),
      );
    });

    it.each(['EXPENSE_RECEIVING', 'IDLE'] as const)(
      'uses persisted %s for safe guidance and logs only diagnostic metadata',
      async (currentState) => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute
          .mockResolvedValueOnce(buildConversationState({ currentState: 'IDLE' }))
          .mockResolvedValue(buildConversationState({ currentState }));
        mockRegisterExpenseInterpret.mockRejectedValueOnce(
          new ExpenseDateInvalidError('invalid-calendar-date'),
        );
        await processMessageJob(buildJob(baseJobData), deps);
        expect(mockSendMessage).toHaveBeenCalledTimes(1);
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expenseCopies.invalidDate(currentState === 'IDLE' ? 'idle' : 'cancellable'),
        );
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
        expect(mockLoggerError).toHaveBeenCalledWith({
          msg: 'Expense date validation failed',
          endpoint: 'processMessageJob',
          code: 'EXPENSE_DATE_INVALID',
          stage: 'expense_date_validation',
          reason: 'invalid-calendar-date',
          userId: 'user-123',
          correlationId: `telegram:${baseJobData.externalMessageId}`,
        });
        expect(mockLoggerError).not.toHaveBeenCalledWith(
          expect.objectContaining({ code: 'UNEXPECTED_HANDLER_ERROR' }),
        );
      },
    );
  });

  describe('unexpected handler errors (no BullMQ retry)', () => {
    it('catches a thrown use-case error without rethrowing, sends a single fallback, and logs structured error', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_SHEET',
          statePayload: { selectedFileId: 'f1', selectedFileName: 'file1', provider: 'google' },
        }),
      );
      mockHandleSheetSelectionExecute.mockRejectedValueOnce(
        new Error('duplicate key value violates unique constraint "uq_user_spreadsheet"'),
      );

      await expect(processMessageJob(buildJob(baseJobData), deps)).resolves.toBeUndefined();

      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledTimes(1);
      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'UNEXPECTED_HANDLER_ERROR',
          endpoint: 'processMessageJob',
          userId: 'user-123',
          error: 'duplicate key value violates unique constraint "uq_user_spreadsheet"',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledTimes(1);
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.fallbackError('cancellable'),
      );
    });

    it('does not re-send the message on subsequent retries (single attempt outcome)', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_SHEET',
          statePayload: { selectedFileId: 'f1', selectedFileName: 'file1', provider: 'google' },
        }),
      );
      mockHandleSheetSelectionExecute.mockRejectedValue(new Error('boom'));

      await processMessageJob(buildJob(baseJobData), deps);
      await processMessageJob(buildJob(baseJobData), deps);

      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledTimes(2);
      expect(mockSendMessage).toHaveBeenCalledTimes(2);
      expect(mockSendMessage).toHaveBeenNthCalledWith(
        1,
        '123456789',
        expenseCopies.fallbackError('cancellable'),
      );
      expect(mockSendMessage).toHaveBeenNthCalledWith(
        2,
        '123456789',
        expenseCopies.fallbackError('cancellable'),
      );
    });

    it('still completes when fallback send also throws (logs send failure, no rethrow)', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'ONBOARDING_SHEET' }),
      );
      mockHandleSheetSelectionExecute.mockRejectedValue(new Error('handler down'));
      mockSendMessage.mockRejectedValueOnce(new Error('telegram 429'));

      await expect(processMessageJob(buildJob(baseJobData), deps)).resolves.toBeUndefined();

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'FALLBACK_SEND_FAILED' }),
      );
    });
  });

  describe('E1-US-05 clarification Gherkin scenarios', () => {
    it('asks for the missing currency when amount is present but currency is missing', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'moneda',
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Pagué 30 por el café' }),
        deps,
      );

      expect(mockRegisterExpenseInterpret).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          rawMessage: 'Pagué 30 por el café',
          channel: 'telegram',
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationCurrency(),
      );
    });

    it('asks for the missing amount when no amount is found', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'needs_clarification',
        missingField: 'monto',
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Fui al supermercado' }),
        deps,
      );

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationAmount(),
      );
    });

    it('shows ambiguous category as editable in the review summary instead of asking', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Compré algo en el kiosco, 8 euros',
          extracted: {
            monto: 8,
            moneda: 'EUR',
            subcategoriaRaw: null,
            confianzaCategoria: 'baja',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-07-25',
          resolvedCategory: 'Ocio',
          categoryStatus: 'ambiguous',
        },
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Compré algo en el kiosco, 8 euros' }),
        deps,
      );

      const sentText = mockSendMessage.mock.calls[0]![1] as string;
      expect(sentText).toContain('Ocio');
      expect(sentText).toContain('(¿correcto?)');
    });

    it('asks for amount first, then currency, when both are missing', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute
        .mockResolvedValueOnce(buildConversationState({ currentState: 'IDLE' }))
        .mockResolvedValueOnce(
          buildConversationState({
            currentState: 'EXPENSE_CLARIFYING',
            statePayload: buildClarificationStatePayload('monto', 'Gasté algo'),
          }),
        );
      mockRegisterExpenseInterpret
        .mockResolvedValueOnce({ status: 'needs_clarification', missingField: 'monto' })
        .mockResolvedValueOnce({ status: 'needs_clarification', missingField: 'moneda' });

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Gasté algo' }), deps);
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationAmount(),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '100' }), deps);
      expect(mockRegisterExpenseInterpret).toHaveBeenLastCalledWith({
        userId: 'user-123',
        rawMessage: 'Gasté algo 100',
        channel: 'telegram',
      });
      expect(mockSendMessage).toHaveBeenLastCalledWith(
        '123456789',
        expenseCopies.clarificationCurrency(),
      );
    });

    it('cancels the previous clarification and processes a new expense message', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('monto', 'Cafe'),
        }),
      );
      mockRegisterExpenseInterpret.mockResolvedValue({
        status: 'success',
        payload: {
          rawMessage: 'Pagué 30 euros por el café',
          extracted: {
            monto: 30,
            moneda: 'EUR',
            subcategoriaRaw: null,
            confianzaCategoria: 'alta',
            confianzaSubcategoria: 'nula',
          },
          resolvedDate: '2026-07-25',
          resolvedCategory: 'Comida',
          categoryStatus: 'confirmed',
        },
      });

      await processMessageJob(
        buildJob({ ...baseJobData, rawMessage: 'Pagué 30 euros por el café' }),
        deps,
      );

      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.clarificationInterrupted(),
      );
      expect(mockRegisterExpenseInterpret).toHaveBeenLastCalledWith({
        userId: 'user-123',
        rawMessage: 'Pagué 30 euros por el café',
        channel: 'telegram',
      });
      const lastSent = mockSendMessage.mock.calls[
        mockSendMessage.mock.calls.length - 1
      ]![1] as string;
      expect(lastSent).toContain('Resumen del gasto');
    });

    it('reformulates the currency question with concrete options when the user answers "no sé"', async () => {
      const deps = buildMockDeps();
      mockUserProfileGetDefaultCurrency.mockResolvedValue('ARS');
      mockFindRecentCurrenciesByUserId.mockResolvedValue(['USD', 'EUR']);
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_CLARIFYING',
          statePayload: buildClarificationStatePayload('moneda', 'Gasté 100'),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'no sé' }), deps);

      expect(mockUserProfileGetDefaultCurrency).toHaveBeenCalledWith('user-123');
      expect(mockFindRecentCurrenciesByUserId).toHaveBeenCalledWith('user-123', 5);
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        '¿El gasto fue en pesos argentinos (ARS), dólares (USD) o euros (EUR)?\n\nEscribí cancelar si quieres salir.',
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });
  });
  describe('EXPENSE_SAVING_RETRY state', () => {
    const payload = {
      expense: {
        rawMessage: 'Café 200 EUR',
        extracted: {
          monto: 200,
          moneda: 'EUR',
          categoriaRaw: 'café',
          subcategoriaRaw: 'Cafetería',
          fechaRaw: '2026-08-05',
          medioPago: null,
          confianzaCategoria: 'alta',
          confianzaSubcategoria: 'alta',
        },
        resolvedDate: '2026-08-05',
        resolvedCategory: 'Comida',
        resolvedCategoryId: 'category-food',
        categoryStatus: 'confirmed',
        resolvedSubcategory: 'Cafetería',
        resolvedSubcategoryId: 'subcategory-cafe',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
      },
      failureCode: 'NETWORK_ERROR',
      firstAttemptAt: '2026-08-05T10:00:00.000Z',
      attemptCount: 1,
      actionBinding: {
        operationId: 'abcdefghijklmnopqrstuv',
        revision: 1,
        presentedAt: '2026-09-12T10:00:00.000Z',
      },
    };

    it('resends the presented retry controls for written reintentar on Telegram without retrying', async () => {
      const deps = buildMockDeps();
      const presentRetryAuthorization = vi.fn().mockResolvedValue({ status: 'success' });
      deps.financialControls = {
        presentImmediateUndo: vi.fn(),
        presentUndoConfirmation: vi.fn(),
        presentRetryAuthorization,
      };
      const expiresAt = new Date(Date.now() + 60_000);
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: payload,
          expiresAt,
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'reintentar' }), deps);

      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
      expect(presentRetryAuthorization).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.saveNetworkFailureWithControls(),
        payload.actionBinding,
      );
      // A written reply changes no binding, revision or deadline.
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('delegates the presented retry control without re-running NLP', async () => {
      const deps = buildMockDeps();
      const binding = payload.actionBinding as { operationId: string; revision: number };
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: payload,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );

      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          callbackData: {
            financialControl: encodeRetryControlCallback(
              'retry',
              binding.operationId,
              binding.revision,
            ),
          },
        }),
        deps,
      );

      expect(mockRetryExpenseSaveExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          chatId: '123456789',
          channel: 'telegram',
          authorization: {
            kind: 'control',
            operationId: binding.operationId,
            revision: binding.revision,
            receivedAt: baseJobData.receivedAt,
            sourceMessageId: baseJobData.externalMessageId,
          },
        }),
      );
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
    });

    it('re-presents a legacy retry offer without consuming the triggering command', async () => {
      const deps = buildMockDeps();
      const expiresAt = new Date(Date.now() + 60_000);
      const { actionBinding: _actionBinding, ...legacyPayload } = payload;
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: legacyPayload,
          expiresAt,
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'reintentar' }), deps);

      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).toHaveBeenCalledTimes(2);
      expect(mockTransitionStateExecute).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          userId: 'user-123',
          targetState: 'EXPENSE_SAVING_RETRY',
          expiresAt,
        }),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.saveNetworkFailure());
    });

    it('delegates the presented reconfigure control to the reconfiguration use case', async () => {
      const deps = buildMockDeps();
      const binding = payload.actionBinding as { operationId: string; revision: number };
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: payload,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );

      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          callbackData: {
            financialControl: encodeRetryControlCallback(
              'reconfigure',
              binding.operationId,
              binding.revision,
            ),
          },
        }),
        deps,
      );

      expect(mockStartSpreadsheetReconfigurationExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        chatId: '123456789',
        channel: 'telegram',
      });
      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
    });

    it('rejects a retry control from a superseded revision without acting', async () => {
      const deps = buildMockDeps();
      const binding = payload.actionBinding as { operationId: string; revision: number };
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: payload,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );

      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: '',
          callbackData: {
            financialControl: encodeRetryControlCallback(
              'retry',
              binding.operationId,
              binding.revision + 1,
            ),
          },
        }),
        deps,
      );

      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.staleFinancialAction(),
      );
    });

    it.each(['reintentar!', 'por favor reintentar', '"reintentar"', 'reintentar ahora'])(
      'does not authorize a retry from non-exact command %s',
      async (rawMessage) => {
        const deps = buildMockDeps();
        mockGetConversationStateExecute.mockResolvedValue(
          buildConversationState({
            currentState: 'EXPENSE_SAVING_RETRY',
            statePayload: payload,
            expiresAt: new Date(Date.now() + 60_000),
          }),
        );

        await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);

        expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      },
    );

    it('clears expired retry state without invoking a resolution use case', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: payload,
          expiresAt: new Date(Date.now() - 1),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'reintentar' }), deps);

      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
        payload: null,
        expected: {
          revision: '0',
          currentState: 'EXPENSE_SAVING_RETRY',
          expiry: 'expired',
        },
      });
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.saveRetryExpired());
      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
    });

    it('recovers a malformed legacy retry without append, NLP, or success messaging', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: { ...payload, expense: { rawMessage: 'missing review fields' } },
          expiresAt: new Date(Date.now() + 60_000),
        }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'reintentar' }), deps);

      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'IDLE',
        payload: null,
      });
      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockResolveExpenseSummaryActionExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledOnce();
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', expenseCopies.saveRetryExpired());
    });
  });

  it.each(['ONBOARDING_SHEET', 'SETTINGS_FILE'] as const)(
    'recovers %s through cancellation and a new setup/menu with real guarded transitions',
    async (initial) => {
      const deps = buildMockDeps();
      let persisted = buildConversationState({
        currentState: initial,
        statePayload: { selectedFileId: 'file', draft: 'candidate' },
        expiresAt: new Date(Date.now() + 60_000),
      });
      const repository: IConversationStateRepository = {
        findByUserId: () => Promise.resolve(persisted),
        create: () => Promise.resolve(persisted),
        findExpired: () => Promise.resolve([]),
        transition: (input) => {
          if (input.expected.revision !== persisted.revision)
            return Promise.resolve({ status: 'stale' });
          persisted = {
            ...persisted,
            currentState: input.nextState,
            statePayload: input.payload,
            expiresAt: input.expiresAt,
            revision: String(Number(persisted.revision) + 1),
          };
          return Promise.resolve({ status: 'updated', state: persisted });
        },
      };
      deps.transitionState = new TransitionConversationState(repository);
      deps.getConversationState = new GetConversationState(repository);
      deps.cancelConversationFlow = new CancelConversationFlow({
        transitionState: deps.transitionState,
        spreadsheetConfigRepository: deps.spreadsheetConfigRepository,
        mappingCorrectionStateRepository: deps.mappingCorrectionStateRepository!,
        logger: deps.logger,
      });
      mockSpreadsheetConfigFindByUserId.mockResolvedValue(
        initial === 'ONBOARDING_SHEET'
          ? { categoriesConfirmedAt: null }
          : { categoriesConfirmedAt: new Date() },
      );
      const startFile = vi.fn();
      const error = new SpreadsheetError('private provider text', { code: 'STRUCTURE_ERROR' });
      if (initial === 'ONBOARDING_SHEET')
        mockHandleSheetSelectionExecute.mockRejectedValueOnce(error);
      else
        deps.settingsDestinationFlow = {
          reply: () => Promise.reject(error),
          startFile,
        } as unknown as NonNullable<MessageWorkerDeps['settingsDestinationFlow']>;
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: '1' }), deps);
      expect(persisted.currentState).toBe(initial);
      expect(mockSendMessage.mock.calls.at(-1)?.[1]).toContain('cancelar');
      expect(mockSendMessage.mock.calls.at(-1)?.[1]).not.toContain('private provider text');
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      expect(persisted.currentState).toBe('IDLE');
      expect(persisted.statePayload).toBeNull();
      expect(mockSendMessage.mock.calls.at(-1)?.[1]).not.toContain(
        'Escribí cancelar si quieres salir.',
      );
      await processMessageJob(
        buildJob({
          ...baseJobData,
          rawMessage: initial === 'ONBOARDING_SHEET' ? 'empezar' : 'configuración',
        }),
        deps,
      );
      expect(persisted.currentState).toBe(
        initial === 'ONBOARDING_SHEET' ? 'ONBOARDING_START' : 'IDLE',
      );
      if (initial === 'SETTINGS_FILE') {
        expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsControlCopies.recovery);
        expect(startFile).not.toHaveBeenCalled();
      }
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
    },
  );

  describe('effective recovery state', () => {
    it.each(['IDLE', 'ONBOARDING_MAPPING', 'EXPENSE_SAVING_RETRY', 'lookup-failed', 'claimed'])(
      'uses %s after the handler changes context',
      async (destination) => {
        const deps = buildMockDeps();
        const initial = buildConversationState({ currentState: 'ONBOARDING_SHEET' });
        const effective = buildConversationState({
          revision: '9',
          currentState:
            destination === 'claimed'
              ? 'EXPENSE_SAVING_RETRY'
              : destination === 'lookup-failed'
                ? 'IDLE'
                : (destination as ConversationState['currentState']),
          statePayload:
            destination === 'claimed'
              ? {
                  executionClaim: {
                    claimId: 'c',
                    kind: 'retry',
                    operationId: 'o',
                    sourceMessageId: null,
                    status: 'outcome_unknown',
                    target: {},
                  },
                }
              : null,
        });
        mockGetConversationStateExecute.mockResolvedValueOnce(initial);
        if (destination === 'lookup-failed')
          mockGetConversationStateExecute.mockRejectedValueOnce(new Error('db unavailable'));
        else mockGetConversationStateExecute.mockResolvedValueOnce(effective);
        mockHandleSheetSelectionExecute.mockRejectedValueOnce(new Error('provider secret'));
        await processMessageJob(buildJob(baseJobData), deps);
        const expectedContext =
          destination === 'claimed'
            ? 'financially-blocked'
            : destination === 'lookup-failed'
              ? 'unknown'
              : destination === 'IDLE'
                ? 'idle'
                : 'cancellable';
        expect(mockSendMessage).toHaveBeenCalledWith(
          '123456789',
          expenseCopies.fallbackError(expectedContext),
        );
        const recoveryMessage = String(mockSendMessage.mock.calls.at(-1)?.[1]);
        expect(recoveryMessage.split('Escribí cancelar si quieres salir.').length - 1).toBe(
          expectedContext === 'cancellable' ? 1 : 0,
        );
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
        expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
        expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
      },
    );
    it.each(['IDLE', 'EXPENSE_CLARIFYING', 'claimed', 'lookup-failed'])(
      'reloads %s after semantic dispatch rejects a stale reference',
      async (destination) => {
        const deps = buildMockDeps();
        const initial = buildConversationState({
          currentState: 'ONBOARDING_FILE',
          revision: '7',
          statePayload: { fileList: [] },
        });
        mockGetConversationStateExecute.mockResolvedValueOnce(initial);
        if (destination === 'lookup-failed')
          mockGetConversationStateExecute.mockRejectedValueOnce(new Error('db'));
        else
          mockGetConversationStateExecute.mockResolvedValueOnce(
            buildConversationState({
              currentState:
                destination === 'claimed'
                  ? 'EXPENSE_SAVING'
                  : (destination as ConversationState['currentState']),
              revision: '9',
              statePayload:
                destination === 'claimed'
                  ? {
                      executionClaim: {
                        claimId: 'c',
                        kind: 'save',
                        operationId: 'o',
                        sourceMessageId: null,
                        status: 'outcome_unknown',
                        target: {},
                      },
                    }
                  : null,
            }),
          );
        mockObserveSemanticRoutingExecute.mockResolvedValueOnce({
          status: 'option_selection',
          decision: { action: 'select_option', userReference: 'primera' },
          expected: { revision: '7', currentState: 'ONBOARDING_FILE', expiry: 'unexpired' },
          snapshot: { revision: '7', state: 'ONBOARDING_FILE', substep: null, options: [] },
        });
        mockDispatchOptionSelectionExecute.mockResolvedValueOnce({
          status: 'clarification_required',
          reason: 'stale_context',
        });
        await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'primera' }), deps);
        const message = String(mockSendMessage.mock.calls.at(-1)?.[1]);
        expect(message).not.toContain('lista de archivos');
        expect(message.includes('cancelar')).toBe(destination === 'EXPENSE_CLARIFYING');
        expect(message.split('Escribí cancelar si quieres salir.').length - 1).toBe(
          destination === 'EXPENSE_CLARIFYING' ? 1 : 0,
        );
        if (destination === 'claimed')
          expect(message).toBe(expenseCopies.financialOutcomeUnknown());
        expect(mockHandleSpreadsheetFileSelectionExecute).not.toHaveBeenCalled();
        expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
        expect(mockTransitionStateExecute).not.toHaveBeenCalled();
      },
    );
  });
});

describe('createMessageWorker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a Worker with concurrency: 2 and drainDelay: 30', () => {
    const deps = buildMockDeps();
    createMessageWorker(deps);

    const [, , opts] = vi.mocked(Worker).mock.calls[0] as unknown as [
      unknown,
      unknown,
      { concurrency: number; drainDelay: number },
    ];
    expect(opts.concurrency).toBe(2);
    expect(opts.drainDelay).toBe(30);
  });

  it('logs a sanitized structured error once on worker error events', () => {
    const worker = createMessageWorker(buildMockDeps());

    (worker as unknown as { emit: (event: string, ...args: unknown[]) => void }).emit(
      'error',
      new Error('Connection lost'),
    );

    expect(mockLoggerError).toHaveBeenCalledOnce();
    expect(mockLoggerError).toHaveBeenCalledWith({
      msg: 'BullMQ worker error',
      endpoint: 'bullmq',
      code: 'BULLMQ_WORKER_ERROR',
      queue: 'process-message',
      error: 'Connection lost',
    });
  });

  it('notifies once only when a validated contention job finally fails', async () => {
    const worker = createMessageWorker(buildMockDeps());
    const failedJob = {
      id: 'job-1',
      data: baseJobData,
      attemptsMade: 12,
      opts: { attempts: 12 },
      getState: vi.fn().mockResolvedValue('failed'),
    };

    (worker as unknown as { emit: (event: string, ...args: unknown[]) => void }).emit(
      'failed',
      failedJob,
      new UserAlreadyProcessingError(baseJobData.userId),
    );

    await vi.waitFor(() => expect(mockNotifyContention).toHaveBeenCalledOnce());
    expect(mockNotifyContention).toHaveBeenCalledWith({
      channel: baseJobData.channel,
      externalId: baseJobData.externalId,
      externalMessageId: baseJobData.externalMessageId,
    });
    expect(mockGetConversationStateExecute).not.toHaveBeenCalled();
    expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'intermediate retry',
      attemptsMade: 2,
      state: 'delayed',
      data: baseJobData,
      error: new UserAlreadyProcessingError(baseJobData.userId),
    },
    {
      label: 'unrelated error',
      attemptsMade: 12,
      state: 'failed',
      data: baseJobData,
      error: new Error('provider failed'),
    },
    {
      label: 'invalid job',
      attemptsMade: 12,
      state: 'failed',
      data: { ...baseJobData, externalId: '' },
      error: new UserAlreadyProcessingError(baseJobData.userId),
    },
    {
      label: 'wrong user',
      attemptsMade: 12,
      state: 'failed',
      data: baseJobData,
      error: new UserAlreadyProcessingError('other-user'),
    },
    {
      label: 'not final state',
      attemptsMade: 12,
      state: 'delayed',
      data: baseJobData,
      error: new UserAlreadyProcessingError(baseJobData.userId),
    },
  ])('does not notify for $label', async ({ attemptsMade, state, data, error }) => {
    const worker = createMessageWorker(buildMockDeps());
    (worker as unknown as { emit: (event: string, ...args: unknown[]) => void }).emit(
      'failed',
      {
        id: 'job-1',
        data,
        attemptsMade,
        opts: { attempts: 12 },
        getState: vi.fn().mockResolvedValue(state),
      },
      error,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockNotifyContention).not.toHaveBeenCalled();
  });

  it.each([
    { error: new UserAlreadyProcessingError('user-123'), attemptsMade: 2, retry: true },
    { error: new UserAlreadyProcessingError('user-123'), attemptsMade: 12, retry: false },
    {
      error: new Error('Messaging identity does not match job user'),
      attemptsMade: 1,
      retry: false,
    },
    {
      error: new InvalidJobPayloadError('process-message', ['userId']),
      attemptsMade: 1,
      retry: false,
    },
    { error: new Error('Redis unavailable'), attemptsMade: 1, retry: false },
    {
      error: new UserAlreadyProcessingError('user-123'),
      attemptsMade: 2,
      finishedOn: 123,
      retry: false,
    },
  ])(
    'classifies failed attempt $attemptsMade ($error.name, retry=$retry)',
    ({ error, attemptsMade, retry, ...metadata }) => {
      const worker = createMessageWorker(buildMockDeps());
      const failedJob = {
        id: 'job-1',
        attemptsMade,
        ...metadata,
        opts: { attempts: 12 },
      };

      (worker as unknown as { emit: (event: string, ...args: unknown[]) => void }).emit(
        'failed',
        failedJob,
        error,
      );

      expect(mockLoggerError).toHaveBeenCalledWith(
        expect.objectContaining({
          msg: retry
            ? 'process-message job failed; retry scheduled'
            : 'process-message job failed permanently',
          attemptsMade,
          maxAttempts: 12,
          errorType: error.constructor.name,
        }),
      );
    },
  );

  it('retries only contention with bounded exponential delays', () => {
    createMessageWorker(buildMockDeps());
    const strategy = vi.mocked(Worker).mock.calls[0]?.[2]?.settings?.backoffStrategy;
    expect(strategy).toBeTypeOf('function');
    const job = buildJob(baseJobData);
    expect(
      Array.from({ length: 11 }, (_, i) =>
        strategy!(i + 1, 'custom', new UserAlreadyProcessingError('user-123'), job),
      ),
    ).toEqual([500, 1000, 2000, 4000, 5000, 5000, 5000, 5000, 5000, 5000, 5000]);
    expect(
      strategy!(1, 'custom', new Error('Messaging identity does not match job user'), job),
    ).toBe(-1);
    expect(
      strategy!(1, 'custom', new InvalidJobPayloadError('process-message', ['userId']), job),
    ).toBe(-1);
  });

  describe('onboarding escape', () => {
    it('recovers after no tiene, configuración, cancelar and permits a fresh setup', async () => {
      const deps = buildMockDeps();
      const stuck = buildConversationState({
        currentState: 'ONBOARDING_MAPPING',
        statePayload: {
          step: 'no-header',
          selectedFileId: 'file-1',
          selectedSheetName: 'Gastos',
          preview: { rows: [{ index: 1, values: ['Resumen mensual'] }] },
        },
      });
      mockGetConversationStateExecute
        .mockResolvedValueOnce(stuck)
        .mockResolvedValueOnce(stuck)
        .mockResolvedValueOnce(stuck)
        .mockResolvedValueOnce(
          buildConversationState({ currentState: 'IDLE', statePayload: null }),
        );
      mockSpreadsheetConfigFindByUserId.mockResolvedValue({ categoriesConfirmedAt: null });

      for (const rawMessage of ['no tiene', 'configuración', 'cancelar', 'empezar']) {
        await processMessageJob(buildJob({ ...baseJobData, rawMessage }), deps);
      }

      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        onboardingCopies.invalidDataStartRowPrompt(),
      );
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', settingsCopies.finishOnboarding());
      expect(mockCancelConversationFlowExecute).toHaveBeenCalledOnce();
      expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledOnce();
    });

    it('returns a no-header flow to sheet choice on otra hoja', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_MAPPING',
          statePayload: {
            step: 'no-header',
            selectedFileId: 'file-1',
            selectedFileName: 'File',
            provider: 'google',
            sheetList: [
              { name: 'Gastos', index: 0 },
              { name: 'Otra', index: 1 },
            ],
          },
        }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'otra hoja' }), deps);
      expect(mockTransitionStateExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          targetState: 'ONBOARDING_SHEET',
          payload: expect.objectContaining({ step: 'choose-another-sheet' }) as Record<
            string,
            unknown
          >,
        }),
      );
      expect(mockHandleSheetSelectionExecute).toHaveBeenCalledOnce();
      expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
    });

    it.each([
      'ONBOARDING_START',
      'ONBOARDING_DRIVE',
      'ONBOARDING_FILE',
      'ONBOARDING_SHEET',
      'ONBOARDING_VALIDATING_ACCESS',
      'ONBOARDING_MAPPING',
      'ONBOARDING_CATEGORIES',
    ] as const)('routes cancelar before the %s step handler', async (fsmState) => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: fsmState, statePayload: { step: 'no-header' } }),
      );

      await processMessageJob(buildJob({ ...baseJobData, rawMessage: ' Cancelar ' }), deps);

      expect(mockCancelConversationFlowExecute).toHaveBeenCalledOnce();
      expect(mockInitiateCloudConnectionExecute).not.toHaveBeenCalled();
      expect(mockHandleSpreadsheetFileSelectionExecute).not.toHaveBeenCalled();
      expect(mockHandleSheetSelectionExecute).not.toHaveBeenCalled();
      expect(mockValidateSpreadsheetAccessExecute).not.toHaveBeenCalled();
      expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
      expect(mockDetectCategoriesExecute).not.toHaveBeenCalled();
    });

    it.each(['resume', 'no-header', 'proposal'])('escapes mapping substep %s', async (step) => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_MAPPING',
          statePayload: step === 'proposal' ? { mappings: [] } : { step },
        }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'salir' }), deps);
      expect(mockCancelConversationFlowExecute).toHaveBeenCalledOnce();
      expect(mockInferColumnMappingExecute).not.toHaveBeenCalled();
      expect(mockCorrectColumnMappingExecute).not.toHaveBeenCalled();
      expect(mockTransitionStateExecute).not.toHaveBeenCalled();
    });

    it('keeps no as a contextual mapping answer', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'ONBOARDING_MAPPING',
          statePayload: { step: 'no-header' },
        }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'no' }), deps);
      expect(mockCancelConversationFlowExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        onboardingCopies.invalidDataStartRowPrompt(),
      );
    });

    it('restarts incomplete setup from IDLE with empezar', async () => {
      const deps = buildMockDeps();
      mockSpreadsheetConfigFindByUserId.mockResolvedValue({ categoriesConfirmedAt: null });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'empezar' }), deps);
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_START',
        payload: { promptShown: true },
      });
      expect(mockInitiateCloudConnectionExecute).toHaveBeenCalledOnce();
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
    });

    it('does not register an expense against an incomplete destination', async () => {
      const deps = buildMockDeps();
      mockSpreadsheetConfigFindByUserId.mockResolvedValue({ categoriesConfirmedAt: null });
      mockObserveSemanticRoutingExecute.mockResolvedValue({
        status: 'expense_action',
        decision: { action: 'register_expense' },
      });
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({ currentState: 'IDLE' }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'Cafe 850' }), deps);
      expect(mockTransitionStateExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_START',
        payload: { promptShown: true },
      });
      expect(mockSendMessage).toHaveBeenCalledWith('123456789', onboardingCopies.setupRequired());
      expect(mockRegisterExpenseInterpret).not.toHaveBeenCalled();
      expect(mockObserveSemanticRoutingExecute).toHaveBeenCalledOnce();
    });
  });

  describe('non-onboarding escape', () => {
    it.each([
      'SETTINGS_MENU',
      'SETTINGS_OAUTH',
      'SETTINGS_FILE',
      'SETTINGS_SHEET',
      'SETTINGS_MAPPING',
      'SETTINGS_CATEGORIES',
      'EXPENSE_SAVING_RETRY',
      'EXPENSE_SAVING',
      'EXPENSE_UNDO_CONFIRMING',
    ] as const)(
      'routes explicit cancellation from %s before semantic dispatch',
      async (fsmState) => {
        const deps = buildMockDeps();
        const observed = buildConversationState({
          currentState: fsmState,
          statePayload: { draft: 'pending' },
        });
        mockGetConversationStateExecute.mockResolvedValue(observed);
        await processMessageJob(
          buildJob({
            ...baseJobData,
            rawMessage: fsmState === 'SETTINGS_MENU' ? '/cancelar' : ' EXIT ',
          }),
          deps,
        );
        expect(mockCancelConversationFlowExecute).toHaveBeenCalledWith(
          expect.objectContaining({ state: observed, source: 'text' }),
        );
        expect(mockObserveSemanticRoutingExecute).not.toHaveBeenCalled();
        expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
        expect(mockUndoLastExpenseExecute).not.toHaveBeenCalled();
        expect(mockQueuePendingExpenseExecute).not.toHaveBeenCalled();
        expect(mockStartSpreadsheetReconfigurationExecute).not.toHaveBeenCalled();
      },
    );

    it('does not clear a claimed financial state', async () => {
      const deps = buildMockDeps();
      mockGetConversationStateExecute.mockResolvedValue(
        buildConversationState({
          currentState: 'EXPENSE_SAVING_RETRY',
          statePayload: {
            executionClaim: {
              claimId: 'claim-1',
              kind: 'retry',
              operationId: 'operation-1',
              sourceMessageId: null,
              status: 'in_flight',
              target: {},
            },
          },
        }),
      );
      await processMessageJob(buildJob({ ...baseJobData, rawMessage: 'cancelar' }), deps);
      expect(mockCancelConversationFlowExecute).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith(
        '123456789',
        expenseCopies.financialOutcomeUnknown(),
      );
      expect(mockRetryExpenseSaveExecute).not.toHaveBeenCalled();
    });
  });
});
