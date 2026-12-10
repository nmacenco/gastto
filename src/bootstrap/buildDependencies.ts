import { RequestExpenseChoiceControls } from '../application/use-cases/expense/RequestExpenseChoiceControls';
import { DispatchExpenseChoiceSelection } from '../application/use-cases/expense/DispatchExpenseChoiceSelection';
import { TelegramExpenseChoicePresenter } from '../infrastructure/adapters/telegram/TelegramExpenseChoicePresenter';
import { RequestExpenseReviewControls } from '../application/use-cases/expense/RequestExpenseReviewControls';
import { GetContextualHelp } from '../application/use-cases/conversation/GetContextualHelp';
import { GetSpreadsheetSettings } from '../application/use-cases/spreadsheet/GetSpreadsheetSettings';
// LAYER: Bootstrap
// Wires repositories, use cases, queues and optional feature bundles.

import { Queue } from 'bullmq';

import type { Env } from '../config/env.schema';
import type { Dependencies, DrizzleDatabase, GoogleOAuthFeature, TelegramFeature } from './types';

// Infrastructure
import { DrizzleUserRepository } from '../infrastructure/db/repositories/DrizzleUserRepository';
import { DrizzleUserProfileRepository } from '../infrastructure/db/repositories/DrizzleUserProfileRepository';
import { DrizzleConversationStateRepository } from '../infrastructure/db/repositories/DrizzleConversationStateRepository';
import { DrizzleOperationLogRepository } from '../infrastructure/db/repositories/DrizzleOperationLogRepository';
import { DrizzleOAuthTokenRepository } from '../infrastructure/db/repositories/DrizzleOAuthTokenRepository';
import { DrizzleAccountExternalWorkFence } from '../infrastructure/db/repositories/DrizzleAccountExternalWorkFence';
import { DrizzleStartReplayGuard } from '../infrastructure/db/repositories/DrizzleStartReplayGuard';
import { DrizzleAccessRequestRepository } from '../infrastructure/db/repositories/DrizzleAccessRequestRepository';
import { DrizzleCandidateOAuthTokenRepository } from '../infrastructure/db/repositories/DrizzleCandidateOAuthTokenRepository';
import { RequestAccess } from '../application/use-cases/user/RequestAccess';
import { CandidateOAuthTokenService } from '../application/services/CandidateOAuthTokenService';
import { GmailOperatorMailAdapter } from '../infrastructure/adapters/gmail/GmailOperatorMailAdapter';
import { DrizzleSettingsCredentialCommit } from '../infrastructure/db/repositories/DrizzleSettingsCredentialCommit';
import { DrizzleSettingsConfigurationActivation } from '../infrastructure/db/repositories/DrizzleSettingsConfigurationActivation';
import { DrizzleSpreadsheetConfigRepository } from '../infrastructure/db/repositories/DrizzleSpreadsheetConfigRepository';
import { DrizzleColumnMappingRepository } from '../infrastructure/db/repositories/DrizzleColumnMappingRepository';
import { DrizzleCategoryVocabularyRepository } from '../infrastructure/db/repositories/DrizzleCategoryVocabularyRepository';
import { DrizzlePaymentMethodCatalogRepository } from '../infrastructure/db/repositories/DrizzlePaymentMethodCatalogRepository';
import { DrizzleExpensePaymentResolutionCommit } from '../infrastructure/db/repositories/DrizzleExpensePaymentResolutionCommit';
import { DrizzleExpenseCategoryChoiceCommit } from '../infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit';
import { DrizzleSettingsVocabularyCommit } from '../infrastructure/db/repositories/DrizzleSettingsVocabularyCommit';
import { DrizzleCategoryKeywordVocabularyRepository } from '../infrastructure/db/repositories/DrizzleCategoryKeywordVocabularyRepository';
import { DrizzleUserCategoryRepository } from '../infrastructure/db/repositories/DrizzleUserCategoryRepository';
import { DrizzleExpenseRecordRepository } from '../infrastructure/db/repositories/DrizzleExpenseRecordRepository';
import { DrizzleExpenseQueueRepository } from '../infrastructure/db/repositories/DrizzleExpenseQueueRepository';
import { TelegramMessengerAdapter } from '../infrastructure/adapters/telegram/TelegramMessengerAdapter';
import { CategoryFallbackMapper } from '../infrastructure/adapters/category/CategoryFallbackMapper';
import { SubcategoryFallbackMatcher } from '../infrastructure/adapters/category/SubcategoryFallbackMatcher';
import { GoogleDriveOAuthAdapter } from '../infrastructure/adapters/oauth';
import { GoogleDriveFileDiscoveryAdapter } from '../infrastructure/adapters/drive/GoogleDriveFileDiscoveryAdapter';
import { GoogleSheetsAdapterFactory } from '../infrastructure/adapters/sheets/GoogleSheetsAdapterFactory';
import { SpreadsheetAccessAdapterFactory } from '../infrastructure/adapters/sheets/SpreadsheetAccessAdapterFactory';
import { GoogleSheetsAdapter } from '../infrastructure/adapters/sheets/GoogleSheetsAdapter';
import { SpreadsheetCategoryReaderFactory } from '../infrastructure/adapters/sheets/SpreadsheetCategoryReaderFactory';
import { SpreadsheetCategoryHierarchyReaderFactory } from '../infrastructure/adapters/sheets/SpreadsheetCategoryHierarchyReaderFactory';
import { RegexCategoryModificationParser } from '../infrastructure/adapters/RegexCategoryModificationParser';
import { SettingsVocabularyFlow } from '../application/use-cases/spreadsheet/SettingsVocabularyFlow';
import { RuleBasedColumnInferenceAdapter } from '../infrastructure/adapters/sheets/RuleBasedColumnInferenceAdapter';
import { RuleBasedHeaderDetectionAdapter } from '../infrastructure/adapters/sheets/RuleBasedHeaderDetectionAdapter';
import { LLMHeaderDetectionAdapter } from '../infrastructure/adapters/sheets/LLMHeaderDetectionAdapter';
import { LLMColumnInferenceAdapter } from '../infrastructure/adapters/sheets/LLMColumnInferenceAdapter';
import { OpenAIAdapter } from '../infrastructure/adapters/llm/OpenAIAdapter';
import { ClaudeAdapter } from '../infrastructure/adapters/llm/ClaudeAdapter';
import { NvidiaAdapter } from '../infrastructure/adapters/llm/NvidiaAdapter';
import { GroqAdapter } from '../infrastructure/adapters/llm/GroqAdapter';
import {
  ExtractionFallbackLLMPort,
  type ExtractionProvider,
} from '../infrastructure/adapters/llm/ExtractionFallbackLLMPort';
import { resolvePrimaryLLM, configuredLLMKeys } from './llm-provider';
import { createConfiguredSemanticRouter } from '../infrastructure/adapters/llm/createConfiguredSemanticRouter';
import type { LLMProviderConfiguration } from '../infrastructure/adapters/llm/provider-models';
import { Sha256SemanticRoutingPolicy } from '../application/services/semantic-router/runtime-policy';
import { CurrentDeterministicRoutingPolicy } from '../application/services/semantic-router/deterministic-routing';
import { ProjectSemanticRouterInput } from '../application/services/semantic-router/ProjectSemanticRouterInput';
import { ValidateConversationSnapshot } from '../application/services/semantic-router/ValidateConversationSnapshot';
import { ObserveSemanticRouting } from '../application/services/semantic-router/ObserveSemanticRouting';
import { PinoSemanticRoutingTelemetry } from '../infrastructure/observability/PinoSemanticRoutingTelemetry';
import { RuleBasedColumnMappingCorrectionParser } from '../application/services/ColumnMappingCorrectionParser';
import {
  OAuthAccessTokenService,
  type OAuthAccessTokenProvider,
} from '../application/services/OAuthAccessTokenService';
import { TokenEncryptionAdapter } from '../infrastructure/security/TokenEncryptionAdapter';
import { RedisMappingCorrectionStateRepository } from '../infrastructure/redis/RedisMappingCorrectionStateRepository';
import { RedisProcessedMessageRepository } from '../infrastructure/redis/RedisProcessedMessageRepository';
import { RedisUserProcessingLock } from '../infrastructure/redis/RedisUserProcessingLock';

// Application
import { RegisterExpenseUseCase } from '../application/use-cases/expense/RegisterExpense';
import { ResolveExpensePaymentMethod } from '../application/use-cases/expense/ResolveExpensePaymentMethod';
import { ResolveExpenseCategoryChoice } from '../application/use-cases/expense/ResolveExpenseCategoryChoice';
import { ListExpenseCategories } from '../application/use-cases/expense/ListExpenseCategories';
import { GetCurrentSpreadsheetDestination } from '../application/use-cases/conversation/GetCurrentSpreadsheetDestination';
import { DispatchExpenseSemanticAction } from '../application/use-cases/expense/DispatchExpenseSemanticAction';
import { DispatchControlSemanticAction } from '../application/use-cases/expense/DispatchControlSemanticAction';
import { PresentUndoConfirmation } from '../application/use-cases/expense/PresentUndoConfirmation';
import { CompleteExpenseClarification } from '../application/use-cases/expense/CompleteExpenseClarification';
import { CorrectExpenseUseCase } from '../application/use-cases/expense/CorrectExpenseUseCase';
import { GenerateExpenseSummaryUseCase } from '../application/use-cases/expense/GenerateExpenseSummaryUseCase';
import { ResolveExpenseSummaryActionUseCase } from '../application/use-cases/expense/ResolveExpenseSummaryActionUseCase';
import { CancelExpenseRegistrationUseCase } from '../application/use-cases/expense/CancelExpenseRegistrationUseCase';
import { ResolveExpenseReviewReplyUseCase } from '../application/use-cases/expense/ResolveExpenseReviewReplyUseCase';
import { UndoLastExpenseUseCase } from '../application/use-cases/expense/UndoLastExpense';
import { RetryExpenseSaveUseCase } from '../application/use-cases/expense/RetryExpenseSaveUseCase';
import { QueuePendingExpense } from '../application/use-cases/expense/QueuePendingExpense';
import { AdvancePendingExpense } from '../application/use-cases/expense/AdvancePendingExpense';
import { ClassifyExpenseCategory } from '../application/use-cases/expense/ClassifyExpenseCategory';
import { TelegramFinancialControlPresenter } from '../infrastructure/adapters/telegram/TelegramFinancialControlPresenter';
import { TelegramExpenseSummaryPresenter } from '../infrastructure/adapters/telegram/TelegramExpenseSummaryPresenter';
import { ResolveUserIdentityUseCase } from '../application/use-cases/user/ResolveUserIdentity';
import { InitiateCloudConnection } from '../application/use-cases/spreadsheet/InitiateCloudConnection';
import { HandleOAuthCallback } from '../application/use-cases/spreadsheet/HandleOAuthCallback';
import { SendOAuthReminder } from '../application/use-cases/spreadsheet/SendOAuthReminder';
import { StartSettingsReauthorization } from '../application/use-cases/spreadsheet/StartSettingsReauthorization';
import { SettingsOAuthCleanup } from '../application/use-cases/spreadsheet/SettingsOAuthCleanup';
import { SettingsDestinationFlow } from '../application/use-cases/spreadsheet/SettingsDestinationFlow';
import { CancelCloudConnection } from '../application/use-cases/spreadsheet/CancelCloudConnection';
import { HandleSpreadsheetFileSelection } from '../application/use-cases/spreadsheet/HandleSpreadsheetFileSelection';
import { DispatchOptionSelection } from '../application/use-cases/spreadsheet/DispatchOptionSelection';
import { ResolveOptionReference } from '../application/services/semantic-router/ResolveOptionReference';
import { HandleSheetSelection } from '../application/use-cases/spreadsheet/HandleSheetSelection';
import { ValidateSpreadsheetAccess } from '../application/use-cases/spreadsheet/ValidateSpreadsheetAccess';
import { StartSpreadsheetReconfigurationUseCase } from '../application/use-cases/spreadsheet/StartSpreadsheetReconfigurationUseCase';
import { InferColumnMapping } from '../application/use-cases/spreadsheet/InferColumnMapping';
import { ConfirmColumnMapping } from '../application/use-cases/spreadsheet/ConfirmColumnMapping';
import { CorrectColumnMapping } from '../application/use-cases/spreadsheet/CorrectColumnMapping';
import { DetectCategories } from '../application/use-cases/spreadsheet/DetectCategories';
import { DetectPaymentMethods } from '../application/use-cases/spreadsheet/DetectPaymentMethods';
import { DrizzleOnboardingVocabularyCommit } from '../infrastructure/db/repositories/DrizzleOnboardingVocabularyCommit';
import { ConfirmCategories } from '../application/use-cases/spreadsheet/ConfirmCategories';
import { ModifyCategoryVocabulary } from '../application/use-cases/spreadsheet/ModifyCategoryVocabulary';
import { HandleStartCommand } from '../application/use-cases/conversation/HandleStartCommand';
import { HandleUnsupportedMessage } from '../application/use-cases/conversation/HandleUnsupportedMessage';
import { ClassifyFreeTextExpenseIntent } from '../application/use-cases/conversation/ClassifyFreeTextExpenseIntent';
import { SendExpenseGuidance } from '../application/use-cases/conversation/SendExpenseGuidance';
import { SendImmediateAcknowledgement } from '../application/use-cases/conversation/SendImmediateAcknowledgement';
import { RouteIncomingMessage } from '../application/use-cases/conversation/RouteIncomingMessage';
import { TransitionConversationState } from '../application/use-cases/conversation/TransitionConversationState';
import { RecoverCorruptedState } from '../application/use-cases/conversation/RecoverCorruptedState';
import { GetConversationState } from '../application/use-cases/conversation/GetConversationState';

import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { ProcessMessageJobData } from '../application/ports/ProcessMessageJob';
import type { IncomingMessageJobData } from '../application/ports/IncomingMessageJob';
import type { LLMPort } from '../domain/ports/services';
import type { MessagingOutputPort } from '../application/ports/output/messaging.port';
import { DrizzleAccountDeletionRepository } from '../infrastructure/db/repositories/DrizzleAccountDeletionRepository';
import { registerBullMqErrorListener } from '../interfaces/workers/bullMqRuntime';
import { SpreadsheetError } from '../domain/errors/SpreadsheetError';

/** Core infrastructure required to build the dependency graph. */
export interface BuildDependenciesInfra {
  db: DrizzleDatabase;
  redis: Redis;
  rootLogger: Logger;
}

function createLLMPort(
  env: Env,
  logger: BuildDependenciesInfra['rootLogger'],
  primaryConfig: LLMProviderConfiguration,
): LLMPort {
  const settings = { timeoutMs: env.LLM_EXTRACTION_TIMEOUT_MS, logger };
  const keys = configuredLLMKeys(env);
  const primaryProvider = primaryConfig.provider;
  const createAdapter = (provider: ExtractionProvider): LLMPort => {
    const apiKey = keys[provider];
    if (!apiKey?.trim()) {
      throw new Error(`LLM_PROVIDER=${provider} requires ${provider.toUpperCase()}_API_KEY`);
    }
    switch (provider) {
      case 'nvidia':
        return new NvidiaAdapter(apiKey, env.NVIDIA_MODEL, settings);
      case 'anthropic':
        return new ClaudeAdapter(apiKey, settings);
      case 'openai':
        return new OpenAIAdapter(apiKey, settings);
      case 'groq':
        return new GroqAdapter(apiKey, env.GROQ_MODEL, settings);
    }
  };
  const primary = createAdapter(primaryProvider);
  const fallbackProvider =
    env.LLM_FALLBACK_PROVIDER === 'auto'
      ? ((['openai', 'anthropic', 'nvidia'] as const).find(
          (provider) => provider !== primaryProvider && keys[provider]?.trim(),
        ) ?? null)
      : env.LLM_FALLBACK_PROVIDER === 'none'
        ? null
        : env.LLM_FALLBACK_PROVIDER;
  if (fallbackProvider === primaryProvider) {
    throw new Error('LLM_FALLBACK_PROVIDER must differ from LLM_PROVIDER');
  }
  if (fallbackProvider && !keys[fallbackProvider]?.trim()) {
    throw new Error(
      `LLM_FALLBACK_PROVIDER=${fallbackProvider} requires ${fallbackProvider.toUpperCase()}_API_KEY`,
    );
  }
  logger.info({
    event: 'llm_provider_selection',
    provider: primaryProvider,
    fallbackProvider: fallbackProvider ?? 'none',
    extractionTimeoutMs: env.LLM_EXTRACTION_TIMEOUT_MS,
  });
  if (!fallbackProvider) return primary;
  return new ExtractionFallbackLLMPort(
    primary,
    createAdapter(fallbackProvider),
    primaryProvider,
    fallbackProvider,
    env.LLM_EXTRACTION_TIMEOUT_MS,
    logger,
  );
}

function buildTelegramFeature(
  env: Env,
  infra: BuildDependenciesInfra,
  core: {
    messageQueue: Queue<ProcessMessageJobData>;
    resolveIdentity: ResolveUserIdentityUseCase;
    getConversationState: GetConversationState;
    conversationRepo: DrizzleConversationStateRepository;
    transitionState: TransitionConversationState;
    userProcessingLock: RedisUserProcessingLock;
    semanticRoutingPolicy: Sha256SemanticRoutingPolicy;
    deterministicRoutingPolicy: CurrentDeterministicRoutingPolicy;
    accessRequests: DrizzleAccessRequestRepository | undefined;
    userRepo: DrizzleUserRepository;
    accountDeletionRepo: DrizzleAccountDeletionRepository;
    accountExternalWorkFence: DrizzleAccountExternalWorkFence;
  },
): TelegramFeature | null {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
    return null;
  }

  const adapter = new TelegramMessengerAdapter(env.TELEGRAM_BOT_TOKEN, infra.rootLogger);
  const handleStartCommand = new HandleStartCommand(
    adapter,
    core.conversationRepo,
    core.transitionState,
    core.userProcessingLock,
    infra.rootLogger,
    core.accessRequests,
    adapter,
    {
      findByMessagingIdentity: (channel, externalId) =>
        core.userRepo.findByMessagingIdentity(channel, externalId),
      isDeleting: (userId) => core.accountDeletionRepo.isDeleting(userId),
    },
    core.accountExternalWorkFence,
  );
  const sendImmediateAcknowledgement = new SendImmediateAcknowledgement(
    adapter,
    core.accessRequests,
    core.userRepo,
    core.accountDeletionRepo,
    core.accountExternalWorkFence,
  );
  const handleUnsupportedMessage = new HandleUnsupportedMessage(adapter);
  const classifyFreeTextExpenseIntent = new ClassifyFreeTextExpenseIntent();
  const sendExpenseGuidance = new SendExpenseGuidance(adapter);
  const processedMessageRepository = new RedisProcessedMessageRepository(infra.redis);

  const routeIncomingMessage = new RouteIncomingMessage({
    messageQueue: core.messageQueue,
    resolveIdentity: core.resolveIdentity,
    accountDeletionIdentity: { users: core.userRepo, messaging: adapter },
    accountDeletionGate: core.accountDeletionRepo,
    handleUnsupportedMessage,
    deterministicRoutingPolicy: core.deterministicRoutingPolicy,
    sendGuidance: sendExpenseGuidance,
    getConversationState: core.getConversationState,
    processedMessageRepository,
    semanticRoutingPolicy: core.semanticRoutingPolicy,
    ...(core.accessRequests ? { accessRequests: core.accessRequests } : {}),
  });

  return {
    adapter,
    handleStartCommand,
    sendImmediateAcknowledgement,
    handleUnsupportedMessage,
    classifyFreeTextExpenseIntent,
    sendExpenseGuidance,
    processedMessageRepository,
    routeIncomingMessage,
  };
}

function buildGoogleOAuthFeature(
  env: Env,
  infra: BuildDependenciesInfra,
  core: {
    tokenRepo: DrizzleOAuthTokenRepository;
    accessRequests: DrizzleAccessRequestRepository;
    conversationRepo: DrizzleConversationStateRepository;
    userRepo: DrizzleUserRepository;
    spreadsheetConfigRepo: DrizzleSpreadsheetConfigRepository;
    columnMappingRepo: DrizzleColumnMappingRepository;
    categoryVocabularyRepo: DrizzleCategoryVocabularyRepository;
    tokenEncryption: TokenEncryptionAdapter;
    transitionState: TransitionConversationState;
    reminderQueue: Queue;
    ruleBasedColumnInferenceAdapter: RuleBasedColumnInferenceAdapter;
    ruleBasedHeaderDetectionAdapter: RuleBasedHeaderDetectionAdapter;
    llmColumnInferenceAdapter: LLMColumnInferenceAdapter;
    llmHeaderDetectionAdapter: LLMHeaderDetectionAdapter;
    telegramAdapter: TelegramMessengerAdapter | null;
    oauthAdapter: GoogleDriveOAuthAdapter | null;
    oauthAccessTokenService: OAuthAccessTokenProvider;
    accountDeletionRepo: DrizzleAccountDeletionRepository;
    accountExternalWorkFence: DrizzleAccountExternalWorkFence;
  },
): GoogleOAuthFeature | null {
  if (!env.GOOGLE_REDIRECT_URI || !core.telegramAdapter || !core.oauthAdapter) {
    return null;
  }

  const adapter = core.oauthAdapter;
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const candidateTokenRepo = new DrizzleCandidateOAuthTokenRepository(infra.db);
  const candidateTokens = new CandidateOAuthTokenService(
    candidateTokenRepo,
    core.tokenEncryption,
    adapter,
    core.accountDeletionRepo,
    core.accountExternalWorkFence,
  );

  const messagingPort = core.telegramAdapter;
  const settingsOAuthCleanup = new SettingsOAuthCleanup(
    infra.redis,
    core.reminderQueue,
    infra.rootLogger,
  );
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const settingsCredentialCommit = new DrizzleSettingsCredentialCommit(infra.db);

  const startSettingsReauthorization = new StartSettingsReauthorization({
    oauthService: adapter,
    configRepository: core.spreadsheetConfigRepo,
    redis: infra.redis,
    reminderQueue: core.reminderQueue,
    transitionState: core.transitionState,
    messagingPort,
    redirectUri: env.GOOGLE_REDIRECT_URI,
    accessRequests: core.accessRequests,
  });

  const cancelCloudConnection = new CancelCloudConnection({
    redis: infra.redis,
    reminderQueue: core.reminderQueue,
    transitionState: core.transitionState,
    messagingPort,
    logger: infra.rootLogger,
  });

  const initiateCloudConnection = new InitiateCloudConnection({
    oauthService: adapter,
    redis: infra.redis,
    reminderQueue: core.reminderQueue,
    transitionState: core.transitionState,
    messagingPort,
    redirectUri: env.GOOGLE_REDIRECT_URI,
    cancelCloudConnection,
  });

  const sendOAuthReminder = new SendOAuthReminder({
    accountDeletionGate: core.accountDeletionRepo,
    redis: infra.redis,
    oauthService: adapter,
    oauthAccessTokenService: core.oauthAccessTokenService,
    conversationRepo: core.conversationRepo,
    reminderQueue: core.reminderQueue,
    transitionState: core.transitionState,
    messagingPort,
    userProcessingLock: new RedisUserProcessingLock(infra.redis),
    logger: infra.rootLogger,
    settingsOAuthCleanup,
  });

  const driveFileDiscovery = new GoogleDriveFileDiscoveryAdapter(infra.rootLogger);
  const sheetsAdapterFactory = new GoogleSheetsAdapterFactory();
  const categoryReaderFactory = new SpreadsheetCategoryReaderFactory(sheetsAdapterFactory);
  const categoryHierarchyReaderFactory = new SpreadsheetCategoryHierarchyReaderFactory(
    sheetsAdapterFactory,
  );
  const mappingCorrectionStateRepository = new RedisMappingCorrectionStateRepository(infra.redis);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const settingsActivation = new DrizzleSettingsConfigurationActivation(infra.db, (userId) =>
    core.transitionState.isExecutionCurrent(userId),
  );
  const detectPaymentMethods = new DetectPaymentMethods({
    tokenService: core.oauthAccessTokenService,
    spreadsheetPortFactory: sheetsAdapterFactory,
  });
  const settingsDestinationFlow = new SettingsDestinationFlow({
    logger: infra.rootLogger,
    authorizeFileInteraction: async ({ userId, externalId, channel }) => {
      await core.transitionState.assertExecutionIsCurrent(userId);
      if (await core.accountDeletionRepo.isDeleting(userId)) return false;
      const user = await core.userRepo.findByMessagingIdentity(channel, externalId);
      if (user?.userId !== userId || user.status === 'suspended') return false;
      if (env.ACCESS_APPROVAL_ENABLED && !(await core.accessRequests.findApproved(userId)))
        return false;
      await core.transitionState.assertExecutionIsCurrent(userId);
      return true;
    },
    configRepository: core.spreadsheetConfigRepo,
    cloudStorage: driveFileDiscovery,
    mappingRepository: core.columnMappingRepo,
    spreadsheetPortFactory: sheetsAdapterFactory,
    accessPortFactory: new SpreadsheetAccessAdapterFactory(infra.rootLogger),
    headerDetector: core.ruleBasedHeaderDetectionAdapter,
    columnInference: core.ruleBasedColumnInferenceAdapter,
    categoryReaderFactory,
    categoryHierarchyReaderFactory,
    tokenService: core.oauthAccessTokenService,
    activation: settingsActivation,
    snapshotValidator: new ValidateConversationSnapshot(core.conversationRepo, (userId) =>
      core.transitionState.isExecutionCurrent(userId),
    ),
    transitionState: core.transitionState,
    messaging: messagingPort,
    detectPaymentMethods,
    candidateTokens,
  });

  const inferColumnMapping = new InferColumnMapping({
    oauthAccessTokenService: core.oauthAccessTokenService,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    columnMappingRepository: core.columnMappingRepo,
    correctionStateRepository: mappingCorrectionStateRepository,
    columnInferencePort: core.ruleBasedColumnInferenceAdapter,
    llmColumnInferencePort: core.llmColumnInferenceAdapter,
    headerDetectionPort: core.ruleBasedHeaderDetectionAdapter,
    llmHeaderDetectionPort: core.llmHeaderDetectionAdapter,
    messagingPort,
    transitionState: core.transitionState,
  });

  const validateSpreadsheetAccess = new ValidateSpreadsheetAccess({
    validateSpreadsheetAccessPortFactory: new SpreadsheetAccessAdapterFactory(infra.rootLogger),
    oauthAccessTokenService: core.oauthAccessTokenService,
    transitionState: core.transitionState,
    messagingPort,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    inferColumnMapping,
    logger: infra.rootLogger,
  });

  const startSpreadsheetReconfiguration = new StartSpreadsheetReconfigurationUseCase({
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    transitionState: core.transitionState,
    validateSpreadsheetAccess,
    messagingPort,
  });

  const handleSheetSelection = new HandleSheetSelection({
    spreadsheetPortFactory: sheetsAdapterFactory,
    oauthAccessTokenService: core.oauthAccessTokenService,
    transitionState: core.transitionState,
    messagingPort,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    validateSpreadsheetAccess,
    logger: infra.rootLogger,
  });

  const handleSpreadsheetFileSelection = new HandleSpreadsheetFileSelection({
    cloudStorage: driveFileDiscovery,
    oauthAccessTokenService: core.oauthAccessTokenService,
    transitionState: core.transitionState,
    messagingPort,
    logger: infra.rootLogger,
    handleSheetSelection,
  });

  const handleOAuthCallback = new HandleOAuthCallback({
    accountDeletionGate: core.accountDeletionRepo,
    accountExternalWorkFence: core.accountExternalWorkFence,
    redis: infra.redis,
    logger: infra.rootLogger,
    oauthService: adapter,
    tokenRepository: core.tokenRepo,
    reminderQueue: core.reminderQueue,
    transitionState: core.transitionState,
    messagingPort,
    tokenEncryption: core.tokenEncryption,
    handleSpreadsheetFileSelection,
    conversationRepo: core.conversationRepo,
    userProcessingLock: new RedisUserProcessingLock(infra.redis),
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    columnMappingRepository: core.columnMappingRepo,
    settingsCredentialCommit,
    settingsAccessFactory: new SpreadsheetAccessAdapterFactory(infra.rootLogger),
    settingsOAuthCleanup,
    accessRequests: core.accessRequests,
    candidateTokens,
    settingsDestinationFlow,
  });

  const confirmColumnMapping = new ConfirmColumnMapping({
    columnMappingRepository: core.columnMappingRepo,
    correctionStateRepository: mappingCorrectionStateRepository,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    messagingPort,
    transitionState: core.transitionState,
  });

  const correctColumnMapping = new CorrectColumnMapping({
    columnMappingRepository: core.columnMappingRepo,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    oauthAccessTokenService: core.oauthAccessTokenService,
    spreadsheetColumnPort: new GoogleSheetsAdapter(''),
    correctionParser: new RuleBasedColumnMappingCorrectionParser(),
    correctionStateRepository: mappingCorrectionStateRepository,
    headerDetectionPort: core.ruleBasedHeaderDetectionAdapter,
    llmHeaderDetectionPort: core.llmHeaderDetectionAdapter,
    llmColumnInferencePort: core.llmColumnInferenceAdapter,
    messagingPort,
    transitionState: core.transitionState,
    stateTtlSeconds: env.MAPPING_CORRECTION_TTL_SECONDS,
  });

  const detectCategories = new DetectCategories({
    logger: infra.rootLogger,
    categoryReaderPortFactory: categoryReaderFactory,
    categoryHierarchyReaderPortFactory: categoryHierarchyReaderFactory,
    oauthAccessTokenService: core.oauthAccessTokenService,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    columnMappingRepository: core.columnMappingRepo,
    messagingPort,
    transitionState: core.transitionState,
    categoryVocabularyRepository: core.categoryVocabularyRepo,
  });

  const confirmCategories = new ConfirmCategories({
    detectCategories,
    logger: infra.rootLogger,
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    categoryVocabularyRepository: core.categoryVocabularyRepo,
    userRepository: core.userRepo,
    messagingPort,
    transitionState: core.transitionState,
    columnMappingRepository: core.columnMappingRepo,
    detectPaymentMethods,
    // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
    onboardingCommit: new DrizzleOnboardingVocabularyCommit(infra.db),
  });

  const modifyCategoryVocabulary = new ModifyCategoryVocabulary({
    categoryModificationParser: new RegexCategoryModificationParser(),
    spreadsheetConfigRepository: core.spreadsheetConfigRepo,
    categoryVocabularyRepository: core.categoryVocabularyRepo,
    messagingPort,
    transitionState: core.transitionState,
  });

  return {
    adapter,
    initiateCloudConnection,
    startSettingsReauthorization,
    settingsOAuthCleanup,
    settingsDestinationFlow,
    handleOAuthCallback,
    candidateTokens,
    sendOAuthReminder,
    cancelCloudConnection,
    driveFileDiscovery,
    sheetsAdapterFactory,
    categoryReaderFactory,
    categoryHierarchyReaderFactory,
    handleSpreadsheetFileSelection,
    handleSheetSelection,
    validateSpreadsheetAccess,
    startSpreadsheetReconfiguration,
    inferColumnMapping,
    confirmColumnMapping,
    correctColumnMapping,
    detectCategories,
    confirmCategories,
    modifyCategoryVocabulary,
  };
}

/**
 * Builds the full dependency graph from infrastructure and environment.
 *
 * Returns `telegram: null` when Telegram is not configured and
 * `googleOAuth: null` when Google OAuth credentials are missing.
 */
export function buildDependencies(env: Env, infra: BuildDependenciesInfra): Dependencies {
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const userRepo = new DrizzleUserRepository(infra.db, infra.redis);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const conversationRepo = new DrizzleConversationStateRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const operationLogRepo = new DrizzleOperationLogRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const tokenRepo = new DrizzleOAuthTokenRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const accountDeletionRepo = new DrizzleAccountDeletionRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const startReplayGuard = new DrizzleStartReplayGuard(infra.db, env.ENCRYPTION_KEY);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const accountExternalWorkFence = new DrizzleAccountExternalWorkFence(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const accessRequests = new DrizzleAccessRequestRepository(infra.db, infra.rootLogger);
  const requestAccess = new RequestAccess(accessRequests);
  const operatorMail =
    env.ACCESS_APPROVAL_ENABLED &&
    env.ADMIN_NOTIFICATION_EMAIL &&
    env.ADMIN_GMAIL_ADDRESS &&
    env.ADMIN_GMAIL_CLIENT_ID &&
    env.ADMIN_GMAIL_CLIENT_SECRET &&
    env.ADMIN_GMAIL_REFRESH_TOKEN
      ? new GmailOperatorMailAdapter({
          sender: env.ADMIN_GMAIL_ADDRESS,
          recipient: env.ADMIN_NOTIFICATION_EMAIL,
          clientId: env.ADMIN_GMAIL_CLIENT_ID,
          clientSecret: env.ADMIN_GMAIL_CLIENT_SECRET,
          refreshToken: env.ADMIN_GMAIL_REFRESH_TOKEN,
        })
      : undefined;
  if (env.ACCESS_APPROVAL_ENABLED && !operatorMail) {
    throw new Error('Access approval requires operator Gmail configuration');
  }
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const spreadsheetConfigRepo = new DrizzleSpreadsheetConfigRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const columnMappingRepo = new DrizzleColumnMappingRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const categoryVocabularyRepo = new DrizzleCategoryVocabularyRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const paymentCatalogRepo = new DrizzlePaymentMethodCatalogRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const settingsVocabularyCommit = new DrizzleSettingsVocabularyCommit(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const userCategoryRepo = new DrizzleUserCategoryRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const expenseRecordRepo = new DrizzleExpenseRecordRepository(infra.db);
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const expenseQueueRepo = new DrizzleExpenseQueueRepository(infra.db);

  const tokenEncryption = new TokenEncryptionAdapter(env.ENCRYPTION_KEY);
  const googleOAuthAdapter =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI
      ? new GoogleDriveOAuthAdapter({
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          redirectUri: env.GOOGLE_REDIRECT_URI,
        })
      : null;
  const unavailableOAuthAccessTokenProvider: OAuthAccessTokenProvider = {
    getValidAccessToken: () =>
      Promise.reject(
        new SpreadsheetError('OAuth provider is not configured', { code: 'AUTH_ERROR' }),
      ),
    forceRefreshAccessToken: () =>
      Promise.reject(
        new SpreadsheetError('OAuth provider is not configured', { code: 'AUTH_ERROR' }),
      ),
  };
  const oauthAccessTokenService: OAuthAccessTokenProvider = googleOAuthAdapter
    ? new OAuthAccessTokenService({
        tokenRepository: tokenRepo,
        tokenEncryption,
        oauthService: googleOAuthAdapter,
        accountDeletion: accountDeletionRepo,
        accountExternalWorkFence,
      })
    : unavailableOAuthAccessTokenProvider;

  const resolveIdentity = new ResolveUserIdentityUseCase(userRepo, conversationRepo);
  const getConversationState = new GetConversationState(conversationRepo);
  const transitionState = new TransitionConversationState(conversationRepo);
  const recoverCorruptedState = new RecoverCorruptedState(conversationRepo, operationLogRepo);
  const semanticRoutingPolicy = new Sha256SemanticRoutingPolicy({
    stateModes: env.SEMANTIC_ROUTER_STATE_MODES,
    cohortPercent: env.SEMANTIC_ROUTER_COHORT_PERCENT,
    shadowSamplePercent: env.SEMANTIC_ROUTER_SHADOW_SAMPLE_PERCENT,
    cohortSeed: env.SEMANTIC_ROUTER_COHORT_SEED,
  });
  const deterministicRoutingPolicy = new CurrentDeterministicRoutingPolicy(
    new ClassifyFreeTextExpenseIntent(),
  );
  const primaryLLM = resolvePrimaryLLM(env);
  const semanticRouter = createConfiguredSemanticRouter(primaryLLM, {
    timeoutMs: env.SEMANTIC_ROUTER_TIMEOUT_MS,
    maxOutputTokens: env.SEMANTIC_ROUTER_MAX_OUTPUT_TOKENS,
  });
  infra.rootLogger.info({
    event: 'semantic_router_provider_selection',
    provider: primaryLLM.provider,
    model: primaryLLM.model,
  });
  const semanticSnapshotValidator = new ValidateConversationSnapshot(conversationRepo, (userId) =>
    transitionState.isExecutionCurrent(userId),
  );
  const observeSemanticRouting = new ObserveSemanticRouting({
    policy: semanticRoutingPolicy,
    projector: new ProjectSemanticRouterInput(),
    router: semanticRouter,
    snapshotValidator: semanticSnapshotValidator,
    telemetry: new PinoSemanticRoutingTelemetry(infra.rootLogger),
    optionSelectionAvailable: Boolean(
      env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET &&
      env.GOOGLE_REDIRECT_URI &&
      env.TELEGRAM_BOT_TOKEN &&
      env.TELEGRAM_WEBHOOK_SECRET,
    ),
    expenseChoiceSelectionAvailable: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_WEBHOOK_SECRET),
    controlActionAvailable: true,
    queryActionAvailable: true,
  });

  // process-message jobs run side-effectful FSM handlers that send
  // user-facing messages. Retrying them re-runs those side effects and
  // can duplicate outbound messages (see ADR-015). The worker wraps the
  // handler in a try/catch and surfaces a single fallback message, so
  // non-lock errors must NOT be retried. Twelve attempts provide 42.5 seconds
  // of accumulated backoff for contention during spreadsheet inference.
  // This is a bounded mitigation, not a deadline for the active handler.
  // A custom backoff strategy (registered on the Worker) returns -1 for
  // every error except UserAlreadyProcessingError, ensuring only lock
  // contention triggers a retry with exponential backoff.
  const messageQueue = new Queue<ProcessMessageJobData>('process-message', {
    connection: infra.redis,
    defaultJobOptions: {
      attempts: 12,
      backoff: { type: 'custom' },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  registerBullMqErrorListener(messageQueue, {
    logger: infra.rootLogger,
    queue: 'process-message',
    resourceKind: 'queue',
  });

  const incomingMessageQueue = new Queue<IncomingMessageJobData>('incoming-message', {
    connection: infra.redis,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  registerBullMqErrorListener(incomingMessageQueue, {
    logger: infra.rootLogger,
    queue: 'incoming-message',
    resourceKind: 'queue',
  });

  const reminderQueue = new Queue('oauth-reminder', {
    connection: infra.redis,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  registerBullMqErrorListener(reminderQueue, {
    logger: infra.rootLogger,
    queue: 'oauth-reminder',
    resourceKind: 'queue',
  });

  const llmPort = createLLMPort(env, infra.rootLogger, primaryLLM);
  const llmHeaderDetectionAdapter = new LLMHeaderDetectionAdapter(llmPort, infra.rootLogger);
  const llmColumnInferenceAdapter = new LLMColumnInferenceAdapter(llmPort, infra.rootLogger);

  const ruleBasedColumnInferenceAdapter = new RuleBasedColumnInferenceAdapter();
  const ruleBasedHeaderDetectionAdapter = new RuleBasedHeaderDetectionAdapter();

  const mappingCorrectionStateRepository = new RedisMappingCorrectionStateRepository(infra.redis);
  const userProcessingLock = new RedisUserProcessingLock(infra.redis);

  const userProfileRepo = new DrizzleUserProfileRepository(userRepo);

  const categoryKeywordVocabularyRepo = new DrizzleCategoryKeywordVocabularyRepository(
    spreadsheetConfigRepo,
    userCategoryRepo,
  );
  const categoryFallbackMapper = new CategoryFallbackMapper();
  const subcategoryFallbackMatcher = new SubcategoryFallbackMatcher();
  const categoryClassifier = new ClassifyExpenseCategory(
    categoryKeywordVocabularyRepo,
    categoryVocabularyRepo,
    categoryFallbackMapper,
    subcategoryFallbackMatcher,
    env.CATEGORY_CLASSIFICATION_CONFIDENCE_THRESHOLD,
  );
  const spreadsheetPortFactory = new GoogleSheetsAdapterFactory();

  const registerExpense = new RegisterExpenseUseCase(
    llmPort,
    spreadsheetPortFactory,
    expenseRecordRepo,
    spreadsheetConfigRepo,
    columnMappingRepo,
    userCategoryRepo,
    categoryVocabularyRepo,
    transitionState,
    operationLogRepo,
    userProfileRepo,
    categoryClassifier,
    oauthAccessTokenService,
    env.EXPENSE_REVIEW_TIMEOUT_MINUTES,
    infra.rootLogger,
    paymentCatalogRepo,
    env.ACCESS_APPROVAL_ENABLED ? accessRequests : undefined,
    accountExternalWorkFence,
  );
  const queuePendingExpense = new QueuePendingExpense(expenseQueueRepo, (userId) =>
    transitionState.assertExecutionIsCurrent(userId),
  );
  const completeExpenseClarification = new CompleteExpenseClarification(registerExpense);

  const generateExpenseSummary = new GenerateExpenseSummaryUseCase(
    expenseRecordRepo,
    transitionState,
    env.HIGH_AMOUNT_THRESHOLD_MULTIPLIER,
  );
  const undoLastExpense = new UndoLastExpenseUseCase(
    spreadsheetPortFactory,
    expenseRecordRepo,
    spreadsheetConfigRepo,
    operationLogRepo,
    oauthAccessTokenService,
    transitionState,
    infra.rootLogger,
    accountExternalWorkFence,
  );
  const correctExpense = new CorrectExpenseUseCase(
    {
      llm: llmPort,
      classifier: categoryClassifier,
      expenseRepo: expenseRecordRepo,
      spreadsheetConfigRepo,
      categoryVocabularyRepo,
      columnMappingRepo,
      paymentCatalogRepo,
      transitionState,
    },
    env.EXPENSE_REVIEW_TIMEOUT_MINUTES,
  );
  const listExpenseCategories = new ListExpenseCategories({
    users: userRepo,
    configs: spreadsheetConfigRepo,
    categories: userCategoryRepo,
    snapshotValidator: semanticSnapshotValidator,
    logger: infra.rootLogger,
  });
  const getCurrentSpreadsheetDestination = new GetCurrentSpreadsheetDestination({
    users: userRepo,
    configs: spreadsheetConfigRepo,
    snapshotValidator: semanticSnapshotValidator,
    logger: infra.rootLogger,
  });
  const dispatchExpenseSemanticAction = new DispatchExpenseSemanticAction({
    resolvePayment: { execute: (input) => resolveExpensePaymentMethod.execute(input) },
    snapshotValidator: semanticSnapshotValidator,
    transitionState,
    registerExpense,
    completeClarification: completeExpenseClarification,
    correctExpense,
    queuePendingExpense,
  });

  const telegram = buildTelegramFeature(env, infra, {
    messageQueue,
    resolveIdentity,
    getConversationState,
    conversationRepo,
    transitionState,
    userProcessingLock,
    semanticRoutingPolicy,
    deterministicRoutingPolicy,
    accessRequests: env.ACCESS_APPROVAL_ENABLED ? accessRequests : undefined,
    userRepo,
    accountDeletionRepo,
    accountExternalWorkFence,
  });

  const googleOAuth = buildGoogleOAuthFeature(env, infra, {
    tokenRepo,
    accessRequests,
    conversationRepo,
    userRepo,
    spreadsheetConfigRepo,
    columnMappingRepo,
    categoryVocabularyRepo,
    tokenEncryption,
    transitionState,
    reminderQueue,
    ruleBasedColumnInferenceAdapter,
    ruleBasedHeaderDetectionAdapter,
    llmColumnInferenceAdapter,
    llmHeaderDetectionAdapter,
    telegramAdapter: telegram?.adapter ?? null,
    oauthAdapter: googleOAuthAdapter,
    oauthAccessTokenService,
    accountDeletionRepo,
    accountExternalWorkFence,
  });
  const dispatchOptionSelection = googleOAuth
    ? new DispatchOptionSelection({
        snapshotValidator: semanticSnapshotValidator,
        resolver: new ResolveOptionReference(),
        fileSelection: googleOAuth.handleSpreadsheetFileSelection,
        sheetSelection: googleOAuth.handleSheetSelection,
      })
    : null;

  const messagingPort = telegram?.adapter ?? {
    sendMessage: () =>
      Promise.resolve({ status: 'failure' as const, errorCode: 'NO_MESSAGING_ADAPTER' }),
  };
  const settingsVocabularyFlow = new SettingsVocabularyFlow({
    configRepository: spreadsheetConfigRepo,
    mappingRepository: columnMappingRepo,
    parser: new RegexCategoryModificationParser(),
    commit: settingsVocabularyCommit,
    transition: transitionState,
    messaging: messagingPort,
    detectPaymentMethods: new DetectPaymentMethods({
      tokenService: oauthAccessTokenService,
      spreadsheetPortFactory,
    }),
  });
  const getContextualHelp = new GetContextualHelp({
    users: userRepo,
    configs: spreadsheetConfigRepo,
    settings: new GetSpreadsheetSettings(tokenRepo, spreadsheetConfigRepo),
    snapshotValidator: semanticSnapshotValidator,
    capabilities: {
      googleSettings: googleOAuth !== null,
      catalogs: true,
      emailReplacement: env.ACCESS_APPROVAL_ENABLED,
      accountDeletion: env.NODE_ENV !== 'production' || env.ACCOUNT_DELETION_ENABLED === 'true',
      accessApproval: env.ACCESS_APPROVAL_ENABLED,
    },
    logger: infra.rootLogger,
  });
  const expenseSummaryPresenterFactory = (messaging: MessagingOutputPort, chatId: string) =>
    new TelegramExpenseSummaryPresenter(messaging, telegram!.adapter, chatId);
  const requestExpenseReviewControls = new RequestExpenseReviewControls({
    users: userRepo,
    snapshotValidator: semanticSnapshotValidator,
    generateSummary: generateExpenseSummary,
    presenter: (externalId) =>
      telegram ? expenseSummaryPresenterFactory(messagingPort, externalId) : null,
  });
  const advancePendingExpense = new AdvancePendingExpense({
    logger: infra.rootLogger,
    assertCurrent: (userId) => transitionState.assertExecutionIsCurrent(userId),
    expenseQueueRepository: expenseQueueRepo,
    registerExpense,
    generateExpenseSummary,
    messagingPort,
    expenseSummaryPresenterFactory,
  });
  const cancelExpenseRegistration = new CancelExpenseRegistrationUseCase({
    transitionState,
    messagingPort,
    advancePendingExpense,
  });
  const financialControlPresenter = telegram
    ? new TelegramFinancialControlPresenter(telegram.adapter)
    : null;
  const presentUndoConfirmation = new PresentUndoConfirmation({
    transitionState,
    messagingPort,
    controls: financialControlPresenter,
  });
  const dispatchControlSemanticAction = new DispatchControlSemanticAction({
    snapshotValidator: semanticSnapshotValidator,
    cancelExpenseRegistration,
    undoLastExpense,
    presentUndoConfirmation,
    startSpreadsheetReconfiguration: googleOAuth?.startSpreadsheetReconfiguration ?? null,
  });
  const retryExpenseSave = new RetryExpenseSaveUseCase({
    registerExpense,
    transitionState,
    messagingPort,
    operationLogRepo,
    advancePendingExpense,
    financialControls: financialControlPresenter,
  });
  const resolveExpenseSummaryAction = new ResolveExpenseSummaryActionUseCase({
    logger: infra.rootLogger,
    registerExpense,
    transitionState,
    messagingPort,
    cancelExpenseRegistration,
    operationLogRepo,
    advancePendingExpense,
    financialControls: financialControlPresenter,
  });
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const paymentResolutionCommit = new DrizzleExpensePaymentResolutionCommit(infra.db);
  const resolveExpensePaymentMethod = new ResolveExpensePaymentMethod({
    authorization: resolveExpenseSummaryAction,
    transitionState,
    catalogRepository: paymentCatalogRepo,
    commit: paymentResolutionCommit,
  });
  const resolveExpenseCategoryChoice = new ResolveExpenseCategoryChoice({
    transitionState,
    configs: spreadsheetConfigRepo,
    snapshotValidator: semanticSnapshotValidator,
    // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
    commit: new DrizzleExpenseCategoryChoiceCommit(infra.db),
  });
  // @ts-expect-error TODO: schema type mismatch until all tables are defined in drizzle schema (ai/plans/2026_12_09-audit_high_priority_fixes)
  const expenseChoiceCommit = new DrizzleExpenseCategoryChoiceCommit(infra.db);
  const requestExpenseChoiceControls = new RequestExpenseChoiceControls({
    users: userRepo,
    configs: spreadsheetConfigRepo,
    snapshotValidator: semanticSnapshotValidator,
    transitionState,
    commit: expenseChoiceCommit,
    presenter: telegram ? new TelegramExpenseChoicePresenter(telegram.adapter) : null,
    resolveChoice: resolveExpenseCategoryChoice,
    cancelExpense: cancelExpenseRegistration,
    naturalSelectionAvailable: (userId, kind) =>
      observeSemanticRouting.canOfferExpenseChoiceSelection(userId, kind),
  });
  const dispatchExpenseChoiceSelection = new DispatchExpenseChoiceSelection({
    users: userRepo,
    snapshotValidator: semanticSnapshotValidator,
    resolver: new ResolveOptionReference(),
    resolveChoice: resolveExpenseCategoryChoice,
  });
  const resolveExpenseReviewReply = new ResolveExpenseReviewReplyUseCase({
    resolveExpenseSummaryAction,
    correctExpense,
    queuePendingExpense,
    expenseQueueRepository: expenseQueueRepo,
  });

  return {
    db: infra.db,
    redis: infra.redis,
    rootLogger: infra.rootLogger,
    userRepo,
    conversationRepo,
    operationLogRepo,
    tokenRepo,
    accountDeletionRepo,
    accountExternalWorkFence,
    startReplayGuard,
    ...(env.ACCESS_APPROVAL_ENABLED ? { accessRequests, requestAccess, operatorMail } : {}),
    spreadsheetConfigRepo,
    columnMappingRepo,
    categoryVocabularyRepo,
    settingsVocabularyFlow,
    resolveExpensePaymentMethod,
    resolveExpenseCategoryChoice,
    requestExpenseChoiceControls,
    dispatchExpenseChoiceSelection,
    userCategoryRepo,
    expenseRecordRepo,
    expenseQueueRepo,
    tokenEncryption,
    oauthAccessTokenService,
    resolveIdentity,
    getConversationState,
    transitionState,
    recoverCorruptedState,
    semanticRoutingPolicy,
    deterministicRoutingPolicy,
    semanticRouter,
    observeSemanticRouting,
    getContextualHelp,
    listExpenseCategories,
    getCurrentSpreadsheetDestination,
    dispatchExpenseSemanticAction,
    dispatchControlSemanticAction,
    dispatchOptionSelection,
    completeExpenseClarification,
    messageQueue,
    incomingMessageQueue,
    reminderQueue,
    llmPort,
    llmHeaderDetectionAdapter,
    llmColumnInferenceAdapter,
    spreadsheetAccessAdapterFactory: new SpreadsheetAccessAdapterFactory(infra.rootLogger),
    ruleBasedColumnInferenceAdapter,
    ruleBasedHeaderDetectionAdapter,
    mappingCorrectionStateRepository,
    userProcessingLock,
    categoryClassifier,
    subcategoryFallbackMatcher,
    registerExpense,
    queuePendingExpense,
    advancePendingExpense,
    correctExpense,
    generateExpenseSummary,
    resolveExpenseSummaryAction,
    cancelExpenseRegistration,
    resolveExpenseReviewReply,
    undoLastExpense,
    presentUndoConfirmation,
    financialControlPresenter,
    retryExpenseSave,
    expenseSummaryPresenterFactory,
    requestExpenseReviewControls,
    telegram,
    googleOAuth,
  };
}
