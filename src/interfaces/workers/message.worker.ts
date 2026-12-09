import type { DispatchSettingsInteraction } from '../../application/use-cases/spreadsheet/DispatchSettingsInteraction';
import {
  currentSettingsPresentation,
  isSettingsInteractionScope,
  isSettingsCandidate,
} from '../../application/services/settings-interactions';
import type { EnterSpreadsheetSettings } from '../../application/use-cases/spreadsheet/EnterSpreadsheetSettings';
import type { RequestSettingsControls } from '../../application/use-cases/spreadsheet/RequestSettingsControls';
import { parseSettingsCallback } from '../../domain/value-objects/settings-callback';
import { settingsControlCopies } from '../../application/services/settings-interactions';
import {
  isExpenseChoiceScope,
  parseChoiceRecoveryCommand,
  expenseChoiceGuidance,
  expenseChoiceStale,
  expenseChoiceCopies,
} from '../../application/services/expense-choice-controls';
import type { RequestExpenseChoiceControls } from '../../application/use-cases/expense/RequestExpenseChoiceControls';
import type { DispatchExpenseChoiceSelection } from '../../application/use-cases/expense/DispatchExpenseChoiceSelection';
import type { RequestExpenseReviewControls } from '../../application/use-cases/expense/RequestExpenseReviewControls';
import {
  isExplicitReviewScope,
  parseReviewRecoveryCommand,
  reviewControlsGuidance,
  parseExpensePaymentCommand,
} from '../../application/services/expense-review-controls';
import { ExpenseDateInvalidError } from '../../application/services/ExpenseDateInvalidError';
import type { MessageBlocks } from '../../application/copies/compose-message';
// LAYER: Interfaces
// BullMQ worker — Stage 2 of the async pipeline (ADR-005).
// Consumes `process-message` jobs in the same persistent process as Fastify.
// Responsibilities: FSM → NLP → user response.

import {
  readRecoveryState,
  resolveRecoveryContext,
} from '../../application/services/recovery-context';
import { expenseGuidanceBlocks, recoveryGuidance } from '../../application/copies/expense.copies';
import { spreadsheetRecoveryCopies } from '../../application/copies/spreadsheet-recovery.copies';

import { Worker, type Job } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { RegisterExpenseUseCase } from '../../application/use-cases/expense/RegisterExpense';
import { RecoveredExpenseExtractionError } from '../../application/use-cases/expense/RecoverExpenseExtraction';
import { currentDataQueryCopy } from '../../application/copies/current-data-queries.copies';
import type { ListExpenseCategories } from '../../application/use-cases/expense/ListExpenseCategories';
import type { GetCurrentSpreadsheetDestination } from '../../application/use-cases/conversation/GetCurrentSpreadsheetDestination';
import { isCurrentDataQueryScope } from '../../application/services/current-data-query';
import type { DispatchExpenseSemanticAction } from '../../application/use-cases/expense/DispatchExpenseSemanticAction';
import type { DispatchControlSemanticAction } from '../../application/use-cases/expense/DispatchControlSemanticAction';
import type { PresentUndoConfirmation } from '../../application/use-cases/expense/PresentUndoConfirmation';
import type { FinancialControlPresenter } from '../../application/ports/output/financial-control.presenter';
import type { CompleteExpenseClarification } from '../../application/use-cases/expense/CompleteExpenseClarification';
import type { CorrectExpenseUseCase } from '../../application/use-cases/expense/CorrectExpenseUseCase';
import type { GenerateExpenseSummaryUseCase } from '../../application/use-cases/expense/GenerateExpenseSummaryUseCase';
import type {
  ResolveExpenseSummaryActionOutcome,
  ResolveExpenseSummaryActionUseCase,
} from '../../application/use-cases/expense/ResolveExpenseSummaryActionUseCase';
import type { CancelExpenseRegistrationUseCase } from '../../application/use-cases/expense/CancelExpenseRegistrationUseCase';
import type { CancelConversationFlow } from '../../application/use-cases/conversation/CancelConversationFlow';
import type { UndoLastExpenseUseCase } from '../../application/use-cases/expense/UndoLastExpense';
import type { RetryExpenseSaveUseCase } from '../../application/use-cases/expense/RetryExpenseSaveUseCase';
import type { QueuePendingExpense } from '../../application/use-cases/expense/QueuePendingExpense';
import type { ClassifyFreeTextExpenseIntent } from '../../application/use-cases/conversation/ClassifyFreeTextExpenseIntent';
import type { SendExpenseGuidance } from '../../application/use-cases/conversation/SendExpenseGuidance';
import type { ObserveSemanticRouting } from '../../application/services/semantic-router/ObserveSemanticRouting';
import type { GetContextualHelp } from '../../application/use-cases/conversation/GetContextualHelp';
import { contextualHelpCopies } from '../../application/copies/contextual-help.copies';
import type {
  DeterministicRoutingPolicy,
  DeterministicRoutingDecision,
} from '../../application/services/semantic-router/deterministic-routing';
import type {
  ResolveExpenseReviewReplyOutcome,
  ResolveExpenseReviewReplyUseCase,
} from '../../application/use-cases/expense/ResolveExpenseReviewReplyUseCase';
import type { TransitionConversationState } from '../../application/use-cases/conversation/TransitionConversationState';
import type { IUserProfilePort } from '../../domain/ports/IUserProfilePort';
import type { AccessRequestRepository } from '../../domain/ports/AccessRequestRepository';
import type { RequestAccess } from '../../application/use-cases/user/RequestAccess';
import type { OAuthAccessTokenProvider } from '../../application/services/OAuthAccessTokenService';
import type { OperatorMailPort } from '../../application/ports/OperatorMailPort';
import { markAccessWelcomeShown } from '../../application/use-cases/conversation/markAccessWelcomeShown';
import { operatorMailFailureContext } from '../../application/ports/OperatorMailPort';
import { SpreadsheetError } from '../../domain/errors/SpreadsheetError';
import { accessCopies } from '../../application/copies/access.copies';
import type { RecoverCorruptedState } from '../../application/use-cases/conversation/RecoverCorruptedState';
import type { GetConversationState } from '../../application/use-cases/conversation/GetConversationState';
import type { IUserProcessingLock } from '../../application/ports/UserProcessingLock';
import {
  getFinancialExecutionClaim,
  type ConversationState,
} from '../../domain/entities/ConversationState';
import type { MessagingOutputPort } from '../../application/ports/output/messaging.port';
import type { ExpenseSummaryPresenter } from '../../application/ports/output/expense-summary.presenter';
import {
  ProcessMessageJobDataSchema,
  type ProcessMessageJobData,
} from '../../application/ports/ProcessMessageJob';
import { InvalidJobPayloadError } from '../../application/ports/InvalidJobPayloadError';
import { AccountDeletionInProgressError } from '../../application/ports/AccountExternalWorkFence';
import { parseCategoryOnboardingState } from '../../application/dtos/CategoryOnboardingState';
import { BULLMQ_WORKER_DRAIN_DELAY_SECONDS, registerBullMqErrorListener } from './bullMqRuntime';
import { assertRestoreSafe } from './restoreQuarantine';
import {
  tryNormalizeExpenseReviewPayload,
  type ExpenseReviewPayload,
} from '../../domain/value-objects/expense-review-payload';
import type {
  IUserRepository,
  IMappingCorrectionStateRepository,
  IExpenseRecordRepository,
  ISpreadsheetConfigRepository,
} from '../../domain/ports/repositories';
import { ColumnMappingCorrectionState } from '../../domain/value-objects/ColumnMappingCorrectionState';
import {
  SUPPORTED_GASTTO_FIELDS,
  type ColumnMapping,
  type GasttoField,
} from '../../domain/entities/SpreadsheetConfig';
import type { MappingCorrection } from '../../domain/value-objects/ColumnMappingCorrectionState';
import type { InitiateCloudConnection } from '../../application/use-cases/spreadsheet/InitiateCloudConnection';
import type { CancelCloudConnection } from '../../application/use-cases/spreadsheet/CancelCloudConnection';
import type { HandleSpreadsheetFileSelection } from '../../application/use-cases/spreadsheet/HandleSpreadsheetFileSelection';
import type { DispatchOptionSelection } from '../../application/use-cases/spreadsheet/DispatchOptionSelection';
import type { HandleSheetSelection } from '../../application/use-cases/spreadsheet/HandleSheetSelection';
import type { ValidateSpreadsheetAccess } from '../../application/use-cases/spreadsheet/ValidateSpreadsheetAccess';
import type { InferColumnMapping } from '../../application/use-cases/spreadsheet/InferColumnMapping';
import type { ConfirmColumnMapping } from '../../application/use-cases/spreadsheet/ConfirmColumnMapping';
import type { CorrectColumnMapping } from '../../application/use-cases/spreadsheet/CorrectColumnMapping';
import type { DetectCategories } from '../../application/use-cases/spreadsheet/DetectCategories';
import type { ConfirmCategories } from '../../application/use-cases/spreadsheet/ConfirmCategories';
import type { ModifyCategoryVocabulary } from '../../application/use-cases/spreadsheet/ModifyCategoryVocabulary';
import type { StartSpreadsheetReconfigurationUseCase } from '../../application/use-cases/spreadsheet/StartSpreadsheetReconfigurationUseCase';
import { UserAlreadyProcessingError } from '../../domain/errors/UserAlreadyProcessingError';
import type { NotifyMessageProcessingContention } from '../../application/use-cases/conversation/NotifyMessageProcessingContention';
import { StaleConversationStateError } from '../../domain/errors/StaleConversationStateError';
import { onboardingCopies } from '../../application/copies/onboarding.copies';
import { expenseCopies } from '../../application/copies/expense.copies';
import { settingsCopies } from '../../application/copies/settings.copies';
import {
  RequestAccountDeletion,
  accountDeletionCopies,
  isExactAccountDeletionConfirmation,
} from '../../application/use-cases/user/RequestAccountDeletion';
import type { GetSpreadsheetSettings } from '../../application/use-cases/spreadsheet/GetSpreadsheetSettings';
import type { StartSettingsReauthorization } from '../../application/use-cases/spreadsheet/StartSettingsReauthorization';
import type { SettingsOAuthCleanup } from '../../application/use-cases/spreadsheet/SettingsOAuthCleanup';
import type { SettingsDestinationFlow } from '../../application/use-cases/spreadsheet/SettingsDestinationFlow';
import type { SettingsVocabularyFlow } from '../../application/use-cases/spreadsheet/SettingsVocabularyFlow';
import type { ResolveExpensePaymentMethod } from '../../application/use-cases/expense/ResolveExpensePaymentMethod';
import type { ResolveExpenseCategoryChoice } from '../../application/use-cases/expense/ResolveExpenseCategoryChoice';
import {
  parseExpenseCategoryChoice,
  parseExpenseChoiceRecovery,
  type ExpenseCategoryChoiceState,
} from '../../application/use-cases/expense/ExpenseCategoryChoiceState';
import { parseSettingsVocabularyPayload } from '../../application/use-cases/spreadsheet/SettingsVocabularyFlow';
import { parseSettingsOAuthPayload } from '../../application/use-cases/spreadsheet/SettingsOAuthFlow';
import { randomUUID } from 'node:crypto';
import {
  isConfirmIntent,
  isOnboardingConfirmIntent,
  isCancelIntent,
  isExplicitCancelCommand,
  isStartOnboardingCommand,
  isUndoIntent,
  isListColumnsIntent,
  isIdkVariant,
} from '../../application/utils/intents';
import {
  isNewExpenseDuringClarification,
  buildCurrencyOptions,
  formatCurrencyOption,
} from '../../application/utils/clarification';
import { ExpenseClarificationState } from '../../domain/value-objects/expense-clarification-state';
import { ExpenseCorrectionState } from '../../domain/value-objects/expense-correction-state';
import { parseExpenseSaveRetryPayload } from '../../domain/value-objects/expense-save-retry-payload';
import { parseExpenseUndoPayload } from '../../domain/value-objects/expense-undo-payload';
import {
  parseFinancialControlCallback,
  type FinancialControlCallback,
} from '../../domain/value-objects/financial-control-callback';
import { isExpenseLikeIntent } from '../../domain/value-objects/FreeTextIntent';
import { advanceExpenseReviewBinding } from '../../domain/value-objects/expense-review-binding';

// Lock TTL must exceed the longest possible job duration (LLM + side effects).
// The worker's lockDuration is 2 min, so 3 min provides a generous safety margin
// without renewal complexity.
const USER_LOCK_TTL_MS = 180_000;
const USER_LOCK_RENEW_MS = 30_000;

export interface MessageWorkerDeps {
  dispatchSettingsInteraction?: DispatchSettingsInteraction;
  enterSpreadsheetSettings?: Pick<EnterSpreadsheetSettings, 'execute'>;
  requestSettingsControls?: RequestSettingsControls;
  getCurrentSpreadsheetDestination?: Pick<GetCurrentSpreadsheetDestination, 'execute'> | undefined;
  listExpenseCategories?: Pick<ListExpenseCategories, 'execute'> | undefined;
  requestExpenseReviewControls?: Pick<RequestExpenseReviewControls, 'execute'> | undefined;
  getContextualHelp?: Pick<GetContextualHelp, 'execute'> | undefined;
  restoreGuard?: { assertCurrent(): Promise<void> };
  accountDeletionEnabled?: boolean;
  accountDeletionGate?: { isDeleting(userId: string): Promise<boolean> };
  accountDeletion?: {
    confirm(input: {
      userId: string;
      channel: string;
      externalId: string;
      revision: string;
    }): Promise<boolean>;
    queue: { add(name: string, data: { userId: string }): Promise<unknown> };
  };
  redis: Redis;
  logger: Logger;
  userProcessingLock: IUserProcessingLock;
  registerExpense: RegisterExpenseUseCase | null;
  queuePendingExpense: QueuePendingExpense;
  classifyFreeTextExpenseIntent: ClassifyFreeTextExpenseIntent;
  deterministicRoutingPolicy: DeterministicRoutingPolicy;
  observeSemanticRouting: ObserveSemanticRouting;
  dispatchExpenseSemanticAction: DispatchExpenseSemanticAction;
  dispatchControlSemanticAction?: DispatchControlSemanticAction | null;
  dispatchOptionSelection?: DispatchOptionSelection | null;
  completeExpenseClarification: CompleteExpenseClarification;
  sendGuidance: SendExpenseGuidance;
  correctExpense: CorrectExpenseUseCase | null;
  resolveExpenseCategoryChoice?: ResolveExpenseCategoryChoice | null;
  requestExpenseChoiceControls?: RequestExpenseChoiceControls | null;
  dispatchExpenseChoiceSelection?: DispatchExpenseChoiceSelection | null;
  generateExpenseSummary: GenerateExpenseSummaryUseCase | null;
  resolveExpenseSummaryAction: ResolveExpenseSummaryActionUseCase | null;
  cancelExpenseRegistration: CancelExpenseRegistrationUseCase;
  cancelConversationFlow: CancelConversationFlow;
  spreadsheetConfigRepository: ISpreadsheetConfigRepository;
  resolveExpenseReviewReply: ResolveExpenseReviewReplyUseCase | null;
  retryExpenseSave?: RetryExpenseSaveUseCase | null;
  undoLastExpense?: UndoLastExpenseUseCase | null | undefined;
  presentUndoConfirmation?: PresentUndoConfirmation | null;
  financialControls?: FinancialControlPresenter | null;
  getConversationState: GetConversationState;
  transitionState: TransitionConversationState;
  expenseSummaryPresenterFactory?: (
    messaging: MessagingOutputPort,
    chatId: string,
  ) => ExpenseSummaryPresenter;
  recoverCorruptedState: RecoverCorruptedState;
  userRepo: IUserRepository;
  messagingAdapters: Record<'telegram' | 'whatsapp', MessagingOutputPort>;
  notifyMessageProcessingContention: NotifyMessageProcessingContention;
  userProfilePort?: IUserProfilePort | null;
  expenseRecordRepo?: IExpenseRecordRepository | null;
  mappingCorrectionStateRepository?: IMappingCorrectionStateRepository | null;
  initiateCloudConnection?: InitiateCloudConnection | null;
  cancelCloudConnection?: CancelCloudConnection | null;
  handleSpreadsheetFileSelection?: HandleSpreadsheetFileSelection | null;
  handleSheetSelection?: HandleSheetSelection | null;
  validateSpreadsheetAccess?: ValidateSpreadsheetAccess | null;
  inferColumnMapping?: InferColumnMapping | null;
  confirmColumnMapping?: ConfirmColumnMapping | null;
  correctColumnMapping?: CorrectColumnMapping | null;
  detectCategories?: DetectCategories | null;
  confirmCategories?: ConfirmCategories | null;
  modifyCategoryVocabulary?: ModifyCategoryVocabulary | null;
  startSpreadsheetReconfiguration?: StartSpreadsheetReconfigurationUseCase | null;
  getSpreadsheetSettings?: GetSpreadsheetSettings | null;
  startSettingsReauthorization?: StartSettingsReauthorization | null;
  settingsOAuthCleanup?: SettingsOAuthCleanup | null;
  settingsDestinationFlow?: SettingsDestinationFlow | null;
  settingsVocabularyFlow?: SettingsVocabularyFlow | null;
  resolveExpensePaymentMethod?: ResolveExpensePaymentMethod | null;
  accessRequests?: AccessRequestRepository | undefined;
  requestAccess?: RequestAccess | undefined;
  oauthAdmission?: OAuthAccessTokenProvider | undefined;
  operatorMail?: OperatorMailPort | undefined;
}

export async function processMessageJob(
  job: Job<ProcessMessageJobData>,
  opts: MessageWorkerDeps,
): Promise<void> {
  const parsed = ProcessMessageJobDataSchema.safeParse(job.data);
  if (!parsed.success) {
    throw new InvalidJobPayloadError(
      'process-message',
      parsed.error.issues.map((issue) => issue.path.join('.')),
    );
  }
  const data = parsed.data;
  const { userId, channel, externalId } = data;

  if (await opts.accountDeletionGate?.isDeleting(userId)) return;

  const identity = await opts.userRepo.findByMessagingIdentity(channel, externalId);
  if (identity?.userId !== userId) {
    throw new Error('Messaging identity does not match job user');
  }

  // Acquire per-user lock to serialize processing of concurrent
  // messages from the same user (ADR-011 gap). Must happen before
  // any side effect (FSM read, LLM call, send) so BullMQ retry
  // does not duplicate user-facing messages.
  const lockToken = await opts.userProcessingLock.acquire(userId, USER_LOCK_TTL_MS);
  if (!lockToken) {
    throw new UserAlreadyProcessingError(userId);
  }

  let renewalInFlight = false;
  let leaseValid = true;
  const ownsExecution = async (): Promise<boolean> => {
    if (!leaseValid) return false;
    try {
      const owned = await opts.userProcessingLock.isOwned(userId, lockToken);
      if (!owned) leaseValid = false;
      return owned;
    } catch {
      leaseValid = false;
      return false;
    }
  };
  const renewalTimer = setInterval(() => {
    if (renewalInFlight) return;
    renewalInFlight = true;
    void opts.userProcessingLock
      .renew(userId, lockToken, USER_LOCK_TTL_MS)
      .then((renewed) => {
        if (!renewed) {
          leaseValid = false;
          opts.transitionState.invalidateExecution(userId);
          opts.logger.error({
            msg: 'Lost per-user processing lock during renewal',
            endpoint: 'processMessageJob',
            code: 'LOCK_RENEW_LOST',
            userId,
          });
        }
      })
      .catch((error: unknown) => {
        leaseValid = false;
        opts.transitionState.invalidateExecution(userId);
        opts.logger.error({
          msg: 'Failed to renew per-user processing lock',
          endpoint: 'processMessageJob',
          code: 'LOCK_RENEW_FAILED',
          userId,
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        renewalInFlight = false;
      });
  }, USER_LOCK_RENEW_MS);
  renewalTimer.unref();

  try {
    if (await opts.accountDeletionGate?.isDeleting(userId)) return;
    const messaging = opts.messagingAdapters[channel];

    let conversationState = await opts.getConversationState.execute({ userId });
    let earlySemanticTurn: Awaited<ReturnType<ObserveSemanticRouting['execute']>> | undefined;
    const processObservedMessage = async () => {
      if (!leaseValid) return;
      await opts.transitionState.assertExecutionIsCurrent(userId);
      const currentState = conversationState?.currentState ?? 'IDLE';
      const migratedReview = isExplicitReviewScope(conversationState, channel);
      const migratedSettings = isSettingsInteractionScope(conversationState, channel);
      const migratedChoice = isExpenseChoiceScope(conversationState, channel);
      let earlySemanticObserved = false;
      const observeInformationBeforeOAuth = async (): Promise<boolean> => {
        if (
          earlySemanticObserved ||
          (!opts.getContextualHelp &&
            !opts.listExpenseCategories &&
            !opts.getCurrentSpreadsheetDestination &&
            !migratedReview) ||
          !conversationState ||
          !['IDLE', 'EXPENSE_REVIEW'].includes(currentState) ||
          data.callbackData !== undefined ||
          (!migratedReview &&
            !migratedChoice &&
            (data.rawMessage.trim().toLowerCase() === 'continuar' ||
              isStartOnboardingCommand(data.rawMessage) ||
              (channel !== 'telegram' && isSettingsCommand(data.rawMessage)) ||
              parseExpensePaymentCommand(data.rawMessage) !== null))
        )
          return false;
        const deterministicDecision: DeterministicRoutingDecision = migratedReview
          ? { kind: 'fsm_handler' }
          : opts.deterministicRoutingPolicy.decide({
              state: currentState,
              rawMessage: data.rawMessage,
              hasCallback: false,
            });
        if (
          !migratedReview &&
          deterministicDecision.kind === 'sensitive_command' &&
          !(channel === 'telegram' && deterministicDecision.command === 'settings')
        )
          return false;
        earlySemanticObserved = true;
        try {
          return await opts.transitionState.runWithState(conversationState, async () => {
            if (getFinancialExecutionClaim(conversationState?.statePayload ?? null) !== null) {
              await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
              return true;
            }
            // An informational message must not prolong the one-message immediate-undo grant.
            if (conversationState && (migratedReview || !isUndoIntent(data.rawMessage))) {
              conversationState = await consumeImmediateUndoEligibility(conversationState, opts);
            }
            if (!conversationState) return false;
            earlySemanticTurn = await opts.observeSemanticRouting.execute({
              userId,
              externalMessageId: data.externalMessageId,
              rawMessage: data.rawMessage,
              conversationState,
              deterministicDecision,
              channel,
            });
            await opts.transitionState.assertExecutionIsCurrent(userId);
            if (
              earlySemanticTurn.status === 'clarification' &&
              isCurrentDataQueryScope(conversationState, channel) &&
              (opts.listExpenseCategories || opts.getCurrentSpreadsheetDestination)
            ) {
              await messaging.sendMessage(
                externalId,
                currentState === 'IDLE' && earlySemanticTurn.reason === 'router_failure'
                  ? 'No pude interpretar la consulta. Podés volver a preguntar.'
                  : await currentSemanticGuidance(opts, userId, channel, earlySemanticTurn.reason),
              );
              return true;
            }
            if (earlySemanticTurn.status === 'query_action') {
              const turn = earlySemanticTurn;
              const operation =
                turn.decision.action === 'list_expense_categories'
                  ? opts.listExpenseCategories
                  : opts.getCurrentSpreadsheetDestination;
              const result = operation
                ? await operation.execute({
                    userId,
                    externalId,
                    channel,
                    expected: turn.expected,
                  })
                : { code: 'unavailable' as const };
              try {
                await opts.transitionState.assertExecutionIsCurrent(userId);
              } catch (error) {
                opts.observeSemanticRouting.recordQueryDispatch?.(
                  turn,
                  { code: 'lease_lost' },
                  'failure',
                  Boolean(operation),
                );
                throw error;
              }
              if (!leaseValid) {
                opts.observeSemanticRouting.recordQueryDispatch?.(
                  turn,
                  { code: 'lease_lost' },
                  'failure',
                  Boolean(operation),
                );
                return true;
              }
              try {
                const delivery = await messaging.sendMessage(
                  externalId,
                  result.code === 'stale_context' || result.code === 'invalid_state_context'
                    ? await currentSemanticGuidance(opts, userId, channel, 'stale_context')
                    : currentDataQueryCopy(
                        result,
                        opts.transitionState.currentState(userId),
                        Boolean(opts.getContextualHelp),
                      ),
                );
                opts.observeSemanticRouting.recordQueryDispatch?.(
                  turn,
                  result,
                  delivery.status,
                  Boolean(operation),
                );
              } catch {
                opts.observeSemanticRouting.recordQueryDispatch?.(
                  turn,
                  result,
                  'failure',
                  Boolean(operation),
                );
                opts.logger.error({
                  msg: 'Current data query delivery failed',
                  endpoint: 'processMessageJob',
                  code: 'CURRENT_DATA_QUERY_DELIVERY_FAILED',
                  userId,
                });
              }
              return true;
            }
            if (earlySemanticTurn.status !== 'help_action') return false;
            if (!opts.getContextualHelp) return false;
            const turn = earlySemanticTurn;
            const result = await opts.getContextualHelp.execute({
              userId,
              externalId,
              channel,
              expected: turn.expected,
              topic: turn.decision.topic,
            });
            await opts.transitionState.assertExecutionIsCurrent(userId);
            if (!leaseValid) return true;
            try {
              const delivery = await messaging.sendMessage(
                externalId,
                result.code === 'stale_context' || result.code === 'invalid_state_context'
                  ? await currentSemanticGuidance(opts, userId, channel, 'stale_context')
                  : contextualHelpCopies.render(result),
              );
              opts.observeSemanticRouting.recordHelpDispatch?.(turn, result, delivery.status);
            } catch {
              opts.observeSemanticRouting.recordHelpDispatch?.(turn, result, 'failure');
              opts.logger.error({
                msg: 'Contextual help delivery failed',
                endpoint: 'processMessageJob',
                code: 'CONTEXTUAL_HELP_DELIVERY_FAILED',
                userId,
              });
            }
            return true;
          });
        } catch (error) {
          if (error instanceof StaleConversationStateError || !leaseValid) return true;
          opts.logger.error({
            msg: 'Contextual help turn failed',
            endpoint: 'processMessageJob',
            code: 'CONTEXTUAL_HELP_TURN_FAILED',
            userId,
          });
          await messaging.sendMessage(
            externalId,
            await currentSemanticGuidance(opts, userId, channel, 'unsupported_action'),
          );
          return true;
        }
      };
      const handleChoiceRecovery = async (): Promise<boolean> => {
        const callback = data.callbackData !== undefined && 'choice' in data.callbackData;
        const command =
          data.callbackData === undefined ? parseChoiceRecoveryCommand(data.rawMessage) : null;
        if (!callback && !command) return false;
        if (command === '/cancelar' && !migratedChoice) return false;
        if (!conversationState || !migratedChoice) {
          await messaging.sendMessage(
            externalId,
            command === '/opciones' ? expenseChoiceCopies.noActive : expenseChoiceStale,
          );
          return true;
        }
        await opts.transitionState.assertExecutionIsCurrent(userId);
        if (getFinancialExecutionClaim(conversationState.statePayload)) {
          await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
          return true;
        }
        const expected = opts.transitionState.precondition(conversationState, 'unexpired');
        if (command === '/cancelar') {
          const choice = parseExpenseChoiceRecovery(conversationState.statePayload);
          const result = await opts.cancelExpenseRegistration.execute({
            userId,
            chatId: externalId,
            channel,
            currentState: 'EXPENSE_CORRECTING',
            expected,
            source: 'formal',
            rawMessage: data.rawMessage,
            completedCount: choice?.original.queueRegisteredCount ?? 0,
          });
          if (result.status !== 'cancelled')
            await messaging.sendMessage(externalId, expenseChoiceStale);
        } else if (callback) {
          const result = await opts.requestExpenseChoiceControls?.handleCallback({
            userId,
            externalId,
            channel,
            expected,
            callbackData:
              data.callbackData && 'choice' in data.callbackData ? data.callbackData.choice : '',
            receivedAt: data.receivedAt,
          });
          opts.logger.info?.({
            event: 'expense_choice_callback',
            kind: parseExpenseCategoryChoice(conversationState.statePayload)?.kind ?? 'unknown',
            outcome: result?.status ?? 'unavailable',
          });
          if (result?.status === 'review')
            await presentExpenseChoiceReview(userId, result.payload, messaging, externalId, opts);
          else if (result?.status === 'choose')
            await presentCurrentExpenseChoice(userId, externalId, channel, opts, messaging);
          else if (result?.status === 'confirm')
            await presentCurrentExpenseChoice(userId, externalId, channel, opts, messaging);
          else if (result?.status !== 'presented' && result?.status !== 'cancelled')
            await messaging.sendMessage(
              externalId,
              result?.status === 'delivery_failed' || result?.status === 'unavailable'
                ? expenseChoiceCopies.unavailable
                : expenseChoiceStale,
            );
        } else {
          await presentCurrentExpenseChoice(userId, externalId, channel, opts, messaging);
        }
        return true;
      };
      const presentSettingsAfterAction = async (): Promise<void> => {
        const state = opts.transitionState.currentState(userId);
        if (!isSettingsInteractionScope(state, channel) || !state) return;
        if (currentSettingsPresentation(state)) return;
        const result = await opts.requestSettingsControls?.execute({
          userId,
          externalId,
          channel,
          expected: opts.transitionState.precondition(state, 'unexpired'),
        });
        if (result?.status !== 'presented')
          await messaging.sendMessage(externalId, settingsControlCopies.recovery);
      };
      const handleSettingsRecovery = async (): Promise<boolean> => {
        if (channel !== 'telegram' || !conversationState) return false;
        const callback =
          data.callbackData && 'settings' in data.callbackData
            ? parseSettingsCallback(data.callbackData.settings)
            : null;
        const command =
          data.callbackData === undefined ? data.rawMessage.trim().toLowerCase() : null;
        if (!callback && command !== '/ajustes' && command !== '/cancelar') return false;
        if (getFinancialExecutionClaim(conversationState.statePayload)) {
          await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
          return true;
        }
        if (command === '/cancelar' && (migratedReview || migratedChoice)) return false;
        if (command === '/cancelar') {
          if (currentState === 'IDLE') {
            conversationState = await consumeImmediateUndoEligibility(conversationState, opts);
            return true;
          }
          if (
            currentState.startsWith('EXPENSE_') &&
            [
              'EXPENSE_RECEIVING',
              'EXPENSE_CLARIFYING',
              'EXPENSE_CORRECTING',
              'EXPENSE_REVIEW',
            ].includes(currentState)
          ) {
            await opts.cancelExpenseRegistration.execute({
              userId,
              chatId: externalId,
              currentState,
              channel,
              source: 'formal',
              expected: opts.transitionState.precondition(conversationState, 'unexpired'),
              rawMessage: data.rawMessage,
            });
          } else {
            await opts.cancelConversationFlow.execute({
              userId,
              externalId,
              channel,
              state: conversationState,
              source: 'text',
              messagingPort: messaging,
            });
          }
          return true;
        }
        conversationState = await consumeImmediateUndoEligibility(conversationState, opts);
        const input = {
          userId,
          externalId,
          channel,
          expected: opts.transitionState.precondition(conversationState, 'unexpired'),
        } as const;
        const recordSettingsAction = (action: string, outcome: string): void => {
          opts.logger.info?.({
            event: 'settings_action_dispatch',
            action,
            outcome,
            source: 'callback',
          });
        };
        if (callback?.verb === 'e') {
          const result = await opts.enterSpreadsheetSettings?.execute({
            ...input,
            source: {
              kind: 'callback',
              reference: callback.reference,
              receivedAt: data.receivedAt,
              sourceMessageId: data.externalMessageId,
            },
          });
          recordSettingsAction('e', result?.status ?? 'unavailable');
          if (result?.status !== 'opened')
            await messaging.sendMessage(externalId, settingsControlCopies.stale);
          return true;
        }
        if (callback) {
          if (
            callback.verb === 'a' &&
            (await opts.requestSettingsControls?.isCommittedActivation({
              ...input,
              reference: callback.reference,
            }))
          ) {
            await messaging.sendMessage(
              externalId,
              'Este cambio de hoja ya está aplicado. Podés consultar qué hoja está activa. No se repitió la activación.',
            );
            return true;
          }
          const checked = await opts.requestSettingsControls?.validAction({
            ...input,
            reference: callback.reference,
            receivedAt: data.receivedAt,
          });
          if (!checked || !checked.presentation.actions.includes(callback.verb)) {
            recordSettingsAction(callback.verb, 'stale_context');
            await messaging.sendMessage(externalId, settingsControlCopies.stale);
            return true;
          }
          if (callback.verb === 'x') {
            await opts.cancelConversationFlow.execute({
              userId,
              externalId,
              channel,
              state: checked.state,
              source: 'text',
              messagingPort: messaging,
            });
          } else if (
            callback.verb === 'o' &&
            checked.presentation.screen === 'root' &&
            checked.presentation.options.some((o) => o.position === callback.position)
          ) {
            if (callback.position === 8)
              await handleAccountDeletionPreview(
                '8',
                userId,
                checked.state,
                opts,
                messaging,
                externalId,
              );
            else
              await routeByState(
                currentState,
                { ...data, callbackData: undefined },
                checked.state,
                opts,
                messaging,
                callback.position,
              );
            await presentSettingsAfterAction();
          } else if (isSettingsCandidate(checked.state) && opts.settingsDestinationFlow) {
            const result =
              callback.verb === 'o'
                ? await (checked.presentation.screen === 'file'
                    ? opts.settingsDestinationFlow.selectDisplayedFile({
                        ...input,
                        presentationReference: callback.reference,
                        position: callback.position,
                        receivedAt: data.receivedAt,
                      })
                    : opts.settingsDestinationFlow.selectDisplayedSheet({
                        ...input,
                        presentationReference: callback.reference,
                        position: callback.position,
                        receivedAt: data.receivedAt,
                      }))
                : callback.verb === 'c' || callback.verb === 'a' || callback.verb === 'b'
                  ? await opts.settingsDestinationFlow.handleAction({
                      userId,
                      externalId,
                      expected: input.expected,
                      reference: callback.reference,
                      action: callback.verb,
                      receivedAt: data.receivedAt,
                      sourceMessageId: data.externalMessageId,
                      channel,
                    })
                  : { status: 'stale_context' as const };
            recordSettingsAction(callback.verb, result.status);
            if (result.status === 'advanced') await presentSettingsAfterAction();
            else if (result.status === 'payment_read_failed')
              await messaging.sendMessage(externalId, result.text);
            else if (result.status !== 'activated')
              await messaging.sendMessage(externalId, settingsControlCopies.recovery);
          } else await messaging.sendMessage(externalId, settingsControlCopies.stale);
          return true;
        }
        const result = await opts.requestSettingsControls?.execute(input);
        if (result?.status !== 'presented')
          await messaging.sendMessage(
            externalId,
            result?.status === 'blocked_active_flow'
              ? settingsControlCopies.blocked(conversationState)
              : result?.status === 'setup_required'
                ? settingsControlCopies.setup
                : settingsControlCopies.unavailable,
          );
        return true;
      };
      const handleReviewRecovery = async (): Promise<boolean> => {
        const command =
          data.callbackData === undefined ? parseReviewRecoveryCommand(data.rawMessage) : null;
        if (!command || !migratedReview || !conversationState) return false;
        await opts.transitionState.assertExecutionIsCurrent(userId);
        if (getFinancialExecutionClaim(conversationState.statePayload)) {
          await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
          return true;
        }
        conversationState = await consumeImmediateUndoEligibility(conversationState, opts);
        const expected = opts.transitionState.precondition(conversationState, 'unexpired');
        if (command === '/cancelar') {
          const completedCount = tryNormalizeExpenseReviewPayload(
            conversationState.statePayload,
          )?.queueRegisteredCount;
          const result = await opts.cancelExpenseRegistration.execute({
            userId,
            chatId: externalId,
            currentState: 'EXPENSE_REVIEW',
            channel,
            source: 'formal',
            ...(completedCount === undefined ? {} : { completedCount }),
            expected,
            rawMessage: data.rawMessage,
          });
          if (result.status !== 'cancelled')
            await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
        } else {
          const result = await opts.requestExpenseReviewControls?.execute({
            userId,
            externalId,
            channel,
            expected,
            intent: 'show',
            sourceMessageId: data.externalMessageId,
          });
          await opts.transitionState.assertExecutionIsCurrent(userId);
          if (result?.status !== 'presented')
            await messaging.sendMessage(
              externalId,
              result?.status === 'delivery_failed'
                ? 'No pude mostrar los botones. Volvé a enviar /revisar o usá /cancelar.'
                : expenseCopies.staleFinancialAction(),
            );
        }
        return true;
      };
      // The account option must remain reachable when Google access or access
      // approval is unavailable. The existing identity check and user lock ran above.
      if (
        channel === 'telegram' &&
        data.callbackData === undefined &&
        ((data.rawMessage.trim() === '8' &&
          !migratedSettings &&
          currentState === 'SETTINGS_MENU' &&
          conversationState?.statePayload?.screen === undefined) ||
          conversationState?.statePayload?.screen === 'account_deletion' ||
          data.rawMessage.trim() === '/eliminar_cuenta')
      ) {
        if (conversationState) {
          const deletionState = conversationState;
          await opts.transitionState.runWithState(deletionState, async () => {
            await handleAccountDeletionPreview(
              data.rawMessage,
              userId,
              deletionState,
              opts,
              messaging,
              externalId,
            );
          });
        } else {
          await messaging.sendMessage(externalId, accountDeletionCopies.unavailable);
        }
        return;
      }
      if (
        channel === 'telegram' &&
        opts.accessRequests &&
        opts.requestAccess &&
        opts.oauthAdmission
      ) {
        const approved = await opts.accessRequests.findApproved(userId);
        if (!approved) {
          const pending = await opts.accessRequests.findPending(userId);
          const sendAccessReply = async (reply: string): Promise<void> => {
            const showWelcome =
              !pending && conversationState?.statePayload?.accessWelcomeShown !== true;
            const result = await messaging.sendMessage(
              externalId,
              showWelcome ? [accessCopies.welcome(), reply].join('\n\n') : reply,
            );
            if (showWelcome && result.status === 'success') {
              await markAccessWelcomeShown(conversationState, opts.transitionState);
            }
          };
          if (data.callbackData !== undefined) {
            await sendAccessReply(pending ? accessCopies.pendingAgain() : accessCopies.askEmail());
            return;
          }
          opts.logger.info({
            msg: 'Initial access request submission started',
            endpoint: 'processMessageJob',
            code: 'ACCESS_REQUEST_SUBMISSION_STARTED',
            userId,
            kind: 'initial',
          });
          const submission = await opts.requestAccess
            .execute({
              userId,
              rawEmail: data.rawMessage,
              kind: 'initial',
            })
            .catch(async (error: unknown) => {
              opts.logger.error({
                msg: 'Initial access request could not be saved',
                endpoint: 'processMessageJob',
                code: 'ACCESS_REQUEST_SUBMISSION_FAILED',
                userId,
                kind: 'initial',
                errorType: error instanceof Error ? error.constructor.name : 'unknown',
              });
              await sendAccessReply(accessCopies.requestSaveFailed());
              return null;
            });
          if (submission === null) return;
          if (submission.status === 'invalid') {
            opts.logger.info({
              msg: 'Initial access request input rejected before database submission',
              endpoint: 'processMessageJob',
              code: 'ACCESS_REQUEST_INPUT_INVALID',
              userId,
              kind: 'initial',
            });
            await sendAccessReply(
              pending
                ? accessCopies.pendingAgain()
                : conversationState?.statePayload?.accessWelcomeShown === true ||
                    data.rawMessage.includes('@')
                  ? accessCopies.invalidEmail()
                  : accessCopies.askEmail(),
            );
            return;
          }
          opts.logger.info({
            msg: 'Initial access request submission completed',
            endpoint: 'processMessageJob',
            code: 'ACCESS_REQUEST_SUBMISSION_COMPLETED',
            userId,
            kind: 'initial',
            requestId: submission.result.request.id,
            created: submission.result.created,
          });
          await sendAccessReply(
            submission.result.created ? accessCopies.pending() : accessCopies.pendingAgain(),
          );
          if (submission.result.created && opts.operatorMail) {
            opts.logger.info({
              msg: 'Operator access-request email send started',
              endpoint: 'processMessageJob',
              code: 'ACCESS_REQUEST_MAIL_SEND_STARTED',
              userId,
              requestId: submission.result.request.id,
            });
            try {
              await opts.operatorMail.sendAccessRequestNotice({
                requestId: submission.result.request.id,
                chatId: externalId,
                email: submission.result.request.email,
                kind: 'initial',
                previousEmail: submission.result.previousEmail,
              });
            } catch (error) {
              opts.logger.error({
                msg: 'Operator access-request email failed',
                endpoint: 'processMessageJob',
                code: 'ACCESS_REQUEST_MAIL_FAILED',
                userId,
                requestId: submission.result.request.id,
                ...operatorMailFailureContext(error),
              });
              return;
            }
            opts.logger.info({
              msg: 'Operator access-request email accepted',
              endpoint: 'processMessageJob',
              code: 'ACCESS_REQUEST_MAIL_ACCEPTED',
              userId,
              requestId: submission.result.request.id,
            });
            try {
              await opts.accessRequests.markNotificationSent(submission.result.request.id);
            } catch (error) {
              opts.logger.error({
                msg: 'Operator email was accepted but notification timestamp was not persisted',
                endpoint: 'processMessageJob',
                code: 'ACCESS_REQUEST_NOTIFICATION_PERSIST_FAILED',
                userId,
                requestId: submission.result.request.id,
                errorType: error instanceof Error ? error.constructor.name : 'unknown',
              });
            }
          }
          return;
        }
        if (await handleChoiceRecovery()) return;
        if (await handleReviewRecovery()) return;
        if (
          currentState !== 'IDLE' &&
          (data.callbackData === undefined ||
            ('settings' in data.callbackData &&
              parseSettingsCallback(data.callbackData.settings)?.verb === 'x')) &&
          (await handleSettingsRecovery())
        )
          return;
        if (
          !migratedReview &&
          !migratedChoice &&
          !migratedSettings &&
          data.callbackData === undefined &&
          isExplicitCancelCommand(data.rawMessage) &&
          conversationState !== null &&
          currentState !== 'IDLE'
        ) {
          await opts.transitionState.runWithState(conversationState, async () => {
            await routeByState(currentState, data, conversationState, opts, messaging);
          });
          return;
        }
        if (await observeInformationBeforeOAuth()) return;
        try {
          await opts.oauthAdmission.getValidAccessToken({ userId, provider: 'google' });
        } catch (error) {
          opts.observeSemanticRouting.recordAdmissionRejected?.(
            earlySemanticTurn,
            leaseValid ? 'oauth_rejected' : 'lease_lost',
          );
          if (!leaseValid) return;
          if (!(error instanceof SpreadsheetError) || error.code !== 'AUTH_ERROR') {
            await messaging.sendMessage(externalId, accessCopies.oauthUnavailable());
            return;
          }
          if (getFinancialExecutionClaim(conversationState?.statePayload ?? null) !== null) {
            await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
            return;
          }
          if (
            data.callbackData !== undefined ||
            data.rawMessage.trim().toLowerCase() !== 'continuar'
          ) {
            await messaging.sendMessage(
              externalId,
              currentState === 'ONBOARDING_DRIVE'
                ? accessCopies.pendingOAuth()
                : currentState === 'IDLE' || currentState === 'ONBOARDING_START'
                  ? accessCopies.continue()
                  : accessCopies.activeFlowNeedsExit(),
            );
            return;
          }
          if (
            currentState !== 'IDLE' &&
            currentState !== 'ONBOARDING_START' &&
            currentState !== 'ONBOARDING_DRIVE'
          ) {
            await messaging.sendMessage(externalId, accessCopies.activeFlowNeedsExit());
            return;
          }
          if (!opts.initiateCloudConnection) {
            await messaging.sendMessage(externalId, accessCopies.oauthUnavailable());
            return;
          }
          await opts.transitionState.runForUser(userId, async () => {
            if (currentState === 'IDLE') {
              await opts.transitionState.execute({
                userId,
                targetState: 'ONBOARDING_START',
                payload: { promptShown: true, reauthorizationOnly: true },
              });
            }
            await opts.initiateCloudConnection!.execute({
              userId,
              rawMessage: 'google',
              externalId,
              channel,
              reauthorizationOnly: true,
              ...(currentState !== 'IDLE' && conversationState
                ? { resumeFrom: conversationState }
                : {}),
            });
          });
          return;
        }
      }
      if (!leaseValid) {
        opts.observeSemanticRouting.recordAdmissionRejected?.(earlySemanticTurn, 'lease_lost');
        return;
      }
      await opts.transitionState.assertExecutionIsCurrent(userId);
      if (await handleChoiceRecovery()) return;
      if (await handleReviewRecovery()) return;
      if (await handleSettingsRecovery()) return;
      if (await observeInformationBeforeOAuth()) return;
      const idleConfig =
        currentState === 'IDLE'
          ? await opts.spreadsheetConfigRepository.findByUserId(userId)
          : null;
      const deterministicDecision: DeterministicRoutingDecision =
        (migratedReview || migratedChoice) && data.callbackData === undefined
          ? { kind: 'fsm_handler' }
          : opts.deterministicRoutingPolicy.decide({
              state: currentState,
              rawMessage: data.rawMessage,
              hasCallback: data.callbackData !== undefined,
            });

      // Route according to FSM state. Known business errors are already turned
      // into user-facing messages by each use case; this try/catch only catches
      // unexpected throws so BullMQ does not retry side-effectful handlers and
      // re-send the same messages on every attempt (ADR-005).
      try {
        const route = async () => {
          if (!leaseValid) return;
          await opts.transitionState.assertExecutionIsCurrent(userId);
          if (
            (!migratedSettings && currentState === 'SETTINGS_MENU') ||
            currentState === 'SETTINGS_OAUTH' ||
            (!migratedSettings && currentState === 'SETTINGS_FILE') ||
            (!migratedSettings &&
              ['SETTINGS_SHEET', 'SETTINGS_MAPPING', 'SETTINGS_CATEGORIES'].includes(
                currentState,
              )) ||
            (!migratedReview &&
              !migratedChoice &&
              data.callbackData === undefined &&
              channel !== 'telegram' &&
              isSettingsCommand(data.rawMessage)) ||
            (!migratedReview &&
              !migratedChoice &&
              !migratedSettings &&
              data.callbackData === undefined &&
              isExplicitCancelCommand(data.rawMessage)) ||
            (currentState === 'IDLE' &&
              data.callbackData === undefined &&
              isStartOnboardingCommand(data.rawMessage)) ||
            (!migratedReview &&
              !migratedChoice &&
              currentState === 'EXPENSE_REVIEW' &&
              data.callbackData === undefined &&
              parseExpensePaymentCommand(data.rawMessage) !== null) ||
            (!migratedChoice &&
              currentState === 'EXPENSE_CORRECTING' &&
              parseExpenseCategoryChoice(conversationState?.statePayload) !== null)
          ) {
            await routeByState(currentState, data, conversationState, opts, messaging);
            return;
          }
          if (
            migratedChoice &&
            data.callbackData === undefined &&
            !(parseExpenseCategoryChoice(conversationState?.statePayload)?.stage === 'confirm'
              ? parseExpenseCategoryChoice(conversationState?.statePayload)?.catalogPresentation
                  ?.presentedAt
              : parseExpenseCategoryChoice(conversationState?.statePayload)?.presentation
                  ?.presentedAt)
          ) {
            await presentCurrentExpenseChoice(userId, externalId, channel, opts, messaging);
            return;
          }
          if (
            migratedSettings &&
            conversationState?.expiresAt &&
            conversationState.expiresAt.getTime() <= Date.now()
          ) {
            await opts.transitionState.execute({
              userId,
              targetState: 'IDLE',
              payload: null,
              expiresAt: null,
              expected: opts.transitionState.precondition(conversationState, 'expired'),
            });
            await messaging.sendMessage(externalId, settingsCopies.expired());
            return;
          }
          if (
            migratedSettings &&
            conversationState &&
            data.callbackData === undefined &&
            !currentSettingsPresentation(conversationState)
          ) {
            const recovered = await opts.requestSettingsControls?.execute({
              userId,
              externalId,
              channel,
              expected: opts.transitionState.precondition(conversationState, 'unexpired'),
            });
            if (recovered?.status !== 'presented')
              await messaging.sendMessage(externalId, settingsControlCopies.recovery);
            return;
          }
          let semanticTurn = earlySemanticTurn;
          if (conversationState && !earlySemanticObserved) {
            try {
              semanticTurn = await opts.observeSemanticRouting.execute({
                userId,
                externalMessageId: data.externalMessageId,
                rawMessage: data.rawMessage,
                conversationState,
                deterministicDecision,
                channel,
              });
            } catch {
              opts.logger.error({
                msg: 'Semantic shadow observation failed unexpectedly',
                endpoint: 'processMessageJob',
                code: 'SEMANTIC_OBSERVATION_FAILED',
              });
            }
          }
          await opts.transitionState.assertExecutionIsCurrent(userId);
          if (semanticTurn?.status === 'clarification') {
            await messaging.sendMessage(
              externalId,
              await currentSemanticGuidance(opts, userId, channel, semanticTurn.reason),
            );
            return;
          }
          if (semanticTurn?.status === 'settings_action' && conversationState) {
            if (semanticTurn.decision.action !== 'request_settings_entry') {
              const result = await opts.dispatchSettingsInteraction?.execute({
                userId,
                externalId,
                channel,
                expected: semanticTurn.expected,
                decision: semanticTurn.decision,
                rawMessage: data.rawMessage,
                receivedAt: data.receivedAt,
              });
              await opts.transitionState.assertExecutionIsCurrent(userId);
              if (result?.status === 'menu_selection') {
                if (result.position === 8)
                  await handleAccountDeletionPreview(
                    '8',
                    userId,
                    result.state,
                    opts,
                    messaging,
                    externalId,
                  );
                else
                  await routeByState(
                    currentState,
                    data,
                    result.state,
                    opts,
                    messaging,
                    result.position,
                  );
              } else if (
                result?.status === 'guidance' ||
                result?.status === 'edit_rejected' ||
                result?.status === 'payment_read_failed'
              )
                await messaging.sendMessage(externalId, result.text);
              else if (result?.status === 'advanced') await presentSettingsAfterAction();
              else
                await messaging.sendMessage(
                  externalId,
                  result?.status === 'not_found'
                    ? 'No pude acceder a una planilla con hojas disponibles. Elegí otra opción presentada o buscá por nombre.'
                    : result?.status === 'unsupported_type'
                      ? 'Ese archivo no es una planilla nativa de Google. Elegí otra planilla o convertí el archivo antes de volver a intentarlo.'
                      : result?.status === 'clarification_required'
                        ? 'No quedó clara la opción. Elegí un nombre o número de la lista presentada, o usá su botón.'
                        : settingsControlCopies.recovery,
                );
              opts.observeSemanticRouting.recordSettingsDispatch?.(
                semanticTurn,
                result?.status ?? 'unavailable',
              );
              if (result?.status === 'menu_selection') await presentSettingsAfterAction();
              return;
            }
            const result = await opts.enterSpreadsheetSettings?.execute({
              userId,
              externalId,
              channel,
              expected: semanticTurn.expected,
              source: { kind: 'semantic' },
            });
            await opts.transitionState.assertExecutionIsCurrent(userId);
            let delivery: 'success' | 'failure' =
              result?.status === 'opened' ? 'success' : 'failure';
            if (result?.status !== 'opened') {
              const sent = await messaging.sendMessage(
                externalId,
                result?.status === 'blocked_active_flow'
                  ? settingsControlCopies.blocked(conversationState)
                  : result?.status === 'setup_required'
                    ? settingsControlCopies.setup
                    : settingsControlCopies.unavailable,
              );
              delivery = sent.status;
            }
            opts.observeSemanticRouting.recordSettingsDispatch?.(
              semanticTurn,
              result?.status ?? 'unavailable',
              delivery,
            );
            return;
          }
          if (semanticTurn?.status === 'help_action') {
            await messaging.sendMessage(
              externalId,
              await currentSemanticGuidance(opts, userId, channel, 'unsupported_action'),
            );
            return;
          }
          if (semanticTurn?.status === 'choice_controls') {
            const result = await opts.requestExpenseChoiceControls?.execute({
              userId,
              externalId,
              channel,
              expected: semanticTurn.expected,
              intent: semanticTurn.decision.intent,
            });
            await opts.transitionState.assertExecutionIsCurrent(userId);
            let delivery: 'success' | 'failure' = 'success';
            if (result?.status !== 'presented') {
              const sent = await messaging.sendMessage(
                externalId,
                result?.status === 'current_controls'
                  ? parseExpenseCategoryChoice(
                      opts.transitionState.currentState(userId)?.statePayload,
                    )?.stage === 'confirm'
                    ? expenseChoiceCopies.catalogControls
                    : expenseChoiceCopies.controls
                  : expenseChoiceGuidance,
              );
              delivery = sent.status;
            }
            opts.observeSemanticRouting.recordChoiceControlsDispatch?.(
              semanticTurn,
              result?.status ?? 'unavailable',
              delivery,
              Boolean(opts.requestExpenseChoiceControls),
            );
            return;
          }
          if (semanticTurn?.status === 'review_controls') {
            const result = await opts.requestExpenseReviewControls?.execute({
              userId,
              externalId,
              channel,
              expected: semanticTurn.expected,
              intent: semanticTurn.decision.intent,
              sourceMessageId: data.externalMessageId,
            });
            await opts.transitionState.assertExecutionIsCurrent(userId);
            let delivery: 'success' | 'failure' =
              result?.status === 'presented' ? 'success' : 'failure';
            if (result?.status !== 'presented') {
              const sent = await messaging.sendMessage(
                externalId,
                result?.status === 'current_controls'
                  ? reviewControlsGuidance
                  : await currentSemanticGuidance(opts, userId, channel, 'unsupported_action'),
              );
              delivery = sent.status;
            }
            opts.observeSemanticRouting.recordReviewControlsDispatch?.(
              semanticTurn,
              result?.status ?? 'unavailable',
              delivery,
            );
            return;
          }
          if (semanticTurn?.status === 'expense_action' && conversationState !== null) {
            if (currentState === 'IDLE' && idleConfig?.categoriesConfirmedAt === null) {
              await routeByState(currentState, data, conversationState, opts, messaging);
              return;
            }
            let outcome: Awaited<ReturnType<DispatchExpenseSemanticAction['execute']>>;
            try {
              outcome = await opts.dispatchExpenseSemanticAction.execute({
                userId,
                externalId,
                externalMessageId: data.externalMessageId,
                receivedAt: data.receivedAt,
                channel,
                rawMessage: data.rawMessage,
                conversationState,
                expected: semanticTurn.expected,
                decision: semanticTurn.decision,
              });
            } catch (error) {
              opts.observeSemanticRouting.recordExpenseDispatch?.(semanticTurn, {
                status: 'clarification_required',
                reason: 'dispatch_failed',
              });
              throw error;
            }
            opts.observeSemanticRouting.recordExpenseDispatch?.(semanticTurn, outcome);
            await opts.transitionState.assertExecutionIsCurrent(userId);
            if (
              semanticTurn.decision.action === 'register_expense' &&
              conversationState.currentState === 'EXPENSE_CLARIFYING' &&
              outcome.status !== 'clarification_required'
            ) {
              await messaging.sendMessage(externalId, expenseCopies.clarificationInterrupted());
            }
            if (outcome.status === 'authorization_required') {
              await messaging.sendMessage(externalId, expenseCopies.saveAuthorizationFailure());
            } else if (outcome.status === 'missing_data') {
              await messaging.sendMessage(
                externalId,
                outcome.field === 'monto'
                  ? expenseCopies.clarificationAmount()
                  : expenseCopies.clarificationCurrency(),
              );
            } else if (outcome.status === 'review_required') {
              if (outcome.catalogEntryAdded)
                await messaging.sendMessage(
                  externalId,
                  'El medio de pago se agregó al catálogo y permanecerá allí aunque canceles este gasto.',
                );
              if (outcome.payload.awaitingZeroConfirmation === true) {
                await presentZeroAmountConfirmation(
                  userId,
                  outcome.payload,
                  messaging,
                  externalId,
                  opts,
                );
              } else {
                await presentExpenseSummary(userId, outcome.payload, messaging, externalId, opts);
              }
            } else if (outcome.status === 'category_choice') {
              await renderExpenseReviewReplyOutcome(
                outcome.correction,
                userId,
                messaging,
                externalId,
                opts,
                channel,
              );
            } else if (outcome.status === 'expense_queued') {
              await acknowledgeQueuedExpense(
                outcome.pendingCount,
                userId,
                messaging,
                externalId,
                opts,
              );
            } else if (outcome.status === 'queue_full') {
              await messaging.sendMessage(externalId, expenseCopies.expenseQueueFull());
            } else if (outcome.status === 'clarification_required') {
              await messaging.sendMessage(
                externalId,
                await currentSemanticGuidance(opts, userId, channel, outcome.reason),
              );
            }
            return;
          }
          if (semanticTurn?.status === 'control_action' && conversationState !== null) {
            if (!opts.dispatchControlSemanticAction) {
              opts.observeSemanticRouting.recordControlDispatch?.(semanticTurn, {
                status: 'clarification_required',
                reason: 'unsupported_action',
              });
              await messaging.sendMessage(
                externalId,
                await currentSemanticGuidance(opts, userId, channel, 'unsupported_action', true),
              );
              return;
            }
            let outcome: Awaited<ReturnType<DispatchControlSemanticAction['execute']>>;
            try {
              outcome = await opts.dispatchControlSemanticAction.execute({
                userId,
                externalId,
                channel,
                conversationState,
                expected: semanticTurn.expected,
                decision: semanticTurn.decision,
                provenance: semanticTurn.provenance,
              });
            } catch (error) {
              opts.observeSemanticRouting.recordControlDispatch?.(semanticTurn, {
                status: 'clarification_required',
                reason: 'dispatch_failed',
              });
              throw error;
            }
            opts.observeSemanticRouting.recordControlDispatch?.(semanticTurn, outcome);
            await opts.transitionState.assertExecutionIsCurrent(userId);
            if (outcome.status === 'undo_unavailable') {
              await messaging.sendMessage(externalId, expenseCopies.undoNotFound());
            } else if (outcome.status === 'explicit_command_required') {
              await messaging.sendMessage(externalId, expenseCopies.saveRetryRecoveryChoice());
            } else if (outcome.status === 'clarification_required') {
              await messaging.sendMessage(
                externalId,
                await currentSemanticGuidance(opts, userId, channel, outcome.reason, true),
              );
            }
            return;
          }
          if (semanticTurn?.status === 'option_selection' && conversationState !== null) {
            if (semanticTurn.snapshot.state === 'EXPENSE_CORRECTING') {
              const result = await opts.dispatchExpenseChoiceSelection?.execute({
                userId,
                externalId,
                channel,
                conversationState,
                expected: semanticTurn.expected,
                snapshot: semanticTurn.snapshot,
                decision: semanticTurn.decision,
                receivedAt: data.receivedAt,
              });
              await opts.transitionState.assertExecutionIsCurrent(userId);
              opts.observeSemanticRouting.recordOptionDispatch?.(
                semanticTurn,
                result ?? { status: 'unavailable' },
              );
              if (result?.status === 'review')
                await presentExpenseChoiceReview(
                  userId,
                  result.payload,
                  messaging,
                  externalId,
                  opts,
                );
              else if (result?.status === 'choose')
                await presentCurrentExpenseChoice(userId, externalId, channel, opts, messaging);
              else
                await messaging.sendMessage(
                  externalId,
                  result?.status === 'clarification_required'
                    ? result.reason === 'ambiguous_reference'
                      ? expenseChoiceCopies.ambiguous
                      : expenseChoiceCopies.invalidReference(
                          parseExpenseCategoryChoice(conversationState.statePayload)!,
                          opts.observeSemanticRouting.canOfferExpenseChoiceSelection?.(
                            userId,
                            parseExpenseCategoryChoice(conversationState.statePayload)!.kind,
                          ) === true,
                        )
                    : expenseChoiceStale,
                );
              return;
            }

            if (
              opts.dispatchOptionSelection === null ||
              opts.dispatchOptionSelection === undefined
            ) {
              opts.observeSemanticRouting.recordOptionDispatch?.(semanticTurn, {
                status: 'clarification_required',
                reason: 'unsupported_action',
              });
              await messaging.sendMessage(
                externalId,
                await currentSemanticGuidance(opts, userId, channel, 'not_found'),
              );
              return;
            }
            let outcome: Awaited<ReturnType<DispatchOptionSelection['execute']>>;
            try {
              outcome = await opts.dispatchOptionSelection.execute({
                userId,
                externalId,
                channel,
                conversationState,
                expected: semanticTurn.expected,
                snapshot: semanticTurn.snapshot,
                decision: semanticTurn.decision,
              });
            } catch (error) {
              opts.observeSemanticRouting.recordOptionDispatch?.(semanticTurn, {
                status: 'clarification_required',
                reason: 'dispatch_failed',
              });
              throw error;
            }
            opts.observeSemanticRouting.recordOptionDispatch?.(semanticTurn, outcome);
            await opts.transitionState.assertExecutionIsCurrent(userId);
            if (outcome.status === 'clarification_required') {
              await messaging.sendMessage(
                externalId,
                await currentSemanticGuidance(opts, userId, channel, outcome.reason),
              );
            }
            return;
          }
          if (migratedSettings && data.callbackData === undefined) {
            await messaging.sendMessage(externalId, settingsControlCopies.recovery);
            return;
          }
          if (migratedChoice && data.callbackData === undefined) {
            await messaging.sendMessage(externalId, expenseChoiceGuidance);
            return;
          }
          if (migratedReview && data.callbackData === undefined) {
            await messaging.sendMessage(externalId, reviewControlsGuidance);
            return;
          }
          return deterministicDecision.kind === 'expense_guidance'
            ? opts.sendGuidance.execute(externalId)
            : routeByState(currentState, data, conversationState, opts, messaging);
        };
        if (conversationState) {
          await opts.transitionState.runWithState(conversationState, route);
        } else {
          await opts.transitionState.runForUser(userId, route);
        }
      } catch (err) {
        if (err instanceof AccountDeletionInProgressError) return;
        if (err instanceof StaleConversationStateError) return;
        if (err instanceof RecoveredExpenseExtractionError) {
          if (!leaseValid) return;
          const effective = await readRecoveryState(() =>
            opts.getConversationState.execute({ userId }),
          );
          if (
            effective?.currentState !== 'IDLE' ||
            effective.revision !== err.recoveredRevision ||
            resolveRecoveryContext(effective) !== 'idle' ||
            !leaseValid
          )
            return;
          opts.logger.error({
            msg: 'Initial expense interpretation failed; state recovered',
            endpoint: 'processMessageJob',
            code: err.code,
            ...(err.reason === undefined
              ? {}
              : { stage: 'expense_date_validation', reason: err.reason }),
            userId,
            correlationId: `${channel}:${data.externalMessageId}`,
          });
          try {
            await messaging.sendMessage(
              externalId,
              err.code === 'EXPENSE_DATE_INVALID'
                ? expenseCopies.invalidDateRecovered()
                : err.code === 'LLM_TIMEOUT'
                  ? expenseCopies.extractionTimeout()
                  : expenseCopies.extractionFailed(),
            );
          } catch {
            opts.logger.error({
              msg: 'Failed to send extraction recovery message',
              endpoint: 'processMessageJob',
              code: 'FALLBACK_SEND_FAILED',
              userId,
            });
          }
          return;
        }
        if (err instanceof ExpenseDateInvalidError) {
          if (!leaseValid) return;
          opts.logger.error({
            msg: 'Expense date validation failed',
            endpoint: 'processMessageJob',
            code: err.code,
            stage: 'expense_date_validation',
            reason: err.reason,
            userId,
            correlationId: `${channel}:${data.externalMessageId}`,
          });
          const effective = await readRecoveryState(() =>
            opts.getConversationState.execute({ userId }),
          );
          try {
            await messaging.sendMessage(
              externalId,
              expenseCopies.invalidDate(resolveRecoveryContext(effective)),
            );
          } catch {
            opts.logger.error({
              msg: 'Failed to send date validation guidance',
              endpoint: 'processMessageJob',
              code: 'FALLBACK_SEND_FAILED',
              userId,
            });
          }
          return;
        }
        if (migratedSettings || (data.callbackData && 'settings' in data.callbackData)) {
          const committed = opts.transitionState.currentState(userId);
          opts.logger.error({
            msg: 'Settings processing failed',
            code: committed?.statePayload?.settingsActivationReceipt
              ? 'SETTINGS_RESULT_DELIVERY_FAILED'
              : 'SETTINGS_PROCESSING_FAILED',
            errorType: err instanceof Error ? err.constructor.name : 'unknown',
          });
          await opts.transitionState.assertExecutionIsCurrent(userId);
          if (!committed?.statePayload?.settingsActivationReceipt)
            await messaging.sendMessage(externalId, settingsControlCopies.recovery);
          return;
        }
        opts.logger.error({
          msg: 'process-message handler threw unexpectedly',
          endpoint: 'processMessageJob',
          code: 'UNEXPECTED_HANDLER_ERROR',
          userId,
          ...(err instanceof SpreadsheetError
            ? { providerDiagnostic: err.providerDiagnostic }
            : {}),
          errorType: err instanceof Error ? err.constructor.name : 'unknown',
          error: err instanceof Error ? err.message : String(err),
        });
        try {
          const effective = await readRecoveryState(() =>
            opts.getConversationState.execute({ userId }),
          );
          const context = resolveRecoveryContext(effective);
          const message =
            context === 'cancellable' &&
            effective?.currentState.startsWith('SETTINGS_') &&
            effective.revision === conversationState?.revision &&
            effective.currentState === conversationState?.currentState &&
            err instanceof SpreadsheetError
              ? spreadsheetRecoveryCopies.readFailure(err, 'settings', 'la misma selección')
              : expenseCopies.fallbackError(context);
          await messaging.sendMessage(externalId, message);
        } catch (sendErr) {
          opts.logger.error({
            msg: 'Failed to send fallback error after handler failure',
            endpoint: 'processMessageJob',
            code: 'FALLBACK_SEND_FAILED',
            userId,
            error: sendErr instanceof Error ? sendErr.message : String(sendErr),
          });
        }
      }
    };
    if (!leaseValid) return;
    try {
      if (conversationState)
        await opts.transitionState.runWithState(
          conversationState,
          processObservedMessage,
          ownsExecution,
        );
      else await opts.transitionState.runForUser(userId, processObservedMessage, ownsExecution);
    } catch (error) {
      if (!leaseValid || error instanceof StaleConversationStateError) {
        opts.observeSemanticRouting.recordAdmissionRejected?.(
          earlySemanticTurn,
          leaseValid ? 'stale_context' : 'lease_lost',
        );
        return;
      }
      throw error;
    }
  } finally {
    clearInterval(renewalTimer);
    try {
      await opts.userProcessingLock.release(userId, lockToken);
    } catch (releaseErr) {
      opts.logger.error({
        msg: 'Failed to release per-user processing lock',
        endpoint: 'processMessageJob',
        code: 'LOCK_RELEASE_FAILED',
        userId,
        error: releaseErr instanceof Error ? releaseErr.message : String(releaseErr),
      });
    }
  }
}

async function consumeImmediateUndoEligibility(
  state: ConversationState,
  opts: MessageWorkerDeps,
): Promise<ConversationState> {
  if (
    !['IDLE', 'EXPENSE_REVIEW'].includes(state.currentState) ||
    !state.statePayload?.immediateUndoExpenseId ||
    getFinancialExecutionClaim(state.statePayload) !== null ||
    (state.expiresAt !== null && state.expiresAt.getTime() <= Date.now())
  )
    return state;
  const payload = { ...state.statePayload };
  delete payload.immediateUndoExpenseId;
  const result = await opts.transitionState.execute({
    userId: state.userId,
    targetState: state.currentState,
    payload: Object.keys(payload).length ? payload : null,
    expiresAt: state.expiresAt,
    expected: opts.transitionState.precondition(state, 'unexpired'),
  });
  if (result.status !== 'updated') throw new StaleConversationStateError(result);
  return result.state;
}

async function handleAccountDeletionPreview(
  rawMessage: string,
  userId: string,
  state: ConversationState,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  externalId: string,
): Promise<void> {
  const deletionEnabled = opts.accountDeletionEnabled ?? process.env.NODE_ENV !== 'production';
  if (!deletionEnabled) {
    await messaging.sendMessage(externalId, accountDeletionCopies.unavailable);
    return;
  }
  const pending = state.statePayload?.screen === 'account_deletion';
  if (pending) {
    if (
      !isExactAccountDeletionConfirmation(rawMessage) &&
      !['cancelar', 'salir', 'cancel', 'exit'].includes(rawMessage.trim().toLowerCase())
    ) {
      await messaging.sendMessage(externalId, accountDeletionCopies.request);
      return;
    }
    if (
      state.expiresAt &&
      state.expiresAt.getTime() > Date.now() &&
      isExactAccountDeletionConfirmation(rawMessage) &&
      deletionEnabled &&
      opts.accountDeletion
    ) {
      const started = await opts.accountDeletion.confirm({
        userId,
        channel: 'telegram',
        externalId,
        revision: state.revision,
      });
      if (started) {
        await opts.accountDeletion.queue.add('delete', { userId });
        await messaging.sendMessage(
          externalId,
          'Empezamos a eliminar tu cuenta. Te avisaremos cuando termine.',
        );
      } else {
        await messaging.sendMessage(externalId, accountDeletionCopies.unavailable);
      }
      return;
    }
    await opts.transitionState.execute({
      userId,
      targetState: 'IDLE',
      payload: null,
      expected: opts.transitionState.precondition(state, 'any'),
    });
    const reply =
      state.expiresAt && state.expiresAt.getTime() > Date.now()
        ? isExactAccountDeletionConfirmation(rawMessage)
          ? accountDeletionCopies.unavailable
          : accountDeletionCopies.cancelled
        : accountDeletionCopies.expired;
    await messaging.sendMessage(externalId, reply);
    return;
  }
  if (state.currentState !== 'IDLE' && state.currentState !== 'SETTINGS_MENU') {
    await messaging.sendMessage(externalId, accountDeletionCopies.unavailable);
    return;
  }
  await new RequestAccountDeletion(opts.transitionState, messaging).execute({
    userId,
    state,
    externalId,
  });
}

async function routeByState(
  currentState: string,
  jobData: ProcessMessageJobData,
  conversationState: ConversationState | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  selectedSettingsOption?: number,
): Promise<void> {
  const { userId, rawMessage, channel, externalId } = jobData;

  // A persisted financial claim is the durable authority after an append/delete
  // starts. No later message, callback, timeout-like command, or reconfiguration
  // may replace it while its outcome is unresolved.
  if (getFinancialExecutionClaim(conversationState?.statePayload ?? null) !== null) {
    await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
    return;
  }

  if (jobData.callbackData && 'financialControl' in jobData.callbackData) {
    await handleFinancialControlCallback(jobData, conversationState, opts, messaging);
    return;
  }

  if (
    jobData.callbackData &&
    ('choice' in jobData.callbackData || 'settings' in jobData.callbackData)
  ) {
    await messaging.sendMessage(externalId, expenseChoiceStale);
    return;
  }

  // Typed review callbacks are never global commands. Outside the exact
  // review state they must not cancel, reset, or otherwise mutate a flow.
  if (jobData.callbackData !== undefined && currentState !== 'EXPENSE_REVIEW') {
    await messaging.sendMessage(externalId, expenseCopies.noActiveReview());
    return;
  }

  if (
    jobData.callbackData === undefined &&
    isExplicitCancelCommand(rawMessage) &&
    !isSettingsInteractionScope(conversationState, channel) &&
    conversationState !== null &&
    (currentState.startsWith('ONBOARDING_') ||
      currentState.startsWith('SETTINGS_') ||
      currentState === 'EXPENSE_SAVING_RETRY' ||
      currentState === 'EXPENSE_SAVING' ||
      currentState === 'EXPENSE_UNDO_CONFIRMING')
  ) {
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

  // The immediate-undo token is valid for precisely the next inbound message.
  // Clear it before any other routing path, including global cancellation.
  if (conversationState && !isUndoIntent(rawMessage)) {
    conversationState = await consumeImmediateUndoEligibility(conversationState, opts);
  }

  if (
    currentState === 'SETTINGS_MENU' &&
    (conversationState?.expiresAt === null ||
      conversationState?.expiresAt === undefined ||
      conversationState.expiresAt.getTime() <= Date.now())
  ) {
    if (conversationState) {
      await opts.transitionState.execute({
        userId,
        targetState: 'IDLE',
        payload: null,
        expected: opts.transitionState.precondition(
          conversationState,
          conversationState.expiresAt === null ? 'any' : 'expired',
        ),
      });
    }
    await messaging.sendMessage(externalId, settingsCopies.expired());
    return;
  }

  if (currentState === 'SETTINGS_OAUTH') {
    if (!conversationState) throw new Error('Settings OAuth state is missing');
    const payload = parseSettingsOAuthPayload(conversationState);
    if (
      conversationState.expiresAt === null ||
      conversationState.expiresAt.getTime() <= Date.now()
    ) {
      await opts.transitionState.execute({
        userId,
        targetState: 'IDLE',
        payload: null,
        expected: opts.transitionState.precondition(
          conversationState,
          conversationState.expiresAt ? 'expired' : 'any',
        ),
      });
      if (payload) await opts.settingsOAuthCleanup?.execute(payload);
      await messaging.sendMessage(externalId, settingsCopies.expired());
      return;
    }
    if (isCancelIntent(rawMessage)) {
      await opts.transitionState.execute({
        userId,
        targetState: 'IDLE',
        payload: null,
        expected: opts.transitionState.precondition(conversationState, 'unexpired'),
      });
      if (payload) await opts.settingsOAuthCleanup?.execute(payload);
      await messaging.sendMessage(externalId, settingsCopies.cancelled());
      return;
    }
    await messaging.sendMessage(externalId, settingsCopies.waitForAuth());
    return;
  }

  if (
    selectedSettingsOption === undefined &&
    isSettingsInteractionScope(conversationState, channel)
  ) {
    await messaging.sendMessage(externalId, settingsControlCopies.recovery);
    return;
  }

  if (jobData.callbackData === undefined && isSettingsCommand(rawMessage)) {
    if (
      channel === 'telegram' &&
      (currentState === 'IDLE' || currentState.startsWith('EXPENSE_'))
    ) {
      await messaging.sendMessage(
        externalId,
        currentState === 'IDLE'
          ? settingsControlCopies.recovery
          : settingsControlCopies.blocked(conversationState!),
      );
      return;
    }
    if (currentState !== 'IDLE' && currentState !== 'SETTINGS_MENU') {
      await messaging.sendMessage(
        externalId,
        currentState.startsWith('ONBOARDING_')
          ? settingsCopies.finishOnboarding()
          : settingsCopies.finishExpense(),
      );
      return;
    }
    if (currentState === 'IDLE') {
      await opts.transitionState.execute({
        userId,
        targetState: 'SETTINGS_MENU',
        payload: { flowId: randomUUID() },
        expiresAt: new Date(Date.now() + SETTINGS_TIMEOUT_MS),
      });
    } else {
      const vocabulary = parseSettingsVocabularyPayload(conversationState?.statePayload ?? null);
      if (
        (conversationState?.statePayload?.screen === 'categories' ||
          conversationState?.statePayload?.screen === 'payment_methods') &&
        !vocabulary &&
        opts.settingsVocabularyFlow
      ) {
        await opts.settingsVocabularyFlow.reply({
          state: conversationState,
          externalId,
          rawMessage,
        });
        return;
      }
      if (vocabulary?.screen === 'categories' && opts.settingsVocabularyFlow && conversationState) {
        await refreshSettingsDeadline(userId, conversationState, opts);
        await messaging.sendMessage(
          externalId,
          opts.settingsVocabularyFlow.render(vocabulary.draft, vocabulary.subcategoryColumnMapped),
        );
        return;
      }
      if (
        vocabulary?.screen === 'payment_methods' &&
        opts.settingsVocabularyFlow &&
        conversationState
      ) {
        await refreshSettingsDeadline(userId, conversationState, opts);
        await messaging.sendMessage(
          externalId,
          opts.settingsVocabularyFlow.renderPayments(
            vocabulary.draft,
            vocabulary.paymentColumnMapped,
          ),
        );
        return;
      }
      await refreshSettingsDeadline(userId, conversationState, opts);
    }
    await messaging.sendMessage(externalId, settingsCopies.menu());
    return;
  }

  if (currentState === 'SETTINGS_MENU') {
    if (!conversationState) throw new Error('Settings state is missing');
    if (isCancelIntent(rawMessage)) {
      await opts.transitionState.execute({
        userId,
        targetState: 'IDLE',
        payload: null,
        expected: opts.transitionState.precondition(conversationState, 'unexpired'),
      });
      await messaging.sendMessage(externalId, settingsCopies.cancelled());
      return;
    }
    if (conversationState.statePayload?.screen === 'email_change') {
      if (!opts.requestAccess || !opts.accessRequests) {
        await messaging.sendMessage(externalId, settingsCopies.unavailable());
        return;
      }
      const active = await opts.accessRequests.findApproved(userId);
      if (!active) {
        await messaging.sendMessage(externalId, accessCopies.askEmail());
        return;
      }
      if (rawMessage.trim().toLowerCase() === active.email) {
        await messaging.sendMessage(externalId, accessCopies.replacementSameEmail());
        return;
      }
      opts.logger.info({
        msg: 'Replacement access request submission started',
        endpoint: 'routeByState',
        code: 'ACCESS_REQUEST_SUBMISSION_STARTED',
        userId,
        kind: 'replacement',
      });
      const submission = await opts.requestAccess
        .execute({
          userId,
          rawEmail: rawMessage,
          kind: 'replacement',
        })
        .catch(async (error: unknown) => {
          opts.logger.error({
            msg: 'Replacement access request could not be saved',
            endpoint: 'routeByState',
            code: 'ACCESS_REQUEST_SUBMISSION_FAILED',
            userId,
            kind: 'replacement',
            errorType: error instanceof Error ? error.constructor.name : 'unknown',
          });
          await messaging.sendMessage(externalId, accessCopies.replacementSaveFailed());
          return null;
        });
      if (submission === null) return;
      if (submission.status === 'invalid') {
        opts.logger.info({
          msg: 'Replacement access request input rejected before database submission',
          endpoint: 'routeByState',
          code: 'ACCESS_REQUEST_INPUT_INVALID',
          userId,
          kind: 'replacement',
        });
        await messaging.sendMessage(externalId, accessCopies.invalidReplacementEmail());
        return;
      }
      opts.logger.info({
        msg: 'Replacement access request submission completed',
        endpoint: 'routeByState',
        code: 'ACCESS_REQUEST_SUBMISSION_COMPLETED',
        userId,
        kind: 'replacement',
        requestId: submission.result.request.id,
        created: submission.result.created,
      });
      await opts.transitionState.execute({
        userId,
        targetState: 'IDLE',
        payload: null,
        expected: opts.transitionState.precondition(conversationState, 'unexpired'),
      });
      await messaging.sendMessage(
        externalId,
        submission.result.created ? accessCopies.pending() : accessCopies.pendingAgain(),
      );
      if (submission.result.created && opts.operatorMail) {
        opts.logger.info({
          msg: 'Operator account-replacement email send started',
          endpoint: 'routeByState',
          code: 'ACCESS_REQUEST_MAIL_SEND_STARTED',
          userId,
          requestId: submission.result.request.id,
        });
        try {
          await opts.operatorMail.sendAccessRequestNotice({
            requestId: submission.result.request.id,
            chatId: externalId,
            email: submission.result.request.email,
            kind: 'replacement',
            previousEmail: submission.result.previousEmail ?? active.email,
          });
        } catch (error) {
          opts.logger.error({
            msg: 'Operator account-replacement email failed',
            endpoint: 'routeByState',
            code: 'ACCOUNT_CHANGE_MAIL_FAILED',
            userId,
            requestId: submission.result.request.id,
            ...operatorMailFailureContext(error),
          });
          return;
        }
        opts.logger.info({
          msg: 'Operator account-replacement email accepted',
          endpoint: 'routeByState',
          code: 'ACCESS_REQUEST_MAIL_ACCEPTED',
          userId,
          requestId: submission.result.request.id,
        });
        try {
          await opts.accessRequests.markNotificationSent(submission.result.request.id);
        } catch (error) {
          opts.logger.error({
            msg: 'Operator email was accepted but notification timestamp was not persisted',
            endpoint: 'routeByState',
            code: 'ACCESS_REQUEST_NOTIFICATION_PERSIST_FAILED',
            userId,
            requestId: submission.result.request.id,
            errorType: error instanceof Error ? error.constructor.name : 'unknown',
          });
        }
      }
      return;
    }
    if (conversationState.statePayload?.screen === 'email_change_ready') {
      if (rawMessage.trim().toLowerCase() !== 'continuar') {
        await messaging.sendMessage(externalId, accessCopies.replacementReady());
        return;
      }
      const replacement = await opts.accessRequests?.findApprovedReplacement(userId);
      if (!replacement || !opts.startSettingsReauthorization) {
        await messaging.sendMessage(externalId, settingsCopies.authUnavailable());
        return;
      }
      await opts.startSettingsReauthorization.execute({
        state: conversationState,
        externalId,
        channel,
        accountChangeRequestId: replacement.id,
      });
      return;
    }
    const vocabulary = parseSettingsVocabularyPayload(conversationState.statePayload);
    if (
      (vocabulary?.screen === 'categories' ||
        vocabulary?.screen === 'payment_methods' ||
        conversationState.statePayload?.screen === 'categories' ||
        conversationState.statePayload?.screen === 'payment_methods') &&
      opts.settingsVocabularyFlow
    ) {
      await opts.settingsVocabularyFlow.reply({ state: conversationState, externalId, rawMessage });
      return;
    }
    const choice =
      selectedSettingsOption === undefined ? rawMessage.trim() : String(selectedSettingsOption);
    if (choice === '7') {
      if (!opts.accessRequests || !opts.requestAccess) {
        await messaging.sendMessage(externalId, settingsCopies.unavailable());
        return;
      }
      const active = await opts.accessRequests.findApproved(userId);
      if (!active) {
        await messaging.sendMessage(externalId, accessCopies.askEmail());
        return;
      }
      const replacement = await opts.accessRequests.findApprovedReplacement(userId);
      const pending = await opts.accessRequests.findPending(userId);
      await opts.transitionState.execute({
        userId,
        targetState: 'SETTINGS_MENU',
        payload: {
          ...conversationState.statePayload,
          screen: replacement ? 'email_change_ready' : 'email_change',
        },
        expiresAt: new Date(Date.now() + SETTINGS_TIMEOUT_MS),
        expected: opts.transitionState.precondition(conversationState, 'unexpired'),
      });
      await messaging.sendMessage(
        externalId,
        replacement
          ? accessCopies.replacementReady()
          : pending?.kind === 'replacement'
            ? `${accessCopies.replacementPending()}\n${accessCopies.replacementPrompt()}`
            : accessCopies.replacementPrompt(),
      );
      return;
    }
    if (choice === '5' && opts.settingsVocabularyFlow) {
      await opts.settingsVocabularyFlow.start({
        state: conversationState,
        externalId,
        kind: 'categories',
      });
      return;
    }
    if (choice === '6' && opts.settingsVocabularyFlow) {
      await opts.settingsVocabularyFlow.start({
        state: conversationState,
        externalId,
        kind: 'payment_methods',
      });
      return;
    }
    if (choice === '2') {
      if (!opts.startSettingsReauthorization) {
        await refreshSettingsDeadline(userId, conversationState, opts);
        await messaging.sendMessage(externalId, settingsCopies.authUnavailable());
        return;
      }
      await opts.startSettingsReauthorization.execute({
        state: conversationState,
        externalId,
        channel,
      });
      return;
    }
    if (choice === '4' && opts.settingsDestinationFlow) {
      await opts.settingsDestinationFlow.startSheet(conversationState, externalId, channel);
      return;
    }
    if (choice === '3' && opts.settingsDestinationFlow) {
      await opts.settingsDestinationFlow.startFile(conversationState, externalId, channel);
      return;
    }
    if (!(selectedSettingsOption === 1))
      await refreshSettingsDeadline(userId, conversationState, opts);
    if (choice === '1') {
      if (!opts.getSpreadsheetSettings) throw new Error('Settings summary is not configured');
      const summary = await opts.getSpreadsheetSettings.execute({ userId });
      await messaging.sendMessage(externalId, settingsCopies.status(summary));
    } else if (['3', '4'].includes(choice)) {
      await messaging.sendMessage(externalId, settingsCopies.unavailable());
    } else {
      await messaging.sendMessage(externalId, settingsCopies.choose());
    }
    return;
  }

  if (
    ['SETTINGS_FILE', 'SETTINGS_SHEET', 'SETTINGS_MAPPING', 'SETTINGS_CATEGORIES'].includes(
      currentState,
    )
  ) {
    if (!conversationState || !opts.settingsDestinationFlow) return;
    if (conversationState.expiresAt && conversationState.expiresAt.getTime() <= Date.now()) {
      await opts.transitionState.execute({
        userId,
        targetState: 'IDLE',
        payload: null,
        expiresAt: null,
        expected: opts.transitionState.precondition(conversationState, 'expired'),
      });
      await messaging.sendMessage(externalId, settingsCopies.expired());
      return;
    }
    await opts.settingsDestinationFlow.reply(conversationState, rawMessage, externalId, channel);
    return;
  }

  if (isExpenseChoiceScope(conversationState, channel)) {
    await messaging.sendMessage(externalId, expenseChoiceGuidance);
    return;
  }

  const cancellationSource = isCancelIntent(rawMessage) ? 'text' : null;
  const normalizedReviewPayload = tryNormalizeExpenseReviewPayload(conversationState?.statePayload);
  if (
    channel === 'telegram' &&
    currentState === 'EXPENSE_REVIEW' &&
    isUndoIntent(rawMessage) &&
    normalizedReviewPayload?.immediateUndoExpenseId !== undefined
  ) {
    // Telegram immediate undo is a typed control on the saved-expense message.
    // Written undo text never deletes and never replaces the open review.
    await messaging.sendMessage(externalId, expenseCopies.undoControlsGuidance());
    return;
  }
  if (
    currentState === 'EXPENSE_REVIEW' &&
    isUndoIntent(rawMessage) &&
    normalizedReviewPayload?.immediateUndoExpenseId !== undefined &&
    opts.undoLastExpense &&
    conversationState !== null
  ) {
    const { immediateUndoExpenseId, ...reviewPayload } = normalizedReviewPayload;
    await opts.transitionState.execute({
      userId,
      targetState: 'EXPENSE_REVIEW',
      payload: reviewPayload,
      expiresAt: conversationState.expiresAt,
    });
    try {
      const result = await opts.undoLastExpense.execute({
        userId,
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: immediateUndoExpenseId,
      });
      await sendUndoOutcome(result, messaging, externalId);
    } catch (err) {
      if (err instanceof AccountDeletionInProgressError) throw err;
      opts.logger.error({
        msg: 'Failed to undo while preserving queued review',
        endpoint: 'routeByState',
        code: 'QUEUE_UNDO_FAILED',
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
      await messaging.sendMessage(externalId, expenseCopies.undoDeletionFailed());
    }
    await presentExpenseSummary(userId, reviewPayload, messaging, externalId, opts);
    return;
  }
  // Review replies retain their existing resolver so text and inline actions
  // share the cancellation use case there. Every other state is cancelled
  // before it can invoke NLP, mutate state, or write an expense.
  const supportsExpenseCancellation =
    currentState === 'IDLE' ||
    currentState === 'EXPENSE_RECEIVING' ||
    currentState === 'EXPENSE_CLARIFYING' ||
    currentState === 'EXPENSE_CORRECTING';
  if (cancellationSource !== null && supportsExpenseCancellation) {
    await opts.cancelExpenseRegistration.execute({
      userId,
      chatId: externalId,
      currentState,
      source: cancellationSource,
      channel,
    });
    return;
  }

  if (
    jobData.callbackData === undefined &&
    parseExpenseCategoryChoice(conversationState?.statePayload) === null &&
    shouldQueueAdditionalExpense(
      currentState,
      conversationState?.statePayload ?? null,
      rawMessage,
      opts.classifyFreeTextExpenseIntent,
    )
  ) {
    const outcome = await opts.queuePendingExpense.execute({ userId, rawMessage, channel });
    if (outcome.status === 'full') {
      await messaging.sendMessage(externalId, expenseCopies.expenseQueueFull());
    } else {
      await acknowledgeQueuedExpense(outcome.pendingCount, userId, messaging, externalId, opts);
    }
    return;
  }

  switch (currentState) {
    case 'IDLE':
    case 'EXPENSE_RECEIVING': {
      if (currentState === 'IDLE') {
        const config = await opts.spreadsheetConfigRepository.findByUserId(userId);
        if (isStartOnboardingCommand(rawMessage)) {
          if (
            config?.categoriesConfirmedAt !== null &&
            config?.categoriesConfirmedAt !== undefined
          ) {
            await messaging.sendMessage(externalId, onboardingCopies.alreadyConfigured());
            break;
          }
          await opts.transitionState.execute({
            userId,
            targetState: 'ONBOARDING_START',
            payload: { promptShown: true },
          });
          if (opts.initiateCloudConnection) {
            await opts.initiateCloudConnection.execute({
              userId,
              rawMessage,
              externalId,
              channel,
            });
          } else {
            await messaging.sendMessage(externalId, onboardingCopies.welcomePrompt());
          }
          break;
        }
        if (config?.categoriesConfirmedAt === null && !isCancelIntent(rawMessage)) {
          await opts.transitionState.execute({
            userId,
            targetState: 'ONBOARDING_START',
            payload: { promptShown: true },
          });
          await messaging.sendMessage(externalId, onboardingCopies.setupRequired());
          break;
        }
      }
      if (currentState === 'IDLE' && isUndoIntent(rawMessage) && opts.undoLastExpense) {
        // Telegram offers the immediate grant only through its typed control. Written
        // undo always requests the delayed, button-confirmed path.
        const immediateUndoExpenseId =
          channel === 'telegram'
            ? undefined
            : conversationState?.statePayload?.immediateUndoExpenseId;
        if (typeof immediateUndoExpenseId === 'string') {
          await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
        }
        const result = await opts.undoLastExpense.execute({
          userId,
          action: 'request',
          provenance: 'deterministic_command',
          ...(typeof immediateUndoExpenseId === 'string'
            ? { immediateExpenseId: immediateUndoExpenseId }
            : {}),
        });
        if (result.status === 'confirmation_required' && result.expense) {
          const current = opts.transitionState.currentState(userId);
          if (!current || !opts.presentUndoConfirmation) {
            await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
            break;
          }
          await opts.presentUndoConfirmation.execute({
            userId,
            chatId: externalId,
            expense: result.expense,
            expected: opts.transitionState.precondition(current, 'unexpired'),
            channel,
          });
        } else {
          await sendUndoOutcome(result, messaging, externalId);
        }
        break;
      }
      if (!opts.registerExpense) {
        await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
        break;
      }

      // Start expense interpretation
      const result = await opts.registerExpense.interpret({
        userId,
        rawMessage,
        channel,
        correlationId: `${channel}:${jobData.externalMessageId}`,
      });

      if (result.status === 'authorization_required') {
        await messaging.sendMessage(externalId, expenseCopies.saveAuthorizationFailure());
      } else if (result.status === 'needs_clarification') {
        const question =
          result.missingField === 'monto'
            ? expenseCopies.clarificationAmount()
            : expenseCopies.clarificationCurrency();
        await messaging.sendMessage(externalId, question);
      } else if (result.status === 'needs_zero_confirmation') {
        // Zero-amount confirmation path: state already transitioned by use case
        await presentZeroAmountConfirmation(userId, result.payload, messaging, externalId, opts);
      } else {
        // Format and send summary for review (E1-US-06)
        const presentationStarted = Date.now();
        await presentExpenseSummary(userId, result.payload, messaging, externalId, opts);
        opts.logger.info?.({
          event: 'expense_summary_presented',
          correlationId: `${channel}:${jobData.externalMessageId}`,
          durationMs: Date.now() - presentationStarted,
        });
      }
      break;
    }

    case 'EXPENSE_REVIEW': {
      // User is confirming, correcting or canceling
      await handleExpenseReview(jobData, conversationState?.statePayload ?? null, opts, messaging);
      break;
    }

    case 'EXPENSE_SAVING_RETRY': {
      await handleExpenseSavingRetry(jobData, conversationState, opts, messaging);
      break;
    }

    case 'EXPENSE_CORRECTING': {
      await handleExpenseCorrection(
        jobData,
        conversationState?.statePayload ?? null,
        opts,
        messaging,
      );
      break;
    }

    case 'EXPENSE_CLARIFYING': {
      // User is responding to a clarification question
      await handleClarification(jobData, conversationState?.statePayload ?? null, opts, messaging);
      break;
    }

    case 'EXPENSE_UNDO_CONFIRMING': {
      const undoPayload = parseExpenseUndoPayload(conversationState?.statePayload);
      if (!undoPayload || !opts.undoLastExpense || conversationState === null) {
        await opts.transitionState.execute({ userId, targetState: 'IDLE' });
        await messaging.sendMessage(externalId, expenseCopies.undoNotFound());
        break;
      }

      if (channel !== 'telegram' && isCancelIntent(rawMessage)) {
        await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
        await messaging.sendMessage(externalId, expenseCopies.undoCancelled());
        break;
      }

      if (conversationState.expiresAt === null) {
        await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
        await messaging.sendMessage(externalId, expenseCopies.undoNotFound());
        break;
      }
      if (conversationState.expiresAt.getTime() <= Date.now()) {
        await opts.transitionState.execute({
          userId,
          targetState: 'IDLE',
          payload: null,
          expected: opts.transitionState.precondition(conversationState, 'expired'),
        });
        await messaging.sendMessage(externalId, expenseCopies.undoExpired());
        break;
      }

      if (!undoPayload.actionBinding || undoPayload.actionBinding.presentedAt === null) {
        await representUndoConfirmation(
          userId,
          externalId,
          conversationState,
          opts,
          messaging,
          channel,
        );
        break;
      }

      if (channel === 'telegram') {
        // Written replies never confirm or cancel a Telegram deletion. The presented
        // controls are the only authority; exact cancel words are handled before this point.
        // Re-presenting here would refresh the deletion deadline, so only guidance is sent.
        await messaging.sendMessage(externalId, expenseCopies.undoPendingGuidance());
        break;
      }

      if (!isConfirmIntent(rawMessage)) {
        await messaging.sendMessage(externalId, expenseCopies.ambiguousResponse());
        break;
      }

      const result = await opts.undoLastExpense.execute({
        userId,
        action: 'confirm',
        pendingExpenseId: undoPayload.pendingExpenseId,
        authorization: {
          kind: 'text',
          receivedAt: jobData.receivedAt,
          sourceMessageId: jobData.externalMessageId,
        },
      });
      await sendUndoOutcome(result, messaging, externalId);
      break;
    }

    case 'ONBOARDING_START': {
      const promptShown = conversationState?.statePayload?.promptShown === true;

      if (!promptShown) {
        await messaging.sendMessage(externalId, onboardingCopies.welcomePrompt());
        await opts.transitionState.execute({
          userId,
          targetState: 'ONBOARDING_START',
          payload: { promptShown: true },
        });
        break;
      }

      if (opts.initiateCloudConnection) {
        await opts.initiateCloudConnection.execute({
          userId,
          rawMessage,
          externalId,
          channel,
          ...(conversationState?.statePayload?.reauthorizationOnly === true
            ? { reauthorizationOnly: true }
            : {}),
        });
      } else {
        await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
      }
      break;
    }

    case 'ONBOARDING_DRIVE': {
      if (!opts.cancelCloudConnection) {
        await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
        break;
      }
      await messaging.sendMessage(externalId, onboardingCopies.waitForAuthPrompt());
      break;
    }

    case 'ONBOARDING_FILE': {
      if (opts.handleSpreadsheetFileSelection) {
        await opts.handleSpreadsheetFileSelection.execute({
          userId,
          rawMessage,
          externalId,
          channel,
          statePayload: conversationState?.statePayload ?? null,
        });
      } else {
        await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
      }
      break;
    }

    case 'ONBOARDING_SHEET': {
      if (opts.handleSheetSelection) {
        await opts.handleSheetSelection.execute({
          userId,
          rawMessage,
          externalId,
          channel,
          statePayload: conversationState?.statePayload ?? null,
        });
      } else {
        await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
      }
      break;
    }

    case 'ONBOARDING_VALIDATING_ACCESS': {
      if (opts.validateSpreadsheetAccess) {
        await opts.validateSpreadsheetAccess.execute({
          userId,
          externalId,
          channel,
          statePayload: conversationState?.statePayload ?? null,
        });
      } else {
        await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
      }
      break;
    }

    case 'ONBOARDING_MAPPING': {
      await handleOnboardingMapping(
        jobData,
        conversationState?.statePayload ?? null,
        opts,
        messaging,
      );
      break;
    }

    case 'ONBOARDING_CATEGORIES': {
      const categoryPayload = conversationState?.statePayload ?? null;
      const categoryState = parseCategoryOnboardingState(categoryPayload);
      const hasCategories = categoryState !== null && categoryState.categories.length > 0;

      if (!hasCategories) {
        await enterOnboardingCategories(
          userId,
          externalId,
          channel,
          categoryPayload,
          opts,
          messaging,
        );
      } else if (isOnboardingConfirmIntent(rawMessage)) {
        if (opts.confirmCategories) {
          await opts.confirmCategories.execute({
            userId,
            externalId,
            channel,
            statePayload: categoryPayload,
          });
        } else {
          await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
        }
      } else {
        if (categoryPayload?.paymentReview === true && opts.confirmCategories) {
          await opts.confirmCategories.replyPayment({
            userId,
            externalId,
            channel,
            statePayload: categoryPayload,
            rawMessage,
          });
        } else if (opts.modifyCategoryVocabulary) {
          await opts.modifyCategoryVocabulary.execute({
            userId,
            externalId,
            channel,
            rawMessage,
            statePayload: categoryPayload,
          });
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
      break;
    }

    default: {
      // Estado no reconocido o válido pero sin handler: reset seguro (ADR-003, HU-0.04 Escenario 4)
      const recovery = await opts.recoverCorruptedState.execute({
        userId,
        observedState: currentState,
        observedRevision: conversationState?.revision ?? '0',
      });
      if (recovery.recovered) {
        await messaging.sendMessage(externalId, recovery.message);
      } else {
        // Estado válido pero no manejado: forzar reset a IDLE para no dejar al usuario atascado
        await opts.transitionState.execute({ userId, targetState: 'IDLE' });
        await messaging.sendMessage(externalId, await currentFallbackGuidance(opts, userId));
      }
    }
  }
}

const SETTINGS_TIMEOUT_MS = 30 * 60 * 1000;

function isSettingsCommand(rawMessage: string): boolean {
  return (
    rawMessage
      .toLocaleLowerCase('es')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') === 'configuracion'
  );
}

async function refreshSettingsDeadline(
  userId: string,
  state: ConversationState | null,
  opts: MessageWorkerDeps,
): Promise<void> {
  if (!state) throw new Error('Settings state is missing');
  await opts.transitionState.execute({
    userId,
    targetState: 'SETTINGS_MENU',
    payload: state.statePayload,
    expiresAt: new Date(Date.now() + SETTINGS_TIMEOUT_MS),
    expected: opts.transitionState.precondition(state, 'unexpired'),
  });
}

function shouldQueueAdditionalExpense(
  currentState: string,
  statePayload: Record<string, unknown> | null,
  rawMessage: string,
  classifyFreeTextExpenseIntent: ClassifyFreeTextExpenseIntent,
): boolean {
  if (
    currentState !== 'EXPENSE_CLARIFYING' ||
    !isExpenseLikeIntent(classifyFreeTextExpenseIntent.execute(rawMessage))
  ) {
    return false;
  }

  try {
    return isNewExpenseDuringClarification(
      rawMessage,
      ExpenseClarificationState.fromPayload(statePayload).missingField,
    );
  } catch {
    return false;
  }
}

async function handleExpenseSavingRetry(
  jobData: ProcessMessageJobData,
  conversationState: ConversationState | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, rawMessage, externalId, channel } = jobData;
  const retryPayload = parseExpenseSaveRetryPayload(conversationState?.statePayload);
  if (retryPayload === null || conversationState === null || conversationState.expiresAt === null) {
    await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
    await messaging.sendMessage(externalId, expenseCopies.saveRetryExpired());
    return;
  }
  if (conversationState.expiresAt.getTime() <= Date.now()) {
    await opts.transitionState.execute({
      userId,
      targetState: 'IDLE',
      payload: null,
      expected: opts.transitionState.precondition(conversationState, 'expired'),
    });
    await messaging.sendMessage(externalId, expenseCopies.saveRetryExpired());
    return;
  }

  if (channel === 'telegram') {
    // Written retry or reconfigure never acts on Telegram.
    if (!retryPayload.actionBinding || retryPayload.actionBinding.presentedAt === null) {
      await representRetryAuthorization(
        userId,
        externalId,
        conversationState,
        retryPayload,
        opts,
        messaging,
        channel,
      );
      return;
    }
    // Resend the controls of the already-presented binding without changing state: same
    // revision, deadline and single-use authority. Lost buttons and text-only offers
    // presented before typed controls existed stay recoverable.
    if (!opts.financialControls) {
      await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
      return;
    }
    await opts.financialControls.presentRetryAuthorization(
      externalId,
      expenseCopies.saveNetworkFailureWithControls(),
      retryPayload.actionBinding,
    );
    return;
  }

  const command = rawMessage.toLocaleLowerCase('es-AR').trim();
  if (command === 'reintentar') {
    if (!opts.retryExpenseSave) {
      await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
      return;
    }
    if (!retryPayload.actionBinding || retryPayload.actionBinding.presentedAt === null) {
      await representRetryAuthorization(
        userId,
        externalId,
        conversationState,
        retryPayload,
        opts,
        messaging,
        channel,
      );
      return;
    }
    const outcome = await opts.retryExpenseSave.execute({
      userId,
      chatId: externalId,
      channel,
      authorization: {
        kind: 'text',
        receivedAt: jobData.receivedAt,
        sourceMessageId: jobData.externalMessageId,
      },
    });
    if (outcome.status === 'operation_in_progress') {
      await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
    } else if (outcome.status !== 'handled') {
      await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    }
    return;
  }

  if (command === 'reconfigurar') {
    if (!opts.startSpreadsheetReconfiguration) {
      await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
      return;
    }
    await opts.startSpreadsheetReconfiguration.execute({ userId, chatId: externalId, channel });
    return;
  }

  await messaging.sendMessage(externalId, expenseCopies.saveNetworkFailure());
}

async function representRetryAuthorization(
  userId: string,
  chatId: string,
  state: ConversationState,
  retryPayload: NonNullable<ReturnType<typeof parseExpenseSaveRetryPayload>>,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  channel: 'telegram' | 'whatsapp',
): Promise<void> {
  const actionBinding = advanceExpenseReviewBinding(retryPayload.actionBinding);
  const payload = { ...retryPayload, actionBinding };
  await opts.transitionState.execute({
    userId,
    targetState: 'EXPENSE_SAVING_RETRY',
    payload,
    expiresAt: state.expiresAt,
  });
  const delivery =
    channel === 'telegram' && opts.financialControls
      ? await opts.financialControls.presentRetryAuthorization(
          chatId,
          expenseCopies.saveNetworkFailureWithControls(),
          actionBinding,
        )
      : await messaging.sendMessage(chatId, expenseCopies.saveNetworkFailure());
  if (delivery.status === 'success') {
    await opts.transitionState.execute({
      userId,
      targetState: 'EXPENSE_SAVING_RETRY',
      payload: {
        ...payload,
        actionBinding: { ...actionBinding, presentedAt: new Date().toISOString() },
      },
      expiresAt: state.expiresAt,
    });
  }
}

async function handleFinancialControlCallback(
  jobData: ProcessMessageJobData,
  conversationState: ConversationState | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { externalId, channel, callbackData } = jobData;
  const control =
    callbackData && 'financialControl' in callbackData
      ? parseFinancialControlCallback(callbackData.financialControl)
      : null;
  if (channel !== 'telegram' || control === null || conversationState === null) {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  if (control.family === 'retry') {
    await handleRetryControl(jobData, conversationState, control, opts, messaging);
    return;
  }
  if (!opts.undoLastExpense) {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  if (control.action === 'immediate') {
    await handleImmediateUndoControl(
      jobData,
      conversationState,
      control.expenseId,
      opts,
      messaging,
    );
    return;
  }
  await handleUndoConfirmationControl(jobData, conversationState, control, opts, messaging);
}

async function handleRetryControl(
  jobData: ProcessMessageJobData,
  state: ConversationState,
  control: Extract<FinancialControlCallback, { family: 'retry' }>,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, externalId, channel } = jobData;
  if (state.currentState !== 'EXPENSE_SAVING_RETRY') {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  const retryPayload = parseExpenseSaveRetryPayload(state.statePayload);
  const binding = retryPayload?.actionBinding ?? null;
  // Only the exact presented authorization can act; earlier presentations are stale.
  if (
    retryPayload === null ||
    binding === null ||
    binding.presentedAt === null ||
    binding.operationId !== control.operationId ||
    binding.revision !== control.revision
  ) {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  if (state.expiresAt === null) {
    await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
    await messaging.sendMessage(externalId, expenseCopies.saveRetryExpired());
    return;
  }
  if (state.expiresAt.getTime() <= Date.now()) {
    await opts.transitionState.execute({
      userId,
      targetState: 'IDLE',
      payload: null,
      expected: opts.transitionState.precondition(state, 'expired'),
    });
    await messaging.sendMessage(externalId, expenseCopies.saveRetryExpired());
    return;
  }
  if (control.action === 'reconfigure') {
    if (!opts.startSpreadsheetReconfiguration) {
      await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
      return;
    }
    await opts.startSpreadsheetReconfiguration.execute({ userId, chatId: externalId, channel });
    return;
  }
  if (!opts.retryExpenseSave) {
    await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
    return;
  }
  const outcome = await opts.retryExpenseSave.execute({
    userId,
    chatId: externalId,
    channel,
    authorization: {
      kind: 'control',
      operationId: control.operationId,
      revision: control.revision,
      receivedAt: jobData.receivedAt,
      sourceMessageId: jobData.externalMessageId,
    },
  });
  if (outcome.status === 'operation_in_progress') {
    await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
  } else if (outcome.status !== 'handled') {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
  }
}

async function handleImmediateUndoControl(
  jobData: ProcessMessageJobData,
  state: ConversationState,
  expenseId: string,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, externalId } = jobData;
  // The grant is valid only for the saved expense the control names; any later message clears it.
  if (state.currentState === 'IDLE' && state.statePayload?.immediateUndoExpenseId === expenseId) {
    await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
    await executeTypedImmediateUndo(userId, externalId, expenseId, opts, messaging, true);
    return;
  }
  const reviewPayload = tryNormalizeExpenseReviewPayload(state.statePayload);
  if (
    state.currentState === 'EXPENSE_REVIEW' &&
    reviewPayload?.immediateUndoExpenseId === expenseId
  ) {
    // The open review survives: only the grant is removed, as with any consumed grant.
    const { immediateUndoExpenseId: _consumed, ...remainingReview } = reviewPayload;
    await opts.transitionState.execute({
      userId,
      targetState: 'EXPENSE_REVIEW',
      payload: remainingReview,
      expiresAt: state.expiresAt,
    });
    await executeTypedImmediateUndo(userId, externalId, expenseId, opts, messaging, false);
    await presentExpenseSummary(userId, remainingReview, messaging, externalId, opts);
    return;
  }
  await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
}

async function executeTypedImmediateUndo(
  userId: string,
  chatId: string,
  expenseId: string,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  allowDelayedOffer: boolean,
): Promise<void> {
  try {
    const result = await opts.undoLastExpense!.execute({
      userId,
      action: 'request',
      provenance: 'typed_control',
      immediateExpenseId: expenseId,
    });
    if (result.status === 'confirmation_required') {
      // The grant no longer names the latest expense, so deletion needs a delayed offer.
      const current = opts.transitionState.currentState(userId);
      if (!allowDelayedOffer) {
        await messaging.sendMessage(chatId, expenseCopies.staleFinancialAction());
        return;
      }
      if (!current || !opts.presentUndoConfirmation || !result.expense) {
        await messaging.sendMessage(chatId, expenseCopies.expenseRegistrationUnavailable());
        return;
      }
      await opts.presentUndoConfirmation.execute({
        userId,
        chatId,
        expense: result.expense,
        expected: opts.transitionState.precondition(current, 'unexpired'),
        channel: 'telegram',
      });
      return;
    }
    await sendUndoOutcome(result, messaging, chatId);
  } catch (err) {
    if (err instanceof AccountDeletionInProgressError) throw err;
    opts.logger.error({
      msg: 'Failed to execute typed immediate undo',
      endpoint: 'handleImmediateUndoControl',
      code: 'UNDO_CONTROL_FAILED',
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    await messaging.sendMessage(chatId, expenseCopies.undoDeletionFailed());
  }
}

async function handleUndoConfirmationControl(
  jobData: ProcessMessageJobData,
  state: ConversationState,
  control: Extract<FinancialControlCallback, { action: 'confirm' | 'cancel' }>,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, externalId } = jobData;
  if (state.currentState !== 'EXPENSE_UNDO_CONFIRMING') {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  const undoPayload = parseExpenseUndoPayload(state.statePayload);
  const binding = undoPayload?.actionBinding ?? null;
  // A control from an earlier presentation (older revision or operation) cannot act.
  if (
    !undoPayload ||
    binding === null ||
    binding.presentedAt === null ||
    binding.operationId !== control.operationId ||
    binding.revision !== control.revision
  ) {
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  if (state.expiresAt === null) {
    await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
    await messaging.sendMessage(externalId, expenseCopies.undoNotFound());
    return;
  }
  if (state.expiresAt.getTime() <= Date.now()) {
    await opts.transitionState.execute({
      userId,
      targetState: 'IDLE',
      payload: null,
      expected: opts.transitionState.precondition(state, 'expired'),
    });
    await messaging.sendMessage(externalId, expenseCopies.undoExpired());
    return;
  }
  if (control.action === 'cancel') {
    await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
    await messaging.sendMessage(externalId, expenseCopies.undoCancelled());
    return;
  }
  const result = await opts.undoLastExpense!.execute({
    userId,
    action: 'confirm',
    pendingExpenseId: undoPayload.pendingExpenseId,
    authorization: {
      kind: 'control',
      operationId: control.operationId,
      revision: control.revision,
      receivedAt: jobData.receivedAt,
      sourceMessageId: jobData.externalMessageId,
    },
  });
  await sendUndoOutcome(result, messaging, externalId);
}

async function representUndoConfirmation(
  userId: string,
  chatId: string,
  state: ConversationState,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  channel: 'telegram' | 'whatsapp',
): Promise<void> {
  if (!opts.presentUndoConfirmation) {
    await messaging.sendMessage(chatId, expenseCopies.expenseRegistrationUnavailable());
    return;
  }
  const result = await opts.undoLastExpense!.execute({
    userId,
    action: 'request',
    provenance: 'deterministic_command',
  });
  if (result.status !== 'confirmation_required' || !result.expense) {
    await opts.transitionState.execute({ userId, targetState: 'IDLE', payload: null });
    await sendUndoOutcome(result, messaging, chatId);
    return;
  }
  await opts.presentUndoConfirmation.execute({
    userId,
    chatId,
    expense: result.expense,
    expected: opts.transitionState.precondition(state, 'unexpired'),
    channel,
    ...(parseExpenseUndoPayload(state.statePayload)?.actionBinding === undefined
      ? {}
      : { previousBinding: parseExpenseUndoPayload(state.statePayload)!.actionBinding }),
  });
}

async function sendUndoOutcome(
  result: Awaited<ReturnType<UndoLastExpenseUseCase['execute']>>,
  messaging: MessagingOutputPort,
  chatId: string,
): Promise<void> {
  switch (result.status) {
    case 'deleted':
      if (result.expense) {
        await messaging.sendMessage(
          chatId,
          expenseCopies.undoDeleted(
            result.expense.concepto,
            result.expense.monto,
            result.expense.moneda,
          ),
        );
      }
      return;
    case 'not_found':
      await messaging.sendMessage(chatId, expenseCopies.undoNotFound());
      return;
    case 'deletion_failed':
      await messaging.sendMessage(chatId, expenseCopies.undoDeletionFailed());
      return;
    case 'preparation_failed':
      await messaging.sendMessage(chatId, expenseCopies.undoPreparationFailed());
      return;
    case 'outcome_unknown':
    case 'operation_in_progress':
      await messaging.sendMessage(chatId, expenseCopies.financialOutcomeUnknown());
      return;
    case 'expired':
      await messaging.sendMessage(chatId, expenseCopies.undoExpired());
      return;
    case 'stale':
    case 'unbound':
    case 'invalid':
      await messaging.sendMessage(chatId, expenseCopies.staleFinancialAction());
      return;
    case 'confirmation_required':
      await messaging.sendMessage(chatId, expenseCopies.undoNotFound());
  }
}

export function createMessageWorker(opts: MessageWorkerDeps): Worker<ProcessMessageJobData> {
  const worker = new Worker<ProcessMessageJobData>(
    'process-message',
    async (job: Job<ProcessMessageJobData>, token?: string) => {
      await assertRestoreSafe(opts.restoreGuard, job, token, worker, opts.logger);
      await processMessageJob(job, opts);
    },
    {
      connection: opts.redis,
      concurrency: 2, // max 2 simultaneous jobs to not saturate LLM API (ADR-005)
      drainDelay: BULLMQ_WORKER_DRAIN_DELAY_SECONDS,
      stalledInterval: 120_000, // 2 min (default 30s) — reduce Redis evalsha calls
      lockDuration: 120_000, // 2 min (default 30s) — LLM jobs can run >30s
      lockRenewTime: 60_000, // 1 min (default 15s) — fewer lock renewals
      settings: {
        // Custom backoff: retry only lock contention; return -1 for all other
        // errors so side-effectful handlers are not retried (see ADR-015).
        backoffStrategy: (attemptsMade: number, _type: string | undefined, err?: Error) => {
          if (err?.name === 'UserAlreadyProcessingError') {
            // Exponential: 500ms, 1s, 2s, 4s, capped at 5s
            return Math.min(500 * Math.pow(2, attemptsMade - 1), 5000);
          }
          return -1; // do not retry
        },
      },
    },
  );

  registerBullMqErrorListener(worker, {
    logger: opts.logger,
    queue: 'process-message',
    resourceKind: 'worker',
  });

  // BullMQ emits `failed` for every failed attempt, including attempts that
  // will be retried. Non-lock errors are permanent even with attempts left.
  worker.on('failed', (job, err) => {
    const attemptsMade = job?.attemptsMade;
    const maxAttempts = job?.opts.attempts;
    const retryScheduled =
      err.name === 'UserAlreadyProcessingError' &&
      job?.finishedOn === undefined &&
      attemptsMade !== undefined &&
      maxAttempts !== undefined &&
      attemptsMade < maxAttempts;

    opts.logger.error({
      msg: retryScheduled
        ? 'process-message job failed; retry scheduled'
        : 'process-message job failed permanently',
      jobId: job?.id,
      endpoint: 'processMessageJob',
      queue: 'process-message',
      code: err instanceof InvalidJobPayloadError ? err.code : 'JOB_FAILED',
      ...(err instanceof InvalidJobPayloadError ? { validationPaths: err.paths } : {}),
      ...(attemptsMade === undefined ? {} : { attemptsMade }),
      ...(maxAttempts === undefined ? {} : { maxAttempts }),
      errorType: err.constructor.name,
      error: err.message,
    });

    // A failed event is also emitted for intermediate attempts. Verify that
    // BullMQ actually moved this validated contention job to failed before
    // telling the user to resend it.
    if (
      job &&
      err instanceof UserAlreadyProcessingError &&
      attemptsMade !== undefined &&
      maxAttempts !== undefined &&
      attemptsMade >= maxAttempts
    ) {
      void notifyFinalContention(job, err, opts).catch((error: unknown) => {
        opts.logger.error({
          msg: 'Failed to handle final processing contention',
          endpoint: 'processMessageJob',
          code: 'CONTENTION_NOTICE_HANDLER_FAILED',
          jobId: job.id,
          errorType: error instanceof Error ? error.constructor.name : 'unknown',
        });
      });
    }
  });

  return worker;
}

async function notifyFinalContention(
  job: Job<ProcessMessageJobData>,
  error: UserAlreadyProcessingError,
  opts: MessageWorkerDeps,
): Promise<void> {
  const parsed = ProcessMessageJobDataSchema.safeParse(job.data);
  if (!parsed.success || parsed.data.userId !== error.userId) return;
  if ((await job.getState()) !== 'failed') return;
  await opts.notifyMessageProcessingContention.execute({
    channel: parsed.data.channel,
    externalId: parsed.data.externalId,
    externalMessageId: parsed.data.externalMessageId,
  });
}

// ── Helpers de formato ────────────────────────────────────────────────────────

async function presentExpenseSummary(
  userId: string,
  payload: ExpenseReviewPayload,
  messaging: MessagingOutputPort,
  externalId: string,
  opts: MessageWorkerDeps,
  forceNewBinding: boolean = false,
): Promise<void> {
  if (!opts.generateExpenseSummary || !opts.expenseSummaryPresenterFactory) {
    await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
    return;
  }

  const presenter = opts.expenseSummaryPresenterFactory(messaging, externalId);
  const presentation = await opts.generateExpenseSummary.execute({
    userId,
    payload,
    presenter,
    ...(forceNewBinding ? { forceNewBinding: true } : {}),
  });
  if (presentation.status === 'delivery_failed')
    await messaging.sendMessage(
      externalId,
      'No pude mostrar los botones. Volvé a enviar /revisar o usá /cancelar.',
    );
}

async function presentZeroAmountConfirmation(
  userId: string,
  payload: ExpenseReviewPayload,
  messaging: MessagingOutputPort,
  externalId: string,
  opts: MessageWorkerDeps,
): Promise<void> {
  const delivery = await messaging.sendMessage(externalId, expenseCopies.zeroAmountConfirmation());
  if (delivery.status !== 'success') return;
  const state = opts.transitionState.currentState(userId);
  const normalized = tryNormalizeExpenseReviewPayload(state?.statePayload ?? payload);
  if (
    state?.currentState !== 'EXPENSE_REVIEW' ||
    normalized?.reviewBinding === null ||
    normalized?.reviewBinding === undefined
  ) {
    return;
  }
  await opts.transitionState.execute({
    userId,
    targetState: 'EXPENSE_REVIEW',
    payload: {
      ...normalized,
      reviewBinding: { ...normalized.reviewBinding, presentedAt: new Date().toISOString() },
    },
    expiresAt: state.expiresAt,
  });
}

async function handleOnboardingMapping(
  jobData: ProcessMessageJobData,
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, rawMessage, channel, externalId } = jobData;
  const isResuming = statePayload?.step === 'resume';
  const isNoHeader = statePayload?.step === 'no-header';
  const hasProposal = Array.isArray(statePayload?.mappings);

  if (isResuming) {
    await handleResumeResponse(
      userId,
      rawMessage,
      externalId,
      channel,
      statePayload,
      opts,
      messaging,
    );
    return;
  }

  if (hasProposal) {
    await handleMappingConfirmation(
      userId,
      rawMessage,
      externalId,
      channel,
      statePayload,
      opts,
      messaging,
    );
    return;
  }

  if (isNoHeader) {
    await handleNoHeaderResponse(userId, rawMessage, externalId, channel, statePayload, opts);
    return;
  }

  // A Redis snapshot without its authoritative FSM proposal cannot be resumed safely.
  const repo = opts.mappingCorrectionStateRepository;
  if (repo) {
    const snapshot = await repo.load(userId);
    if (snapshot) {
      await repo.clear(userId);
    }
  }

  if (opts.inferColumnMapping) {
    await opts.inferColumnMapping.execute({
      userId,
      externalId,
      channel,
      statePayload,
    });
  } else {
    await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
  }
}

async function handleNoHeaderResponse(
  userId: string,
  rawMessage: string,
  externalId: string,
  channel: 'telegram' | 'whatsapp',
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
): Promise<void> {
  const trimmed = rawMessage.trim();

  if (trimmed.toLocaleLowerCase('es') === 'otra hoja') {
    const payload: Record<string, unknown> = {
      selectedFileId: statePayload?.selectedFileId,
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
    return;
  }
  const dataStartRow = Number(trimmed);

  if (trimmed === '' || !Number.isInteger(dataStartRow) || dataStartRow < 2) {
    await opts.messagingAdapters[channel].sendMessage(
      externalId,
      onboardingCopies.invalidDataStartRowPrompt(),
    );
    await opts.transitionState.execute({
      userId,
      targetState: 'ONBOARDING_MAPPING',
      payload: { ...statePayload, step: 'no-header' },
    });
    return;
  }

  const headerRowIndex = dataStartRow - 1;
  const preview = statePayload?.preview as { rows?: Array<{ index: number }> } | undefined;
  const rows = preview?.rows;
  const headerRowExists = Array.isArray(rows) && rows.some((row) => row.index === headerRowIndex);

  if (!headerRowExists) {
    await opts.messagingAdapters[channel].sendMessage(
      externalId,
      onboardingCopies.invalidDataStartRowPrompt(),
    );
    await opts.transitionState.execute({
      userId,
      targetState: 'ONBOARDING_MAPPING',
      payload: { ...statePayload, step: 'no-header' },
    });
    return;
  }

  if (opts.inferColumnMapping) {
    await opts.inferColumnMapping.execute({
      userId,
      externalId,
      channel,
      statePayload: { ...statePayload, headerRowIndex },
    });
  } else {
    await opts.messagingAdapters[channel].sendMessage(
      externalId,
      onboardingCopies.onboardingPlaceholder(),
    );
  }
}

async function handleResumeResponse(
  userId: string,
  rawMessage: string,
  externalId: string,
  channel: 'telegram' | 'whatsapp',
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const repo = opts.mappingCorrectionStateRepository;

  if (isCancelIntent(rawMessage)) {
    if (repo) {
      await repo.clear(userId);
    }

    if (opts.inferColumnMapping) {
      await opts.inferColumnMapping.execute({
        userId,
        externalId,
        channel,
        statePayload,
      });
    } else {
      await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
    }
    return;
  }

  if (!isConfirmIntent(rawMessage)) {
    await messaging.sendMessage(externalId, onboardingCopies.mappingResumePrompt([]));
    return;
  }

  if (!repo) {
    await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
    return;
  }

  const snapshot = await repo.load(userId);
  const proposalId = statePayload?.proposalId;
  const snapshotMatchesProposal =
    snapshot !== null &&
    Array.isArray(statePayload?.mappings) &&
    statePayload.mappings.length > 0 &&
    typeof proposalId === 'string' &&
    snapshot.proposalId === proposalId &&
    snapshot.fileId === statePayload?.fileId &&
    snapshot.sheetName === statePayload?.sheetName;
  if (!snapshotMatchesProposal) {
    // Snapshot expired while the prompt was shown: fall back to inference.
    if (opts.inferColumnMapping) {
      await opts.inferColumnMapping.execute({
        userId,
        externalId,
        channel,
        statePayload,
      });
    } else {
      await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
    }
    return;
  }

  const currentMappings = restoreCorrectionSnapshot(snapshot).getCurrentMapping();
  const mappedFields = new Set(currentMappings.map((mapping) => mapping.GasttoField));
  const unmappedFields = SUPPORTED_GASTTO_FIELDS.filter((field) => !mappedFields.has(field));
  const message = onboardingCopies.mappingUpdatedConfirmation(
    currentMappings.map(toDisplayMapping),
    unmappedFields,
  );
  await messaging.sendMessage(externalId, message);
  await opts.transitionState.execute({
    userId,
    targetState: 'ONBOARDING_MAPPING',
    payload: {
      ...statePayload,
      mappings: currentMappings.map(toDisplayMapping),
      unmappedFields,
    },
  });
}

async function handleMappingConfirmation(
  userId: string,
  rawMessage: string,
  externalId: string,
  channel: 'telegram' | 'whatsapp',
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  if (isConfirmIntent(rawMessage)) {
    if (opts.confirmColumnMapping) {
      const result = await opts.confirmColumnMapping.execute({
        userId,
        externalId,
        channel,
        statePayload,
      });

      if (result.nextState === 'ONBOARDING_CATEGORIES') {
        await enterOnboardingCategories(
          userId,
          externalId,
          channel,
          result.payload ?? null,
          opts,
          messaging,
        );
      }
    } else {
      await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
    }
  } else if (isListColumnsIntent(rawMessage)) {
    if (opts.correctColumnMapping) {
      // Pragmatic Phase-1 shortcut: trigger an invalid-column response so the
      // available columns are listed without adding a dedicated query use case.
      await opts.correctColumnMapping.execute({
        userId,
        externalId,
        channel,
        rawMessage: 'la categoría está en la columna ZZZ',
        statePayload,
      });
    } else {
      await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
    }
  } else if (opts.correctColumnMapping) {
    await opts.correctColumnMapping.execute({
      userId,
      externalId,
      channel,
      rawMessage,
      statePayload,
    });
  } else {
    await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
  }
}

async function enterOnboardingCategories(
  userId: string,
  externalId: string,
  channel: 'telegram' | 'whatsapp',
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  if (opts.detectCategories) {
    await opts.detectCategories.execute({
      userId,
      externalId,
      channel,
      statePayload,
    });
    return;
  }

  await messaging.sendMessage(externalId, onboardingCopies.onboardingPlaceholder());
}

function restoreCorrectionSnapshot(snapshot: {
  originalMapping: readonly ColumnMapping[];
  corrections: readonly MappingCorrection[];
  unmappedFields?: readonly GasttoField[];
}): ColumnMappingCorrectionState {
  return ColumnMappingCorrectionState.restore(
    snapshot.originalMapping,
    snapshot.corrections,
    snapshot.unmappedFields,
  );
}

function toDisplayMapping(
  mapping: Pick<ColumnMapping, 'GasttoField' | 'columnIndex' | 'columnHeader' | 'inferred'>,
) {
  return {
    gasttoField: mapping.GasttoField,
    columnIndex: mapping.columnIndex,
    columnHeader: mapping.columnHeader,
    inferred: mapping.inferred,
  };
}

async function handleExpenseReview(
  jobData: ProcessMessageJobData,
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, rawMessage, externalId, callbackData } = jobData;
  const reviewPayload = tryNormalizeExpenseReviewPayload(statePayload);

  if (callbackData && ('choice' in callbackData || 'settings' in callbackData)) {
    await messaging.sendMessage(externalId, expenseChoiceStale);
    return;
  }
  if (callbackData && 'financialControl' in callbackData) {
    // Typed undo controls are dispatched before review routing; never treat them as review actions.
    await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }
  const paymentAction = callbackData === undefined ? parseExpensePaymentCommand(rawMessage) : null;
  if (paymentAction && opts.resolveExpensePaymentMethod && reviewPayload) {
    const state = opts.transitionState.currentState(userId);
    if (!state) {
      await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
      return;
    }
    const outcome = await opts.resolveExpensePaymentMethod.execute({
      userId,
      expected: opts.transitionState.precondition(state, 'unexpired'),
      authorization: {
        kind: 'text',
        receivedAt: jobData.receivedAt,
        sourceMessageId: jobData.externalMessageId,
      },
      action: paymentAction,
    });
    if (outcome.status === 'updated') {
      if (outcome.added)
        await messaging.sendMessage(
          externalId,
          'El medio de pago se agregó al catálogo y permanecerá allí aunque canceles este gasto.',
        );
      await presentExpenseSummary(userId, outcome.payload, messaging, externalId, opts);
    } else if (outcome.status === 'invalid')
      await messaging.sendMessage(externalId, expenseCopies.paymentUnresolved());
    else await messaging.sendMessage(externalId, expenseCopies.staleFinancialAction());
    return;
  }

  // Inline-button actions (Phase 3) take precedence over legacy text intents.
  if (callbackData !== undefined) {
    if ('settings' in callbackData || 'choice' in callbackData) {
      await messaging.sendMessage(externalId, settingsControlCopies.stale);
      return;
    }
    if (!opts.resolveExpenseSummaryAction) {
      await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
      return;
    }

    if (reviewPayload === null) {
      opts.logger.error({
        msg: 'Missing or invalid expense review payload for callback action',
        endpoint: 'handleExpenseReview',
        code: 'INVALID_REVIEW_PAYLOAD',
        userId,
        action: 'action' in callbackData ? callbackData.action : 'invalid',
      });
      await opts.transitionState.execute({ userId, targetState: 'IDLE' });
      await messaging.sendMessage(externalId, await currentFallbackGuidance(opts, userId));
      return;
    }

    const outcome = await opts.resolveExpenseSummaryAction.execute({
      userId,
      ...('action' in callbackData ? { action: callbackData.action } : {}),
      chatId: externalId,
      channel: jobData.channel,
      ...('action' in callbackData && callbackData.action === 'cancel'
        ? { cancellationSource: 'callback' as const }
        : {}),
      authorization: {
        kind: 'callback',
        callbackData,
        receivedAt: jobData.receivedAt,
        sourceMessageId: jobData.externalMessageId,
      },
    });
    await renderExpenseReviewReplyOutcome(
      outcome,
      userId,
      messaging,
      externalId,
      opts,
      jobData.channel,
    );
    return;
  }

  // State payload shape for EXPENSE_REVIEW:
  //   {
  //     extracted: ExtractedExpense,
  //     rawMessage: string,
  //     resolvedDate: string,
  //     resolvedCategory: string | null,
  //     resolvedCategoryId: string | null,
  //     awaitingZeroConfirmation?: boolean, // true when amount is 0 and needs explicit confirmation
  //   }

  if (!opts.resolveExpenseReviewReply) {
    await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
    return;
  }
  if (reviewPayload === null) {
    opts.logger.error({
      msg: 'Missing or invalid expense review payload for text reply',
      endpoint: 'handleExpenseReview',
      code: 'INVALID_REVIEW_PAYLOAD',
      userId,
    });
    await opts.transitionState.execute({ userId, targetState: 'IDLE' });
    await messaging.sendMessage(externalId, await currentFallbackGuidance(opts, userId));
    return;
  }

  const outcome = await opts.resolveExpenseReviewReply.execute({
    userId,
    rawMessage,
    payload: reviewPayload,
    chatId: externalId,
    channel: jobData.channel,
    receivedAt: jobData.receivedAt,
    sourceMessageId: jobData.externalMessageId,
  });
  await renderExpenseReviewReplyOutcome(
    outcome,
    userId,
    messaging,
    externalId,
    opts,
    jobData.channel,
  );
}

async function handleExpenseCorrection(
  jobData: ProcessMessageJobData,
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, rawMessage, channel, externalId } = jobData;

  if (parseExpenseCategoryChoice(statePayload) !== null) {
    if (jobData.callbackData !== undefined || !opts.resolveExpenseCategoryChoice) {
      await messaging.sendMessage(externalId, expenseCopies.staleReview());
      return;
    }
    const result = await opts.resolveExpenseCategoryChoice.reply({
      userId,
      rawMessage,
      receivedAt: jobData.receivedAt,
      channel,
    });
    if (result.status === 'review')
      await presentExpenseChoiceReview(userId, result.payload, messaging, externalId, opts);
    else if (result.status === 'choose')
      await presentCurrentExpenseChoice(userId, externalId, channel, opts, messaging);
    else if (result.status === 'confirm')
      await messaging.sendMessage(externalId, expenseChoiceConfirmationCopy(result.choice));
    else if (result.status === 'invalid') {
      const choice = parseExpenseCategoryChoice(
        opts.transitionState.currentState(userId)?.statePayload,
      );
      await messaging.sendMessage(
        externalId,
        choice?.stage === 'confirm'
          ? expenseChoiceConfirmationCopy(choice)
          : choice
            ? expenseChoiceCopy(choice)
            : expenseCopies.staleReview(),
      );
    } else await messaging.sendMessage(externalId, expenseCopies.staleReview());
    return;
  }

  if (!opts.correctExpense) {
    await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
    return;
  }

  let correctionState: ExpenseCorrectionState;
  try {
    correctionState = ExpenseCorrectionState.fromPayload(statePayload);
  } catch (err) {
    opts.logger.error({
      msg: 'Missing or invalid expense correction state payload',
      endpoint: 'handleExpenseCorrection',
      code: 'INVALID_CORRECTION_PAYLOAD',
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    await opts.transitionState.execute({ userId, targetState: 'IDLE' });
    await messaging.sendMessage(externalId, await currentFallbackGuidance(opts, userId));
    return;
  }

  const outcome = await opts.correctExpense.execute({
    userId,
    rawMessage,
    state: correctionState,
    channel,
    intentMode: 'infer',
  });

  if (outcome.status === 'new_expense') {
    const queueOutcome = await opts.queuePendingExpense.execute({ userId, rawMessage, channel });
    if (queueOutcome.status === 'full') {
      await messaging.sendMessage(externalId, expenseCopies.expenseQueueFull());
    } else {
      await acknowledgeQueuedExpense(
        queueOutcome.pendingCount,
        userId,
        messaging,
        externalId,
        opts,
      );
    }
    return;
  }

  await renderExpenseReviewReplyOutcome(
    outcome,
    userId,
    messaging,
    externalId,
    opts,
    jobData.channel,
  );
}

async function acknowledgeQueuedExpense(
  pendingCount: 1 | 2,
  userId: string,
  messaging: MessagingOutputPort,
  externalId: string,
  opts: MessageWorkerDeps,
): Promise<void> {
  // Admission is already durable. Delivery failure must not invite a replay or
  // turn a successful enqueue into generic handler-failure guidance.
  try {
    const delivery = await messaging.sendMessage(
      externalId,
      expenseCopies.expenseQueued(pendingCount),
    );
    if (delivery.status === 'success') return;
  } catch {
    // Keep the accepted expense and the active review unchanged.
  }
  opts.logger.error({
    msg: 'Failed to deliver pending expense acknowledgment',
    endpoint: 'processMessageJob',
    code: 'EXPENSE_QUEUE_NOTICE_FAILED',
    userId,
  });
}

async function renderExpenseReviewReplyOutcome(
  outcome:
    | ResolveExpenseReviewReplyOutcome
    | ResolveExpenseSummaryActionOutcome
    | Awaited<ReturnType<CorrectExpenseUseCase['execute']>>,
  userId: string,
  messaging: MessagingOutputPort,
  externalId: string,
  opts: MessageWorkerDeps,
  channel: 'telegram' | 'whatsapp',
): Promise<void> {
  switch (outcome.status) {
    case 'action_handled':
    case 'handled':
      return;
    case 'expense_queued':
      await acknowledgeQueuedExpense(outcome.pendingCount, userId, messaging, externalId, opts);
      return;
    case 'review_required':
      await presentExpenseSummary(userId, outcome.payload, messaging, externalId, opts);
      return;
    case 'operation_in_progress':
      await messaging.sendMessage(externalId, expenseCopies.financialOutcomeUnknown());
      return;
    case 'payment_unresolved':
      await messaging.sendMessage(
        externalId,
        expenseCopies.paymentUnresolved(
          isExplicitReviewScope(opts.transitionState.currentState(userId), channel),
        ),
      );
      return;
    case 'expired': {
      const state = opts.transitionState.currentState(userId);
      if (isExplicitReviewScope(state, channel)) {
        await messaging.sendMessage(
          externalId,
          'Esta revisión venció. Revisá el estado actual antes de continuar.',
        );
        return;
      }
      const payload = tryNormalizeExpenseReviewPayload(state?.statePayload);
      if (state?.currentState !== 'EXPENSE_REVIEW' || payload === null) {
        await messaging.sendMessage(externalId, expenseCopies.noActiveReview());
        return;
      }
      const rebound = {
        ...payload,
        reminderSent: true,
        reviewBinding: advanceExpenseReviewBinding(payload.reviewBinding),
      };
      await opts.transitionState.execute({
        userId,
        targetState: 'EXPENSE_REVIEW',
        payload: rebound,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        expected: opts.transitionState.precondition(state, 'expired'),
      });
      await messaging.sendMessage(externalId, expenseCopies.expiredReview());
      await presentExpenseSummary(userId, rebound, messaging, externalId, opts);
      return;
    }
    case 'stale':
    case 'unbound':
    case 'invalid': {
      await messaging.sendMessage(externalId, expenseCopies.staleReview());
      const state = opts.transitionState.currentState(userId);
      const payload = tryNormalizeExpenseReviewPayload(state?.statePayload);
      // Rejecting an old control must preserve the successfully presented current controls.
      if (isExplicitReviewScope(state, channel) && payload?.reviewBinding?.presentedAt) return;
      if (state?.currentState === 'EXPENSE_REVIEW' && payload !== null) {
        await presentExpenseSummary(userId, payload, messaging, externalId, opts, true);
      }
      return;
    }
    case 'queue_full':
      await messaging.sendMessage(externalId, expenseCopies.expenseQueueFull());
      return;
    case 'new_expense':
      return;
    case 'not_interpretable':
      await messaging.sendMessage(
        externalId,
        'pendingCount' in outcome && outcome.pendingCount > 0
          ? expenseCopies.expenseQueueNonFinancialReminder(outcome.pendingCount)
          : expenseCopies.ambiguousResponse(),
      );
      return;
    case 'cycle_limit':
      await messaging.sendMessage(externalId, expenseCopies.correctionCycleLimitReached());
      return;
    case 'invalid_subcategory':
      await messaging.sendMessage(externalId, expenseCopies.invalidSubcategory(outcome));
      return;
    case 'unresolved_category':
    case 'unresolved_subcategory': {
      const current = opts.transitionState.currentState(userId);
      const original =
        current?.currentState === 'EXPENSE_REVIEW'
          ? tryNormalizeExpenseReviewPayload(current.statePayload)
          : current?.currentState === 'EXPENSE_CORRECTING'
            ? ExpenseCorrectionState.fromPayload(current.statePayload).payload
            : null;
      if (!original || !opts.resolveExpenseCategoryChoice) {
        await messaging.sendMessage(externalId, expenseCopies.staleReview());
        return;
      }
      const result = await opts.resolveExpenseCategoryChoice.start({
        userId,
        original,
        correction: outcome,
      });
      if (result.status === 'choose')
        await presentCurrentExpenseChoice(
          userId,
          externalId,
          channel,
          opts,
          messaging,
          result.choice,
        );
      else await messaging.sendMessage(externalId, expenseCopies.staleReview());
      return;
    }
    case 'high_amount_confirmation':
    case 'corrected':
      await presentExpenseSummary(userId, outcome.payload, messaging, externalId, opts);
      return;
  }
}

async function presentExpenseChoiceReview(
  userId: string,
  payload: ExpenseReviewPayload,
  messaging: MessagingOutputPort,
  externalId: string,
  opts: MessageWorkerDeps,
): Promise<void> {
  if (payload.awaitingZeroConfirmation)
    await presentZeroAmountConfirmation(userId, payload, messaging, externalId, opts);
  else await presentExpenseSummary(userId, payload, messaging, externalId, opts);
}

async function presentCurrentExpenseChoice(
  userId: string,
  externalId: string,
  channel: 'telegram' | 'whatsapp',
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
  fallbackChoice?: ExpenseCategoryChoiceState,
): Promise<void> {
  const state = opts.transitionState.currentState(userId);
  const choice =
    parseExpenseCategoryChoice(state?.statePayload) ??
    parseExpenseChoiceRecovery(state?.statePayload) ??
    fallbackChoice;
  if (!state || !choice) {
    await messaging.sendMessage(externalId, expenseChoiceCopies.unavailable);
    return;
  }
  if (channel === 'whatsapp') {
    await messaging.sendMessage(externalId, expenseChoiceCopy(choice));
    return;
  }
  const result = await opts.requestExpenseChoiceControls?.execute({
    userId,
    externalId,
    channel,
    expected: opts.transitionState.precondition(state, 'unexpired'),
    intent: 'show',
  });
  await opts.transitionState.assertExecutionIsCurrent(userId);
  if (result?.status !== 'presented')
    await messaging.sendMessage(
      externalId,
      result?.status === 'expired'
        ? expenseChoiceCopies.expired
        : result?.status === 'stale'
          ? expenseChoiceStale
          : expenseChoiceCopies.unavailable,
    );
}

function expenseChoiceCopy(choice: ExpenseCategoryChoiceState): string {
  return choice.kind === 'subcategory'
    ? expenseCopies.subcategoryChoice(choice)
    : expenseCopies.categoryChoice(choice);
}

function expenseChoiceConfirmationCopy(choice: ExpenseCategoryChoiceState): string {
  return choice.kind === 'subcategory'
    ? expenseCopies.subcategoryAddConfirmation(choice.attemptedName, choice.parentCategoryName!)
    : expenseCopies.categoryAddConfirmation(choice.attemptedName);
}

async function handleClarification(
  jobData: ProcessMessageJobData,
  statePayload: Record<string, unknown> | null,
  opts: MessageWorkerDeps,
  messaging: MessagingOutputPort,
): Promise<void> {
  const { userId, rawMessage, externalId, channel } = jobData;

  if (!opts.registerExpense) {
    await messaging.sendMessage(externalId, expenseCopies.expenseRegistrationUnavailable());
    return;
  }

  if (!statePayload) {
    opts.logger.error({
      msg: 'Missing clarification state payload',
      endpoint: 'handleClarification',
      code: 'MISSING_CLARIFICATION_PAYLOAD',
      userId,
    });
    await opts.transitionState.execute({ userId, targetState: 'IDLE' });
    await messaging.sendMessage(externalId, await currentFallbackGuidance(opts, userId));
    return;
  }

  let state: ExpenseClarificationState;
  try {
    state = ExpenseClarificationState.fromPayload(statePayload);
  } catch (err) {
    opts.logger.error({
      msg: 'Invalid clarification state payload',
      endpoint: 'handleClarification',
      code: 'INVALID_CLARIFICATION_PAYLOAD',
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    await opts.transitionState.execute({ userId, targetState: 'IDLE' });
    await messaging.sendMessage(externalId, await currentFallbackGuidance(opts, userId));
    return;
  }

  // Interruption: a new expense message cancels the current clarification flow.
  if (isNewExpenseDuringClarification(rawMessage, state.missingField)) {
    const result = await opts.registerExpense.interpret({
      userId,
      rawMessage,
      channel,
      ...(state.queueRegisteredCount === undefined
        ? {}
        : { queueRegisteredCount: state.queueRegisteredCount }),
    });
    if (result.status !== 'authorization_required') {
      await messaging.sendMessage(externalId, expenseCopies.clarificationInterrupted());
    }

    if (result.status === 'authorization_required') {
      await messaging.sendMessage(externalId, expenseCopies.saveAuthorizationFailure());
    } else if (result.status === 'needs_clarification') {
      const question =
        result.missingField === 'monto'
          ? expenseCopies.clarificationAmount()
          : expenseCopies.clarificationCurrency();
      await messaging.sendMessage(externalId, question);
    } else if (result.status === 'needs_zero_confirmation') {
      await presentZeroAmountConfirmation(userId, result.payload, messaging, externalId, opts);
    } else {
      await presentExpenseSummary(userId, result.payload, messaging, externalId, opts);
    }
    return;
  }

  // Invalid answer: reformulate the question with concrete options.
  if (isIdkVariant(rawMessage)) {
    if (state.missingField === 'moneda') {
      const defaultCurrency = opts.userProfilePort
        ? await opts.userProfilePort.getDefaultCurrency(userId)
        : null;
      const recentCurrencies = opts.expenseRecordRepo
        ? await opts.expenseRecordRepo.findRecentCurrenciesByUserId(userId, 5)
        : [];
      const options = buildCurrencyOptions(defaultCurrency, recentCurrencies).map(
        formatCurrencyOption,
      );
      await messaging.sendMessage(externalId, expenseCopies.clarificationReformulation(options));
      return;
    }

    await messaging.sendMessage(externalId, expenseCopies.clarificationAmount());
    return;
  }

  const result = await opts.completeExpenseClarification.execute({
    userId,
    rawReply: rawMessage,
    channel,
    statePayload,
  });

  if (result.status === 'authorization_required') {
    await messaging.sendMessage(externalId, expenseCopies.saveAuthorizationFailure());
  } else if (result.status === 'needs_clarification') {
    const question =
      result.missingField === 'monto'
        ? expenseCopies.clarificationAmount()
        : expenseCopies.clarificationCurrency();
    await messaging.sendMessage(externalId, question);
  } else if (result.status === 'needs_zero_confirmation') {
    await presentZeroAmountConfirmation(userId, result.payload, messaging, externalId, opts);
  } else {
    await presentExpenseSummary(userId, result.payload, messaging, externalId, opts);
  }
}

function semanticExpenseGuidance(
  conversationState: ConversationState,
  reason:
    | Parameters<typeof expenseCopies.semanticExpenseGuidance>[0]
    | 'ambiguous_reference'
    | 'not_found'
    | 'stale_context',
): MessageBlocks {
  if (conversationState.currentState === 'ONBOARDING_FILE') {
    if (reason === 'ambiguous_reference')
      return { action: onboardingCopies.ambiguousFileReference() };
    if (reason === 'stale_context') return { action: onboardingCopies.staleFileReference() };
    return { action: onboardingCopies.fileReferenceNotFound() };
  }
  if (conversationState.currentState === 'ONBOARDING_SHEET') {
    if (reason === 'ambiguous_reference')
      return { action: onboardingCopies.ambiguousSheetReference() };
    if (reason === 'stale_context') return { action: onboardingCopies.staleSheetReference() };
    return { action: onboardingCopies.sheetReferenceNotFound() };
  }
  if (
    conversationState.currentState.startsWith('ONBOARDING_') ||
    conversationState.currentState.startsWith('SETTINGS_')
  ) {
    return expenseGuidanceBlocks.fallback();
  }
  if (conversationState.currentState === 'EXPENSE_CORRECTING')
    return expenseGuidanceBlocks.correction();
  if (conversationState.currentState === 'EXPENSE_SAVING_RETRY')
    return expenseGuidanceBlocks.retryChoice();
  const expenseReason =
    reason === 'ambiguous_reference' || reason === 'not_found' ? 'unsupported_action' : reason;
  if (conversationState.currentState === 'EXPENSE_CLARIFYING') {
    try {
      const state = ExpenseClarificationState.fromPayload(conversationState.statePayload);
      return state.missingField === 'monto'
        ? expenseGuidanceBlocks.clarificationAmount()
        : expenseGuidanceBlocks.clarificationCurrency();
    } catch {
      return { action: expenseCopies.semanticExpenseGuidance(expenseReason) };
    }
  }
  if (conversationState.currentState === 'EXPENSE_REVIEW') {
    return reason === 'router_failure'
      ? expenseGuidanceBlocks.interpretationUnavailableReview()
      : expenseGuidanceBlocks.ambiguousReview();
  }
  return { action: expenseCopies.semanticExpenseGuidance(expenseReason) };
}

async function currentSemanticGuidance(
  opts: MessageWorkerDeps,
  userId: string,
  channel: 'telegram' | 'whatsapp',
  reason: Parameters<typeof semanticExpenseGuidance>[1],
  control = false,
): Promise<string> {
  const state = await readRecoveryState(() => opts.getConversationState.execute({ userId }));
  const context = resolveRecoveryContext(state);
  if (isExpenseChoiceScope(state, channel)) {
    const choice = parseExpenseCategoryChoice(state?.statePayload);
    return choice && reason !== 'router_failure'
      ? expenseChoiceCopies.invalidReference(
          choice,
          opts.observeSemanticRouting.canOfferExpenseChoiceSelection?.(userId, choice.kind) ===
            true,
        )
      : expenseChoiceGuidance;
  }
  if (context === 'unknown') return expenseCopies.fallbackError(context);
  if (
    context === 'cancellable' &&
    isExplicitReviewScope(state, channel) &&
    tryNormalizeExpenseReviewPayload(state?.statePayload)?.paymentMethodSelection?.status ===
      'unresolved'
  )
    return expenseCopies.paymentUnresolved(true);
  if (context === 'cancellable' && isExplicitReviewScope(state, channel))
    return (
      (reason === 'router_failure'
        ? 'No pude interpretar este mensaje. El gasto en revisión no cambió y este mensaje no se agregó a la cola. Volvé a enviarlo.\n\n'
        : reason === 'dispatch_failed'
          ? 'No pude completar la corrección. Revisá el gasto actual antes de volver a intentarlo.\n\n'
          : '') + reviewControlsGuidance
    );
  const message =
    state && !control
      ? semanticExpenseGuidance(state, reason)
      : { action: expenseCopies.semanticControlGuidance('stale_context') };
  return recoveryGuidance(message, context);
}

async function currentFallbackGuidance(opts: MessageWorkerDeps, userId: string): Promise<string> {
  const state = await readRecoveryState(() => opts.getConversationState.execute({ userId }));
  return expenseCopies.fallbackError(resolveRecoveryContext(state));
}
