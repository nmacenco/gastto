import { DispatchSettingsInteraction } from '../application/use-cases/spreadsheet/DispatchSettingsInteraction';
import { describeSettingsCandidate } from '../application/services/settings-screen';
import { RequestSettingsControls } from '../application/use-cases/spreadsheet/RequestSettingsControls';
import { EnterSpreadsheetSettings } from '../application/use-cases/spreadsheet/EnterSpreadsheetSettings';
import { ValidateConversationSnapshot } from '../application/services/semantic-router/ValidateConversationSnapshot';
import { TelegramSettingsActionPresenter } from '../infrastructure/adapters/telegram/TelegramSettingsActionPresenter';
// LAYER: Bootstrap
// Creates BullMQ workers and auto-registers the Telegram webhook on startup.

import { Queue } from 'bullmq';
import type { FastifyInstance } from 'fastify';

import type { Env } from '../config/env.schema';
import type { Dependencies } from './types';
import { TelegramWebhookConfigurator } from '../infrastructure/adapters/telegram/TelegramWebhookConfigurator';
import { HandleExpiredSessions } from '../application/use-cases/conversation/HandleExpiredSessions';
import { createIncomingMessageWorker } from '../interfaces/workers/incomingMessage.worker';
import { createMessageWorker } from '../interfaces/workers/message.worker';
import { createSessionTimeoutWorker } from '../interfaces/workers/sessionTimeout.worker';
import { createOAuthReminderWorker } from '../interfaces/workers/oauthReminder.worker';
import { ClassifyFreeTextExpenseIntent } from '../application/use-cases/conversation/ClassifyFreeTextExpenseIntent';
import { GetSpreadsheetSettings } from '../application/use-cases/spreadsheet/GetSpreadsheetSettings';
import { CancelConversationFlow } from '../application/use-cases/conversation/CancelConversationFlow';
import { NotifyMessageProcessingContention } from '../application/use-cases/conversation/NotifyMessageProcessingContention';
import { registerBullMqErrorListener } from '../interfaces/workers/bullMqRuntime';
import { AccountDeletionService } from '../application/services/AccountDeletionService';
import { RevokeAccountCredentials } from '../application/use-cases/user/RevokeAccountCredentials';
import { AccountOperationalCleanup } from '../infrastructure/redis/AccountOperationalCleanup';
import { createAccountDeletionWorker } from '../interfaces/workers/accountDeletion.worker';
import type { RedisRestoreGuard } from '../infrastructure/redis/RedisRestoreGuard';

interface CloseableBullMqResource {
  close(): Promise<void>;
}

async function closeBullMqResources(
  workers: CloseableBullMqResource[],
  queues: CloseableBullMqResource[],
): Promise<void> {
  const workerResults = await Promise.allSettled(workers.map((worker) => worker.close()));
  const queueResults = await Promise.allSettled(queues.map((queue) => queue.close()));
  const failure = [...workerResults, ...queueResults].find(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );

  if (failure) {
    throw failure.reason;
  }
}

/**
 * Starts all background workers and auto-registers the Telegram webhook.
 *
 * Does nothing when Telegram is not configured. The OAuth reminder worker
 * is only started when the Google OAuth feature bundle is present.
 */
export async function registerWorkers(
  app: FastifyInstance,
  deps: Dependencies,
  env: Env,
  restoreGuard?: RedisRestoreGuard,
): Promise<void> {
  const workers: CloseableBullMqResource[] = [];
  const queues: CloseableBullMqResource[] = [
    deps.incomingMessageQueue,
    deps.messageQueue,
    deps.reminderQueue,
  ];
  let resourcesClosed = false;

  app.addHook('onClose', async () => {
    if (resourcesClosed) {
      return;
    }
    resourcesClosed = true;
    await closeBullMqResources(workers, queues);
  });

  let deletionQueue: Queue<{ userId: string }> | undefined;
  if (deps.accountDeletionRepo) {
    deletionQueue = new Queue<{ userId: string }>('account-deletion', {
      connection: deps.redis,
      defaultJobOptions: {
        attempts: 20,
        backoff: { type: 'exponential', delay: 5_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    });
    queues.push(deletionQueue);
    const oauth = deps.googleOAuth?.adapter ?? {
      revokeToken: () => Promise.resolve('not_confirmed' as const),
    };
    const service = new AccountDeletionService(
      deps.accountDeletionRepo,
      new RevokeAccountCredentials(deps.accountDeletionRepo, deps.tokenEncryption, oauth),
      new AccountOperationalCleanup(
        deps.redis,
        deps.incomingMessageQueue,
        deps.messageQueue,
        deps.reminderQueue,
      ),
      deps.userProcessingLock,
      deps.telegram?.adapter ?? {
        sendMessage: () =>
          Promise.resolve({ status: 'failure' as const, errorCode: 'UNAVAILABLE' }),
      },
      restoreGuard ?? {
        recordCleanup: () => Promise.reject(new Error('REDIS_RESTORE_GUARD_REQUIRED')),
      },
    );
    const worker = createAccountDeletionWorker({
      redis: deps.redis,
      service,
      logger: deps.rootLogger,
      ...(restoreGuard ? { restoreGuard } : {}),
    });
    workers.push(worker);
    const enqueuePending = async () => {
      for (const userId of await deps.accountDeletionRepo!.listPending()) {
        await deletionQueue!.add(
          'delete',
          { userId },
          {
            jobId: `${userId}-${Math.floor(Date.now() / 60_000)}`,
          },
        );
      }
    };
    const logRecoveryError = (error: unknown) => {
      deps.rootLogger.error({
        msg: 'Account deletion recovery scan failed',
        endpoint: 'account-deletion',
        code: 'ACCOUNT_DELETION_RECOVERY_FAILED',
        errorType: error instanceof Error ? error.constructor.name : 'unknown',
      });
    };
    try {
      await enqueuePending();
    } catch (error) {
      logRecoveryError(error);
    }
    const recoveryTimer = setInterval(() => {
      void enqueuePending().catch(logRecoveryError);
    }, 60_000);
    recoveryTimer.unref();
    app.addHook('onClose', () => {
      clearInterval(recoveryTimer);
    });
  }

  if (deps.startReplayGuard) {
    const guard = deps.startReplayGuard;
    const pruneExpired = async () => {
      try {
        await guard.pruneExpired();
      } catch (error) {
        deps.rootLogger.error({
          msg: 'Expired account start replay receipts could not be removed',
          endpoint: 'account-start-replay',
          code: 'ACCOUNT_START_REPLAY_PRUNE_FAILED',
          errorType: error instanceof Error ? error.constructor.name : 'unknown',
        });
      }
    };
    await pruneExpired();
    const replayCleanupTimer = setInterval(() => void pruneExpired(), 60 * 60_000);
    replayCleanupTimer.unref();
    app.addHook('onClose', () => clearInterval(replayCleanupTimer));
  }

  if (deps.telegram === null) {
    return;
  }

  const { adapter: telegramAdapter, routeIncomingMessage } = deps.telegram;

  // Thin FIFO worker (ADR-011): guarantees per-user message ordering
  const incomingMessageWorker = createIncomingMessageWorker({
    redis: deps.redis,
    routeIncomingMessage,
    logger: deps.rootLogger,
    ...(restoreGuard ? { restoreGuard } : {}),
  });
  workers.push(incomingMessageWorker);
  app.log.info(
    `Started incoming-message worker (concurrency: ${incomingMessageWorker.opts.concurrency})`,
  );

  // Thick worker (ADR-005): FSM → NLP → user response
  const messagingAdapters = {
    telegram: telegramAdapter,
    // TODO: replace with real WhatsApp adapter when implemented
    whatsapp: telegramAdapter,
  };
  const requestSettingsControls = new RequestSettingsControls({
    users: deps.userRepo,
    configurations: deps.spreadsheetConfigRepo,
    validator: new ValidateConversationSnapshot(deps.conversationRepo, (userId) =>
      deps.transitionState.isExecutionCurrent(userId),
    ),
    describeCandidate: describeSettingsCandidate,
    transition: deps.transitionState,
    presenter: new TelegramSettingsActionPresenter(telegramAdapter),
    menuOptions: (config) => [
      { position: 1, label: 'Estado de conexión' },
      ...(config?.provider === 'google' && deps.googleOAuth?.startSettingsReauthorization
        ? [{ position: 2, label: 'Volver a autorizar Google' }]
        : []),
      ...(config?.provider === 'google' && deps.googleOAuth?.settingsDestinationFlow
        ? [
            { position: 3, label: 'Cambiar planilla' },
            { position: 4, label: 'Cambiar hoja' },
          ]
        : []),
      ...(deps.settingsVocabularyFlow
        ? [
            { position: 5, label: 'Categorías y subcategorías' },
            { position: 6, label: 'Medios de pago' },
          ]
        : []),
      ...(deps.accessRequests && deps.requestAccess && env.ACCESS_APPROVAL_ENABLED
        ? [{ position: 7, label: 'Cambiar cuenta de Google' }]
        : []),
      {
        position: 8,
        label:
          env.NODE_ENV !== 'production' || env.ACCOUNT_DELETION_ENABLED === 'true'
            ? 'Eliminar cuenta'
            : 'Eliminar cuenta (no disponible)',
      },
    ],
    ...(env.ACCESS_APPROVAL_ENABLED ? { accessRequests: deps.accessRequests } : {}),
    ...(deps.accountDeletionRepo ? { deletionGate: deps.accountDeletionRepo } : {}),
  });
  const messageWorker = createMessageWorker({
    requestSettingsControls,
    dispatchSettingsInteraction: new DispatchSettingsInteraction(
      requestSettingsControls,
      deps.googleOAuth?.settingsDestinationFlow ?? null,
    ),
    enterSpreadsheetSettings: new EnterSpreadsheetSettings(
      requestSettingsControls,
      deps.transitionState,
    ),
    accountDeletionEnabled:
      env.NODE_ENV !== 'production' || env.ACCOUNT_DELETION_ENABLED === 'true',
    ...(restoreGuard ? { restoreGuard } : {}),
    ...(deps.accountDeletionRepo ? { accountDeletionGate: deps.accountDeletionRepo } : {}),
    ...(deps.accountDeletionRepo && deletionQueue
      ? {
          accountDeletion: {
            confirm: (input) => deps.accountDeletionRepo!.confirm(input),
            queue: deletionQueue,
          },
        }
      : {}),
    redis: deps.redis,
    logger: deps.rootLogger,
    userProcessingLock: deps.userProcessingLock,
    registerExpense: deps.registerExpense,
    queuePendingExpense: deps.queuePendingExpense,
    classifyFreeTextExpenseIntent: new ClassifyFreeTextExpenseIntent(),
    deterministicRoutingPolicy: deps.deterministicRoutingPolicy,
    observeSemanticRouting: deps.observeSemanticRouting,
    getContextualHelp: deps.getContextualHelp,
    listExpenseCategories: deps.listExpenseCategories,
    getCurrentSpreadsheetDestination: deps.getCurrentSpreadsheetDestination,
    requestExpenseReviewControls: deps.requestExpenseReviewControls,
    dispatchExpenseSemanticAction: deps.dispatchExpenseSemanticAction,
    dispatchControlSemanticAction: deps.dispatchControlSemanticAction,
    dispatchOptionSelection: deps.dispatchOptionSelection ?? null,
    completeExpenseClarification: deps.completeExpenseClarification,
    sendGuidance: deps.telegram.sendExpenseGuidance,
    correctExpense: deps.correctExpense,
    resolveExpenseCategoryChoice: deps.resolveExpenseCategoryChoice ?? null,
    requestExpenseChoiceControls: deps.requestExpenseChoiceControls ?? null,
    dispatchExpenseChoiceSelection: deps.dispatchExpenseChoiceSelection ?? null,
    generateExpenseSummary: deps.generateExpenseSummary,
    resolveExpenseSummaryAction: deps.resolveExpenseSummaryAction,
    cancelExpenseRegistration: deps.cancelExpenseRegistration,
    cancelConversationFlow: new CancelConversationFlow({
      transitionState: deps.transitionState,
      spreadsheetConfigRepository: deps.spreadsheetConfigRepo,
      mappingCorrectionStateRepository: deps.mappingCorrectionStateRepository,
      cancelCloudConnection: deps.googleOAuth?.cancelCloudConnection ?? null,
      settingsOAuthCleanup: deps.googleOAuth?.settingsOAuthCleanup ?? null,
      ...(deps.googleOAuth?.candidateTokens
        ? { candidateTokens: deps.googleOAuth.candidateTokens }
        : {}),
      logger: deps.rootLogger,
    }),
    spreadsheetConfigRepository: deps.spreadsheetConfigRepo,
    resolveExpenseReviewReply: deps.resolveExpenseReviewReply,
    undoLastExpense: deps.undoLastExpense,
    presentUndoConfirmation: deps.presentUndoConfirmation,
    financialControls: deps.financialControlPresenter ?? null,
    retryExpenseSave: deps.retryExpenseSave,
    getConversationState: deps.getConversationState,
    transitionState: deps.transitionState,
    getSpreadsheetSettings: new GetSpreadsheetSettings(deps.tokenRepo, deps.spreadsheetConfigRepo),
    startSettingsReauthorization: deps.googleOAuth?.startSettingsReauthorization ?? null,
    settingsOAuthCleanup: deps.googleOAuth?.settingsOAuthCleanup ?? null,
    settingsDestinationFlow: deps.googleOAuth?.settingsDestinationFlow ?? null,
    settingsVocabularyFlow: deps.settingsVocabularyFlow ?? null,
    resolveExpensePaymentMethod: deps.resolveExpensePaymentMethod ?? null,
    recoverCorruptedState: deps.recoverCorruptedState,
    userRepo: deps.userRepo,
    accessRequests: deps.accessRequests,
    requestAccess: deps.requestAccess,
    oauthAdmission: deps.oauthAccessTokenService,
    operatorMail: deps.operatorMail,
    messagingAdapters,
    notifyMessageProcessingContention: new NotifyMessageProcessingContention(
      messagingAdapters,
      deps.rootLogger,
    ),
    expenseSummaryPresenterFactory: deps.expenseSummaryPresenterFactory,
    mappingCorrectionStateRepository: deps.mappingCorrectionStateRepository,
    initiateCloudConnection: deps.googleOAuth?.initiateCloudConnection ?? null,
    cancelCloudConnection: deps.googleOAuth?.cancelCloudConnection ?? null,
    handleSpreadsheetFileSelection: deps.googleOAuth?.handleSpreadsheetFileSelection ?? null,
    handleSheetSelection: deps.googleOAuth?.handleSheetSelection ?? null,
    presentOnboardingControls: deps.googleOAuth?.onboardingControls,
    validateSpreadsheetAccess: deps.googleOAuth?.validateSpreadsheetAccess ?? null,
    startSpreadsheetReconfiguration: deps.googleOAuth?.startSpreadsheetReconfiguration ?? null,
    inferColumnMapping: deps.googleOAuth?.inferColumnMapping ?? null,
    confirmColumnMapping: deps.googleOAuth?.confirmColumnMapping ?? null,
    correctColumnMapping: deps.googleOAuth?.correctColumnMapping ?? null,
    detectCategories: deps.googleOAuth?.detectCategories ?? null,
    confirmCategories: deps.googleOAuth?.confirmCategories ?? null,
    modifyCategoryVocabulary: deps.googleOAuth?.modifyCategoryVocabulary ?? null,
  });
  workers.push(messageWorker);
  app.log.info(`Started process-message worker (concurrency: ${messageWorker.opts.concurrency})`);

  // Auto-register Telegram webhook on startup so Telegram knows where to deliver updates.
  // Skip for localhost since Telegram servers cannot reach local addresses.
  const isLocalhost = /^(https?:\/\/)?(localhost|127\.0\.0\.1)/i.test(env.WEBHOOK_BASE_URL);
  if (!isLocalhost) {
    try {
      const webhookUrl = `${env.WEBHOOK_BASE_URL.replace(/\/$/, '')}/webhook/telegram`;
      const configurator = new TelegramWebhookConfigurator(env.TELEGRAM_BOT_TOKEN);
      await configurator.setWebhook(webhookUrl, env.TELEGRAM_WEBHOOK_SECRET);
      app.log.info(`Telegram webhook registered: ${webhookUrl}`);
    } catch (err) {
      app.log.error({ msg: 'Failed to register Telegram webhook', error: err });
    }
  } else {
    app.log.warn('WEBHOOK_BASE_URL is localhost — Telegram webhook auto-registration skipped');
  }

  if (deps.googleOAuth !== null) {
    const oauthReminderWorker = createOAuthReminderWorker({
      ...(restoreGuard ? { restoreGuard } : {}),
      redis: deps.redis,
      logger: deps.rootLogger,
      userRepo: deps.userRepo,
      sendOAuthReminder: deps.googleOAuth.sendOAuthReminder,
      redirectUri: env.GOOGLE_REDIRECT_URI,
    });
    workers.push(oauthReminderWorker);
    app.log.info(
      `Started oauth-reminder worker (concurrency: ${oauthReminderWorker.opts.concurrency})`,
    );
  }

  // Session timeout worker — periodic job that transitions expired states to IDLE
  try {
    const sessionTimeoutQueue = new Queue('session-timeout', {
      connection: deps.redis,
    });
    registerBullMqErrorListener(sessionTimeoutQueue, {
      logger: deps.rootLogger,
      queue: 'session-timeout',
      resourceKind: 'queue',
    });
    queues.push(sessionTimeoutQueue);
    await sessionTimeoutQueue.add('session-timeout', {}, { repeat: { every: 120_000 } });

    const handleExpiredSessions = new HandleExpiredSessions(
      deps.conversationRepo,
      deps.userRepo,
      deps.transitionState,
      telegramAdapter,
      deps.expenseSummaryPresenterFactory,
      env.EXPENSE_REVIEW_REMINDER_TIMEOUT_MINUTES,
      deps.rootLogger,
      deps.expenseQueueRepo,
      deps.advancePendingExpense,
      deps.userProcessingLock,
      deps.generateExpenseSummary,
      deps.googleOAuth?.settingsOAuthCleanup,
      deps.googleOAuth?.candidateTokens,
      deps.accountDeletionRepo ?? undefined,
      deps.accountExternalWorkFence,
    );

    const sessionTimeoutWorker = createSessionTimeoutWorker({
      ...(restoreGuard ? { restoreGuard } : {}),
      redis: deps.redis,
      handleExpiredSessions,
      logger: deps.rootLogger,
    });
    workers.push(sessionTimeoutWorker);
    app.log.info('Started session-timeout worker (repeat every 60s)');
  } catch (err) {
    app.log.error({ msg: 'Failed to start session-timeout worker', error: err });
  }
}
