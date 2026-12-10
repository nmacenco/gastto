import { RequestSettingsControls } from '../../src/application/use-cases/spreadsheet/RequestSettingsControls';
import { DetectPaymentMethods } from '../../src/application/use-cases/spreadsheet/DetectPaymentMethods';
import { EnterSpreadsheetSettings } from '../../src/application/use-cases/spreadsheet/EnterSpreadsheetSettings';
import { DispatchSettingsInteraction } from '../../src/application/use-cases/spreadsheet/DispatchSettingsInteraction';
import {
  SettingsDestinationFlow,
  type SettingsDestinationFlowDeps,
} from '../../src/application/use-cases/spreadsheet/SettingsDestinationFlow';
import { DrizzleSettingsConfigurationActivation } from '../../src/infrastructure/db/repositories/DrizzleSettingsConfigurationActivation';
import { currentSettingsPresentation } from '../../src/application/services/settings-interactions';
import { describeSettingsCandidate } from '../../src/application/services/settings-screen';
import { CancelConversationFlow } from '../../src/application/use-cases/conversation/CancelConversationFlow';
import { ResolveExpenseCategoryChoice } from '../../src/application/use-cases/expense/ResolveExpenseCategoryChoice';
import { GroqAdapter } from '../../src/infrastructure/adapters/llm/GroqAdapter';
import { RequestExpenseChoiceControls } from '../../src/application/use-cases/expense/RequestExpenseChoiceControls';
import { DispatchExpenseChoiceSelection } from '../../src/application/use-cases/expense/DispatchExpenseChoiceSelection';
import { DrizzleExpenseCategoryChoiceCommit } from '../../src/infrastructure/db/repositories/DrizzleExpenseCategoryChoiceCommit';
import { ResolveOptionReference } from '../../src/application/services/semantic-router/ResolveOptionReference';
import { parseExpenseCategoryChoice } from '../../src/application/use-cases/expense/ExpenseCategoryChoiceState';
import {
  encodeExpenseChoiceCallback,
  encodeExpenseCatalogCallback,
} from '../../src/domain/value-objects/expense-choice-callback';
import { TelegramExpenseChoicePresenter } from '../../src/infrastructure/adapters/telegram/TelegramExpenseChoicePresenter';
import { RequestExpenseReviewControls } from '../../src/application/use-cases/expense/RequestExpenseReviewControls';
import { encodeExpenseReviewCallback } from '../../src/domain/value-objects/expense-review-callback';
import { UndoLastExpenseUseCase } from '../../src/application/use-cases/expense/UndoLastExpense';
import { StartSettingsReauthorization } from '../../src/application/use-cases/spreadsheet/StartSettingsReauthorization';
import { SpreadsheetError } from '../../src/domain/errors/SpreadsheetError';
import { GetContextualHelp } from '../../src/application/use-cases/conversation/GetContextualHelp';
import { GetCurrentSpreadsheetDestination } from '../../src/application/use-cases/conversation/GetCurrentSpreadsheetDestination';
import { eq } from 'drizzle-orm';
import { GetSpreadsheetSettings } from '../../src/application/use-cases/spreadsheet/GetSpreadsheetSettings';
import { DrizzleOAuthTokenRepository } from '../../src/infrastructure/db/repositories/DrizzleOAuthTokenRepository';
import { DrizzleCategoryVocabularyRepository } from '../../src/infrastructure/db/repositories/DrizzleCategoryVocabularyRepository';
import { DrizzleCategoryKeywordVocabularyRepository } from '../../src/infrastructure/db/repositories/DrizzleCategoryKeywordVocabularyRepository';
import { ClassifyExpenseCategory } from '../../src/application/use-cases/expense/ClassifyExpenseCategory';
import { CategoryFallbackMapper } from '../../src/infrastructure/adapters/category/CategoryFallbackMapper';
import { SubcategoryFallbackMatcher } from '../../src/infrastructure/adapters/category/SubcategoryFallbackMatcher';
import { LLMExtractionError } from '../../src/domain/errors/LLMExtractionError';
import { expenseCopies } from '../../src/application/copies/expense.copies';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Job, Queue } from 'bullmq';
import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import Redis from 'ioredis';
import * as schema from '../../src/infrastructure/db/schema';
import {
  getConnectionString,
  isDockerAvailable,
  startDbContainer,
  stopDbContainer,
} from './helpers/db-container';
import { runMigrations } from './helpers/migrate';
import {
  createConversationState,
  createMessagingIdentity,
  createSpreadsheetConfig,
  createUser,
} from './helpers/fixtures';
import { DrizzleConversationStateRepository } from '../../src/infrastructure/db/repositories/DrizzleConversationStateRepository';
import { DrizzleUserRepository } from '../../src/infrastructure/db/repositories/DrizzleUserRepository';
import { DrizzleUserProfileRepository } from '../../src/infrastructure/db/repositories/DrizzleUserProfileRepository';
import { DrizzleSpreadsheetConfigRepository } from '../../src/infrastructure/db/repositories/DrizzleSpreadsheetConfigRepository';
import { DrizzleColumnMappingRepository } from '../../src/infrastructure/db/repositories/DrizzleColumnMappingRepository';
import { DrizzleExpenseRecordRepository } from '../../src/infrastructure/db/repositories/DrizzleExpenseRecordRepository';
import { DrizzleExpenseQueueRepository } from '../../src/infrastructure/db/repositories/DrizzleExpenseQueueRepository';
import { DrizzleOperationLogRepository } from '../../src/infrastructure/db/repositories/DrizzleOperationLogRepository';
import { RedisProcessedMessageRepository } from '../../src/infrastructure/redis/RedisProcessedMessageRepository';
import { RedisUserProcessingLock } from '../../src/infrastructure/redis/RedisUserProcessingLock';
import { GetConversationState } from '../../src/application/use-cases/conversation/GetConversationState';
import { TransitionConversationState } from '../../src/application/use-cases/conversation/TransitionConversationState';
import { ValidateConversationSnapshot } from '../../src/application/services/semantic-router/ValidateConversationSnapshot';
import { ProjectSemanticRouterInput } from '../../src/application/services/semantic-router/ProjectSemanticRouterInput';
import {
  ObserveSemanticRouting,
  type SemanticRoutingObservation,
} from '../../src/application/services/semantic-router/ObserveSemanticRouting';
import {
  Sha256SemanticRoutingPolicy,
  type SemanticRoutingMode,
  type SemanticRoutingPolicy,
} from '../../src/application/services/semantic-router/runtime-policy';
import { CurrentDeterministicRoutingPolicy } from '../../src/application/services/semantic-router/deterministic-routing';
import { ClassifyFreeTextExpenseIntent } from '../../src/application/use-cases/conversation/ClassifyFreeTextExpenseIntent';
import { SendExpenseGuidance } from '../../src/application/use-cases/conversation/SendExpenseGuidance';
import { SendImmediateAcknowledgement } from '../../src/application/use-cases/conversation/SendImmediateAcknowledgement';
import { RouteIncomingMessage } from '../../src/application/use-cases/conversation/RouteIncomingMessage';
import { HandleUnsupportedMessage } from '../../src/application/use-cases/conversation/HandleUnsupportedMessage';
import { ResolveUserIdentityUseCase } from '../../src/application/use-cases/user/ResolveUserIdentity';
import { RegisterExpenseUseCase } from '../../src/application/use-cases/expense/RegisterExpense';
import { CompleteExpenseClarification } from '../../src/application/use-cases/expense/CompleteExpenseClarification';
import { CorrectExpenseUseCase } from '../../src/application/use-cases/expense/CorrectExpenseUseCase';
import { QueuePendingExpense } from '../../src/application/use-cases/expense/QueuePendingExpense';
import { ListExpenseCategories } from '../../src/application/use-cases/expense/ListExpenseCategories';
import { DrizzleUserCategoryRepository } from '../../src/infrastructure/db/repositories/DrizzleUserCategoryRepository';
import { DispatchExpenseSemanticAction } from '../../src/application/use-cases/expense/DispatchExpenseSemanticAction';
import { GenerateExpenseSummaryUseCase } from '../../src/application/use-cases/expense/GenerateExpenseSummaryUseCase';
import { AdvancePendingExpense } from '../../src/application/use-cases/expense/AdvancePendingExpense';
import { CancelExpenseRegistrationUseCase } from '../../src/application/use-cases/expense/CancelExpenseRegistrationUseCase';
import { ResolveExpenseSummaryActionUseCase } from '../../src/application/use-cases/expense/ResolveExpenseSummaryActionUseCase';
import { ResolveExpenseReviewReplyUseCase } from '../../src/application/use-cases/expense/ResolveExpenseReviewReplyUseCase';
import { processIncomingMessageJob } from '../../src/interfaces/workers/incomingMessage.worker';
import {
  processMessageJob,
  type MessageWorkerDeps,
} from '../../src/interfaces/workers/message.worker';
import {
  registerTelegramWebhook,
  type TelegramWebhookDeps,
} from '../../src/interfaces/http/routes/telegram.webhook';
import type { IncomingMessageJobData } from '../../src/application/ports/IncomingMessageJob';
import type { ProcessMessageJobData } from '../../src/application/ports/ProcessMessageJob';
import type { MessagingOutputPort } from '../../src/application/ports/output/messaging.port';
import type { ExpenseSummary } from '../../src/application/dtos/expense-summary.dto';
import type { ExpenseReviewBinding } from '../../src/domain/value-objects/expense-review-binding';
import type { LLMPort, SpreadsheetPortFactory } from '../../src/domain/ports/services';
import type { SemanticRouterPort } from '../../src/domain/ports/SemanticRouterPort';
import type { ConversationDecision } from '../../src/domain/value-objects/conversation-decision';

const WEBHOOK_SECRET = 'expense-flow-secret';
const EXTERNAL_ID = '34600111222';
const MERCADONA_MESSAGE =
  'Fecha: 11 sept 2026, 21:09\nComercio: Mercadona\nImporte: 16,55\u00a0€\nTarjeta: CREDITO SANTANDER\nNombre: Mercadona\nTransacción: Mercadona';
const REPORTED_RECEIPT =
  'Fecha : 24 Nov 2026 at 17:12\nComercio: Mercadona\nImporte: 13,79 €\nTarjeta:CREDITO SANTANDER\nNombre: Mercadona\nTransacción: Mercadon';
const ROUTER_METADATA = {
  provider: 'openai',
  model: 'gpt-4o-mini-2024-07-18',
  promptVersion: 'semantic-openai-v14',
  contractVersion: 'semantic-contract-v12' as const,
  latencyMs: 11,
  inputTokens: 18,
  outputTokens: 4,
};

type Database = PostgresJsDatabase<typeof schema>;

interface ExpenseFlowHarness {
  readonly userId: string;
  readonly deps: MessageWorkerDeps;
  readonly stateRepo: DrizzleConversationStateRepository;
  readonly expenseRepo: DrizzleExpenseRecordRepository;
  readonly queueRepo: DrizzleExpenseQueueRepository;
  readonly routerDecide: Mock<SemanticRouterPort['decide']>;
  readonly extractExpense: Mock<LLMPort['extractExpense']>;
  readonly interpretCorrection: Mock<LLMPort['interpretCorrection']>;
  readonly appendRow: ReturnType<typeof vi.fn>;
  readonly deleteRow: ReturnType<typeof vi.fn>;
  readonly messages: string[];
  readonly summaries: Array<{ summary: ExpenseSummary; binding: ExpenseReviewBinding }>;
  readonly observations: SemanticRoutingObservation[];
  readonly errors: ReturnType<typeof vi.fn>;
  readonly policy: SemanticRoutingPolicy;
  readonly setMode: (mode: SemanticRoutingMode) => void;
}

// Real Postgres/Redis webhook-to-worker flows exceed the 5000 ms default under full-suite load.
const SUITE = 'Integration :: semantic router expense flows';
describe.skipIf(!isDockerAvailable())(SUITE, { timeout: 20_000 }, () => {
  let postgresContainer: StartedPostgreSqlContainer;
  let redisContainer: StartedTestContainer;
  let sql: postgres.Sql;
  let redis: Redis;
  let db: Database;

  beforeAll(async () => {
    [postgresContainer, redisContainer] = await Promise.all([
      startDbContainer(),
      new GenericContainer('redis:7-alpine').withExposedPorts(6379).start(),
    ]);
    sql = postgres(getConnectionString(postgresContainer), { max: 6, onnotice: () => undefined });
    await runMigrations(sql);
    db = drizzle(sql, { schema });
    redis = new Redis(redisContainer.getMappedPort(6379), redisContainer.getHost(), {
      maxRetriesPerRequest: 1,
    });
  }, 120_000);

  beforeEach(async () => {
    await redis.flushdb();
    await sql.unsafe('truncate table users cascade');
  });

  it('answers exact option recovery without an active choice without creating one or calling the model', async () => {
    const h = await buildHarness();
    const before = await h.stateRepo.findByUserId(h.userId);
    await deliverWebhookAndProcess(h, '/opciones', 98500);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.messages.at(-1)).toContain('No hay una lista de categorías o subcategorías pendiente');
    expect(h.routerDecide).not.toHaveBeenCalled();
    expect(h.extractExpense).not.toHaveBeenCalled();
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it('answers category queries from idle before OAuth without starting an expense', async () => {
    const h = await buildHarness();
    h.deps.accessRequests = {
      findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
    } as never;
    h.deps.requestAccess = { execute: vi.fn() } as never;
    const getValidAccessToken = vi.fn().mockRejectedValue(new Error('must not refresh'));
    h.deps.oauthAdmission = { getValidAccessToken } as never;
    const before = await h.stateRepo.findByUserId(h.userId);
    const config = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
    for (const [index, text] of ['¿Qué categorías tengo?', 'Mostrame mis categorías'].entries()) {
      await deliverWebhookAndProcess(h, text, 97110 + index);
      expect(h.messages.at(-1)).toContain('No tenés categorías activas');
      expect(h.messages.at(-1)).not.toContain('cancelar');
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    }
    expect(await h.deps.spreadsheetConfigRepository.findByUserId(h.userId)).toEqual(config);
    expect(getValidAccessToken).not.toHaveBeenCalled();
    expect(h.extractExpense).not.toHaveBeenCalled();
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.deleteRow).not.toHaveBeenCalled();
    expect(h.observations.filter((o) => o.toolDispatched)).toHaveLength(2);
  });

  it('keeps idle unchanged when a category reply cannot be delivered', async () => {
    const h = await buildHarness();
    const before = await h.stateRepo.findByUserId(h.userId);
    vi.spyOn(h.deps.messagingAdapters.telegram, 'sendMessage').mockResolvedValue({
      status: 'failure',
      errorCode: 'test_delivery',
    });
    await deliverWebhookAndProcess(h, '¿Qué categorías tengo?', 97120);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.observations.at(-1)).toMatchObject({
      toolDispatched: true,
      toolResultCode: 'empty',
      deliveryOutcome: 'failure',
    });
    expect(h.extractExpense).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'answers both destination paraphrases from idle/review without OAuth (review=%s)',
    async (reviewing) => {
      const h = await buildHarness();
      if (reviewing) {
        await deliverWebhookAndProcess(h, 'Restaurante 10 EUR', 97200);
        await h.queueRepo.enqueue(h.userId, 'Farmacia 8 EUR', 'telegram');
      }
      const config = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      const before = await h.stateRepo.findByUserId(h.userId);
      const queue = await h.queueRepo.findByUserId(h.userId);
      for (const [index, text] of [
        '¿Qué hoja estoy usando?',
        '¿A qué planilla van mis gastos?',
      ].entries()) {
        await deliverWebhookAndProcess(h, text, 97201 + index);
        expect(h.messages.at(-1)).toContain(
          `archivo «${config!.fileName}», hoja «${config!.sheetName}»`,
        );
        expect(h.messages.at(-1)).toContain('no verifica el acceso');
        expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
        expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queue);
      }
      expect(await h.deps.spreadsheetConfigRepository.findByUserId(h.userId)).toEqual(config);
      expect(h.observations.filter((o) => o.proposedAction === 'get_current_destination')).toEqual([
        expect.objectContaining({ toolDispatched: true, toolResultCode: 'available' }),
        expect.objectContaining({ toolDispatched: true, toolResultCode: 'available' }),
      ]);
      expect(JSON.stringify(h.observations)).not.toContain(config!.fileName);
      expect(h.appendRow).not.toHaveBeenCalled();
      if (reviewing) {
        await deliverWebhookAndProcess(h, 'El importe era 12 euros', 97210);
        const old = before!.statePayload!.reviewBinding as ExpenseReviewBinding;
        await processMessageJob(callbackJob(h, old, 'destination-old', futureTimestamp()), h.deps);
        expect(h.appendRow).not.toHaveBeenCalled();
        const current = h.summaries.at(-1)!.binding;
        h.routerDecide.mockRejectedValue(new Error('router unavailable'));
        const calls = h.routerDecide.mock.calls.length;
        const confirm = callbackJob(h, current, 'destination-save', futureTimestamp());
        await processMessageJob(confirm, h.deps);
        await processMessageJob(confirm, h.deps);
        expect(h.routerDecide).toHaveBeenCalledTimes(calls);
        expect(h.appendRow).toHaveBeenCalledOnce();
        expect(await h.expenseRepo.findLatestByUserId(h.userId)).toMatchObject({ monto: 12 });
      } else expect(h.extractExpense).not.toHaveBeenCalled();
    },
  );

  it.each(['zero', 'high'] as const)(
    'preserves the pending %s stage across both read-only queries',
    async (stage) => {
      const h = await buildHarness();
      await deliverWebhookAndProcess(h, 'Restaurante 10 EUR', 97300);
      const review = (await h.stateRepo.findByUserId(h.userId))!;
      await h.stateRepo.transition({
        userId: h.userId,
        expected: {
          revision: review.revision,
          currentState: 'EXPENSE_REVIEW',
          expiry: 'unexpired',
        },
        nextState: 'EXPENSE_REVIEW',
        expiresAt: review.expiresAt,
        payload: {
          ...review.statePayload,
          ...(stage === 'zero'
            ? {
                awaitingZeroConfirmation: true,
                extracted: { ...(review.statePayload!.extracted as object), monto: 0 },
              }
            : { pendingHighAmountConfirmation: true }),
        },
      });
      const before = await h.stateRepo.findByUserId(h.userId);
      for (const [index, text] of ['¿Qué categorías tengo?', '¿Qué hoja estoy usando?'].entries()) {
        await deliverWebhookAndProcess(h, text, 97301 + index);
        expect(h.messages.at(-1)).toContain(stage === 'zero' ? 'importe cero' : 'importe alto');
        expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      }
      expect(h.summaries).toHaveLength(1);
      expect(h.appendRow).not.toHaveBeenCalled();
    },
  );

  it('distinguishes missing configuration from a read failure without starting setup', async () => {
    const h = await buildHarness();
    const before = await h.stateRepo.findByUserId(h.userId);
    await db
      .update(schema.spreadsheetConfigs)
      .set({ isActive: false })
      .where(eq(schema.spreadsheetConfigs.userId, h.userId));
    await deliverWebhookAndProcess(h, '¿Qué hoja estoy usando?', 97400);
    expect(h.messages.at(-1)).toContain('Todavía no tenés una hoja');
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    vi.spyOn(h.deps.spreadsheetConfigRepository, 'findByUserId').mockRejectedValue(
      new Error('read unavailable'),
    );
    await deliverWebhookAndProcess(h, '¿Qué hoja estoy usando?', 97401);
    expect(h.messages.at(-1)).toContain('No pude consultar tus datos');
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.extractExpense).not.toHaveBeenCalled();
  });

  it('clarifies combined queries and mixed financial requests without either dispatch', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, 'Restaurante 10 EUR', 97500);
    const before = await h.stateRepo.findByUserId(h.userId);
    for (const [index, text] of [
      '¿Qué categorías tengo y qué hoja uso?',
      'Sí, guardalo y decime qué hoja uso',
      'No quiero cancelar',
    ].entries())
      await deliverWebhookAndProcess(h, text, 97501 + index);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.observations.some((o) => o.toolDispatched)).toBe(false);
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.deleteRow).not.toHaveBeenCalled();
  });

  it('preserves idle on router failure without consulting OAuth or starting setup', async () => {
    const h = await buildHarness();
    h.deps.accessRequests = {
      findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
    } as never;
    h.deps.requestAccess = { execute: vi.fn() } as never;
    const getValidAccessToken = vi.fn().mockRejectedValue(new Error('must not refresh'));
    h.deps.oauthAdmission = { getValidAccessToken } as never;
    h.routerDecide.mockRejectedValue(new Error('router unavailable'));
    const before = await h.stateRepo.findByUserId(h.userId);
    await deliverWebhookAndProcess(h, '¿Qué hoja estoy usando?', 97520);
    expect(h.messages.at(-1)).toContain('Podés volver a preguntar');
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(getValidAccessToken).not.toHaveBeenCalled();
    expect(h.extractExpense).not.toHaveBeenCalled();
    expect(h.observations.at(-1)).toMatchObject({ policyOutcome: 'router_failure' });
  });

  it('does not deliver personal data after losing actual Redis ownership during a read', async () => {
    const h = await buildHarness();
    const before = await h.stateRepo.findByUserId(h.userId);
    const configs = h.deps.spreadsheetConfigRepository;
    const find = configs.findByUserId.bind(configs);
    vi.spyOn(configs, 'findByUserId').mockImplementationOnce(async (userId) => {
      const config = await find(userId);
      await redis.set('process-message:lock:' + h.userId, 'query-successor', 'PX', 60000);
      return config;
    });
    await deliverWebhookAndProcess(h, '¿Qué hoja estoy usando?', 97530);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.messages.join('\n')).not.toContain('Tu destino configurado');
    expect(await redis.get('process-message:lock:' + h.userId)).toBe('query-successor');
    expect(h.observations.at(-1)).toMatchObject({
      toolDispatched: true,
      toolResultCode: 'lease_lost',
      deliveryOutcome: 'failure',
    });
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.extractExpense).not.toHaveBeenCalled();
  });

  it('rejects a same-ID destination edit observed during lookup', async () => {
    const h = await buildHarness();
    const before = await h.stateRepo.findByUserId(h.userId);
    const configs = h.deps.spreadsheetConfigRepository;
    const find = configs.findByUserId.bind(configs);
    vi.spyOn(configs, 'findByUserId').mockImplementationOnce(async (userId) => {
      const config = await find(userId);
      await db
        .update(schema.spreadsheetConfigs)
        .set({ sheetName: 'Replaced sheet' })
        .where(eq(schema.spreadsheetConfigs.userId, userId));
      return config;
    });
    await deliverWebhookAndProcess(h, '¿Qué hoja estoy usando?', 97540);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.messages.join('\n')).not.toContain('Tu destino configurado');
    expect(h.observations.at(-1)).toMatchObject({
      toolDispatched: true,
      toolResultCode: 'stale_context',
    });
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  afterAll(async () => {
    if (redis) redis.disconnect();
    if (sql) await sql.end();
    await Promise.all([
      postgresContainer ? stopDbContainer(postgresContainer) : Promise.resolve(),
      redisContainer ? redisContainer.stop() : Promise.resolve(),
    ]);
  });

  async function buildHarness(initialMode: SemanticRoutingMode = 'enabled', accessApproval = true) {
    const user = await createUser(db, { defaultCurrency: 'EUR' });
    await createMessagingIdentity(db, { userId: user.userId, externalId: EXTERNAL_ID });
    await createConversationState(db, { userId: user.userId });
    const spreadsheet = await createSpreadsheetConfig(db, {
      userId: user.userId,
      categoriesConfirmedAt: new Date(),
    });

    const stateRepo = new DrizzleConversationStateRepository(db);
    const userRepo = new DrizzleUserRepository(db, redis);
    const profileRepo = new DrizzleUserProfileRepository(userRepo);
    const spreadsheetConfigRepo = new DrizzleSpreadsheetConfigRepository(db);
    const columnMappingRepo = new DrizzleColumnMappingRepository(db);
    const expenseRepo = new DrizzleExpenseRecordRepository(db);
    const queueRepo = new DrizzleExpenseQueueRepository(db);
    const operationLogRepo = new DrizzleOperationLogRepository(db);
    const categoryRepo = new DrizzleUserCategoryRepository(db);
    const categoryVocabularyRepo = new DrizzleCategoryVocabularyRepository(db);
    const categoryClassifier = new ClassifyExpenseCategory(
      new DrizzleCategoryKeywordVocabularyRepository(spreadsheetConfigRepo, categoryRepo),
      categoryVocabularyRepo,
      new CategoryFallbackMapper(),
      new SubcategoryFallbackMatcher(),
      0.6,
    );
    await columnMappingRepo.upsertMany([
      mapping(spreadsheet.id, 'monto', 0),
      mapping(spreadsheet.id, 'moneda', 1),
      mapping(spreadsheet.id, 'fecha', 2),
      mapping(spreadsheet.id, 'concepto', 3),
      mapping(spreadsheet.id, 'medio_pago', 4),
    ]);

    const messages: string[] = [];
    const summaries: Array<{ summary: ExpenseSummary; binding: ExpenseReviewBinding }> = [];
    const observations: SemanticRoutingObservation[] = [];
    const errors = vi.fn();
    const messaging: MessagingOutputPort = {
      sendMessage: vi.fn((_externalId: string, text: string) => {
        messages.push(text);
        return Promise.resolve({ status: 'success' as const });
      }),
    };
    const appendRow = vi.fn().mockResolvedValue({ sheet: 'Gastos', row: 7 });
    const deleteRow = vi.fn().mockResolvedValue(undefined);
    const spreadsheetPortFactory = {
      create: vi.fn(() => ({ appendRow, deleteRow })),
    } as unknown as SpreadsheetPortFactory;
    const extractExpense = vi.fn<LLMPort['extractExpense']>((rawMessage) =>
      Promise.resolve(extractedFor(rawMessage)),
    );
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>((rawMessage) =>
      Promise.resolve({
        intent: 'correction',
        changedFields: rawMessage.includes('25') || rawMessage.includes('12') ? ['monto'] : [],
        monto: rawMessage.includes('25') ? 25 : rawMessage.includes('12') ? 12 : null,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    );
    const llm: LLMPort = {
      extractExpense,
      interpretCorrection,
      generateResponse: vi.fn(),
    };
    const transitionState = new TransitionConversationState(stateRepo);
    const registerExpense = new RegisterExpenseUseCase(
      llm,
      spreadsheetPortFactory,
      expenseRepo,
      spreadsheetConfigRepo,
      columnMappingRepo,
      categoryRepo,
      categoryVocabularyRepo,
      transitionState,
      operationLogRepo,
      profileRepo,
      categoryClassifier,
      {
        getValidAccessToken: vi.fn().mockResolvedValue({
          accessToken: 'integration-token',
          expiresAt: new Date('2099-01-01T00:00:00.000Z'),
          refreshed: false,
        }),
        forceRefreshAccessToken: vi.fn(),
      },
    );
    const completeClarification = new CompleteExpenseClarification(registerExpense);
    const correctExpense = new CorrectExpenseUseCase({
      llm,
      classifier: categoryClassifier,
      expenseRepo,
      spreadsheetConfigRepo,
      categoryVocabularyRepo,
      transitionState,
    });
    const queuePendingExpense = new QueuePendingExpense(queueRepo, (id) =>
      transitionState.assertExecutionIsCurrent(id),
    );
    const snapshotValidator = new ValidateConversationSnapshot(stateRepo, (userId) =>
      transitionState.isExecutionCurrent(userId),
    );
    const modes: Record<string, SemanticRoutingMode> = {
      SETTINGS_MENU: initialMode,
      SETTINGS_FILE: initialMode,
      SETTINGS_SHEET: initialMode,
      SETTINGS_MAPPING: initialMode,
      SETTINGS_CATEGORIES: initialMode,
      IDLE: initialMode,
      EXPENSE_RECEIVING: initialMode,
      EXPENSE_CLARIFYING: initialMode,
      EXPENSE_REVIEW: initialMode,
      EXPENSE_CORRECTING: initialMode,
    };
    const policy = new Sha256SemanticRoutingPolicy({
      stateModes: modes,
      cohortPercent: 100,
      shadowSamplePercent: 100,
      cohortSeed: 'expense-flow-integration',
    });
    const routerDecide = vi.fn<SemanticRouterPort['decide']>((input) =>
      Promise.resolve({
        status: 'proposed' as const,
        decision: semanticDecision(input.state, input.rawMessage),
        metadata: ROUTER_METADATA,
      }),
    );
    const observeSemanticRouting = new ObserveSemanticRouting({
      queryActionAvailable: true,
      policy,
      projector: new ProjectSemanticRouterInput(),
      router: { decide: routerDecide } satisfies SemanticRouterPort,
      snapshotValidator,
      telemetry: { record: (observation) => observations.push(observation) },
    });
    const dispatchExpenseSemanticAction = new DispatchExpenseSemanticAction({
      snapshotValidator,
      transitionState,
      registerExpense,
      completeClarification,
      correctExpense,
      queuePendingExpense,
    });
    const generateExpenseSummary = new GenerateExpenseSummaryUseCase(expenseRepo, transitionState);
    const presenterFactory = (output: MessagingOutputPort, chatId: string) => ({
      presentSummary: async (summary: ExpenseSummary, binding: ExpenseReviewBinding) => {
        summaries.push({ summary, binding });
        return output.sendMessage(
          chatId,
          `REVIEW ${summary.date} ${summary.amount} ${summary.currency}`,
        );
      },
      showTimeoutWarning: () => Promise.resolve(undefined),
      notifyCancellation: () => Promise.resolve(undefined),
      requestHighAmountConfirmation: () => Promise.resolve({ status: 'success' as const }),
    });
    const advancePendingExpense = new AdvancePendingExpense({
      expenseQueueRepository: queueRepo,
      registerExpense,
      generateExpenseSummary,
      messagingPort: messaging,
      expenseSummaryPresenterFactory: presenterFactory,
    });
    const cancelExpenseRegistration = new CancelExpenseRegistrationUseCase({
      transitionState,
      messagingPort: messaging,
      advancePendingExpense,
    });
    const resolveExpenseSummaryAction = new ResolveExpenseSummaryActionUseCase({
      registerExpense,
      transitionState,
      messagingPort: messaging,
      cancelExpenseRegistration,
      operationLogRepo,
      advancePendingExpense,
    });
    const choiceCommit = new DrizzleExpenseCategoryChoiceCommit(db);
    const resolveExpenseCategoryChoice = new ResolveExpenseCategoryChoice({
      transitionState,
      commit: choiceCommit,
      configs: spreadsheetConfigRepo,
      snapshotValidator,
    });
    const requestExpenseChoiceControls = new RequestExpenseChoiceControls({
      users: userRepo,
      configs: spreadsheetConfigRepo,
      snapshotValidator,
      transitionState,
      commit: choiceCommit,
      resolveChoice: resolveExpenseCategoryChoice,
      cancelExpense: cancelExpenseRegistration,
      naturalSelectionAvailable: (userId, kind) =>
        observeSemanticRouting.canOfferExpenseChoiceSelection(userId, kind),
      presenter: new TelegramExpenseChoicePresenter({
        sendMessageWithInlineKeyboard: (id, text) => messaging.sendMessage(id, text),
      }),
    });
    const dispatchExpenseChoiceSelection = new DispatchExpenseChoiceSelection({
      users: userRepo,
      snapshotValidator,
      resolver: new ResolveOptionReference(),
      resolveChoice: resolveExpenseCategoryChoice,
    });
    const resolveExpenseReviewReply = new ResolveExpenseReviewReplyUseCase({
      resolveExpenseSummaryAction,
      correctExpense,
      queuePendingExpense,
      expenseQueueRepository: queueRepo,
    });
    const classifier = new ClassifyFreeTextExpenseIntent();
    const deps = {
      redis,
      logger: { error: errors },
      userProcessingLock: new RedisUserProcessingLock(redis),
      registerExpense,
      queuePendingExpense,
      classifyFreeTextExpenseIntent: classifier,
      deterministicRoutingPolicy: new CurrentDeterministicRoutingPolicy(classifier),
      observeSemanticRouting,
      requestExpenseReviewControls: new RequestExpenseReviewControls({
        users: userRepo,
        snapshotValidator,
        generateSummary: generateExpenseSummary,
        presenter: (id) => presenterFactory(messaging, id),
      }),
      listExpenseCategories: new ListExpenseCategories({
        users: userRepo,
        configs: spreadsheetConfigRepo,
        categories: categoryRepo,
        snapshotValidator,
        logger: { error: errors },
      }),
      getCurrentSpreadsheetDestination: new GetCurrentSpreadsheetDestination({
        users: userRepo,
        configs: spreadsheetConfigRepo,
        snapshotValidator,
        logger: { error: errors },
      }),
      getContextualHelp: new GetContextualHelp({
        users: userRepo,
        configs: spreadsheetConfigRepo,
        settings: new GetSpreadsheetSettings(
          new DrizzleOAuthTokenRepository(db),
          spreadsheetConfigRepo,
        ),
        snapshotValidator,
        capabilities: {
          googleSettings: true,
          catalogs: true,
          emailReplacement: false,
          accountDeletion: false,
          accessApproval,
        },
        logger: { error: errors },
      }),
      dispatchExpenseSemanticAction,
      completeExpenseClarification: completeClarification,
      sendGuidance: new SendExpenseGuidance(messaging),
      correctExpense,
      resolveExpenseCategoryChoice,
      requestExpenseChoiceControls,
      dispatchExpenseChoiceSelection,
      generateExpenseSummary,
      resolveExpenseSummaryAction,
      cancelExpenseRegistration,
      cancelConversationFlow: { execute: vi.fn() },
      spreadsheetConfigRepository: spreadsheetConfigRepo,
      resolveExpenseReviewReply,
      undoLastExpense: new UndoLastExpenseUseCase(
        spreadsheetPortFactory,
        expenseRepo,
        spreadsheetConfigRepo,
        operationLogRepo,
        {
          getValidAccessToken: vi.fn().mockResolvedValue({
            accessToken: 'integration-token',
            expiresAt: new Date('2099-01-01'),
            refreshed: false,
          }),
          forceRefreshAccessToken: vi.fn(),
        },
        transitionState,
        { error: errors } as never,
      ),
      getConversationState: new GetConversationState(stateRepo),
      transitionState,
      recoverCorruptedState: { execute: vi.fn() },
      userRepo,
      messagingAdapters: { telegram: messaging, whatsapp: messaging },
      expenseSummaryPresenterFactory: presenterFactory,
    } as unknown as MessageWorkerDeps;

    return {
      userId: user.userId,
      deps,
      stateRepo,
      expenseRepo,
      queueRepo,
      routerDecide,
      extractExpense,
      interpretCorrection,
      appendRow,
      deleteRow,
      messages,
      summaries,
      observations,
      errors,
      policy,
      setMode: (mode: SemanticRoutingMode) => {
        for (const stateName of Object.keys(modes)) modes[stateName] = mode;
      },
    } satisfies ExpenseFlowHarness;
  }

  function wireSettings(h: ExpenseFlowHarness, paymentFixture = false) {
    const transition = h.deps.transitionState;
    const validator = new ValidateConversationSnapshot(h.stateRepo, (id) =>
      transition.isExecutionCurrent(id),
    );
    const messaging = h.deps.messagingAdapters.telegram;
    const token = vi.fn().mockResolvedValue({ accessToken: 'settings-test-token' });
    const readPayments = vi.fn().mockResolvedValue(['Visa']);
    const listSheets = vi.fn().mockResolvedValue([
      { name: 'Actual', index: 0 },
      { name: 'Nueva', index: 1 },
    ]);
    const flow = new SettingsDestinationFlow({
      configRepository: h.deps.spreadsheetConfigRepository,
      cloudStorage: {
        listRecentSpreadsheets: () =>
          Promise.resolve([
            { id: 'new-file', name: 'Viaje' },
            { id: 'other-file', name: 'Casa' },
          ]),
        searchSpreadsheets: () =>
          Promise.resolve([{ id: 'searched-file', name: 'Viaje encontrado' }]),
        validateFileAccess: () => Promise.resolve({ kind: 'accessible' }),
      },
      authorizeFileInteraction: async ({
        userId,
        externalId,
        channel,
      }: {
        userId: string;
        externalId: string;
        channel: 'telegram' | 'whatsapp';
      }) => (await h.deps.userRepo.findByMessagingIdentity(channel, externalId))?.userId === userId,
      mappingRepository: new DrizzleColumnMappingRepository(db),
      spreadsheetPortFactory: { create: () => ({ listSheets, getUniqueValues: readPayments }) },
      accessPortFactory: {
        create: () => ({
          validateSpreadsheetAccess: () =>
            Promise.resolve({
              kind: 'success',
              preview: {
                rows: [
                  {
                    index: 1,
                    values: paymentFixture
                      ? ['Pago', 'Amount', 'Category']
                      : ['Amount', 'Category'],
                  },
                  { index: 2, values: paymentFixture ? ['Visa', 20, 'Comida'] : [20, 'Comida'] },
                ],
              },
            }),
        }),
      },
      headerDetector: { detectHeaderRow: () => Promise.resolve(1) },
      columnInference: {
        infer: () =>
          Promise.resolve({
            mappings: [
              {
                gasttoField: 'monto',
                columnIndex: paymentFixture ? 1 : 0,
                columnHeader: 'Amount',
                confidence: 'alta',
              },
              {
                gasttoField: 'categoria',
                columnIndex: paymentFixture ? 2 : 1,
                columnHeader: 'Category',
                confidence: 'alta',
              },
            ],
          }),
      },
      categoryReaderFactory: {
        create: () => ({ readCategories: () => Promise.resolve(['Comida']) }),
      },
      categoryHierarchyReaderFactory: {},
      tokenService: { getValidAccessToken: token },
      detectPaymentMethods: paymentFixture
        ? new DetectPaymentMethods({
            tokenService: { getValidAccessToken: token },
            spreadsheetPortFactory: { create: () => ({ getUniqueValues: readPayments }) },
          } as unknown as ConstructorParameters<typeof DetectPaymentMethods>[0])
        : {
            execute: () => Promise.resolve({ names: ['Tarjeta'], columnMapped: false }),
          },
      activation: new DrizzleSettingsConfigurationActivation(db, (id) =>
        transition.isExecutionCurrent(id),
      ),
      transitionState: transition,
      snapshotValidator: validator,
      messaging,
    } as unknown as SettingsDestinationFlowDeps);
    const presenter = {
      present: vi.fn((input: { externalId: string; text: string }) =>
        messaging.sendMessage(input.externalId, input.text),
      ),
    };
    const controls = new RequestSettingsControls({
      users: h.deps.userRepo,
      configurations: h.deps.spreadsheetConfigRepository,
      validator,
      transition,
      presenter,
      describeCandidate: describeSettingsCandidate,
      menuOptions: () => [
        { position: 1, label: 'Estado de conexión' },
        ...(h.deps.startSettingsReauthorization
          ? [{ position: 2, label: 'Volver a autorizar Google' }]
          : []),
        { position: 3, label: 'Cambiar planilla' },
        { position: 4, label: 'Cambiar hoja' },
      ],
    });
    h.deps.requestSettingsControls = controls;
    h.deps.enterSpreadsheetSettings = new EnterSpreadsheetSettings(controls, transition);
    h.deps.dispatchSettingsInteraction = new DispatchSettingsInteraction(controls, flow);
    h.deps.settingsDestinationFlow = flow;
    h.deps.cancelConversationFlow = new CancelConversationFlow({
      transitionState: transition,
      spreadsheetConfigRepository: h.deps.spreadsheetConfigRepository,
      mappingCorrectionStateRepository: { load: vi.fn(), clear: vi.fn(), save: vi.fn() },
      logger: h.deps.logger,
    });
    const previous = h.routerDecide.getMockImplementation()!;
    h.routerDecide.mockImplementation((input) => {
      let decision: ConversationDecision | undefined;
      if (
        ['Quiero cambiar de hoja', 'Quiero cambiar de archivo', 'configuración'].includes(
          input.rawMessage,
        )
      )
        decision = { action: 'request_settings_entry' };
      else if (
        input.substep === 'settings-mapping' &&
        input.rawMessage === 'Medio de pago culumna 1'
      )
        decision = { action: 'edit_settings_mapping', field: 'medio_pago', columnReference: '1' };
      else if (input.substep === 'settings-mapping' && input.rawMessage === 'medio_pago=2')
        decision = { action: 'edit_settings_mapping', field: 'medio_pago', columnReference: '2' };
      else if (input.substep === 'settings-payment' && input.rawMessage === 'agregar Efectivo')
        decision = { action: 'edit_settings_draft', kind: 'payment_methods' };
      else if (
        input.substep === 'settings-mapping' &&
        ['fecha en "Pago"', 'Medio de pago en la columna "Pago"'].includes(input.rawMessage)
      )
        decision = {
          action: 'edit_settings_mapping',
          field: 'medio_pago',
          columnReference: 'Pago',
        };
      else if (input.state === 'SETTINGS_FILE' && input.rawMessage.startsWith('buscar '))
        decision = {
          action: 'find_settings_file',
          kind: 'search',
          userReference: input.rawMessage.slice(7),
        };
      else if (input.state === 'SETTINGS_FILE' && input.rawMessage.startsWith('https://'))
        decision = {
          action: 'find_settings_file',
          kind: 'link',
          userReference: input.rawMessage,
        };
      else if (input.state.startsWith('SETTINGS_'))
        decision = ['1', '2', '3', '4', 'Viaje', 'la segunda', 'sí', 'no'].includes(
          input.rawMessage,
        )
          ? { action: 'select_option', userReference: input.rawMessage }
          : { action: 'request_settings_controls', intent: 'confirm' };
      return decision
        ? Promise.resolve({ status: 'proposed', decision, metadata: ROUTER_METADATA })
        : previous(input);
    });
    return { controls, presenter, token, listSheets, readPayments };
  }

  async function settingsClick(
    h: ExpenseFlowHarness,
    verb: 'o' | 'c' | 'a' | 'x' | 'e',
    id: number,
    position?: number,
    reference?: string,
  ) {
    const state = await h.stateRepo.findByUserId(h.userId);
    const ref = reference ?? currentSettingsPresentation(state!)!.reference;
    await processChoiceCallback(h, `st1:${verb}:${ref}${position ? ':' + position : ''}`, id);
  }

  it.each(['file', 'sheet'] as const)(
    'grounds contextual payment mapping through webhook and guarded activation (%s)',
    async (origin) => {
      const h = await buildHarness();
      const wired = wireSettings(h, true);
      const original = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      const historical = await h.expenseRepo.create({
        userId: h.userId,
        spreadsheetId: original!.id,
        concepto: 'Historical fixture',
        monto: 10,
        moneda: 'EUR',
        categoria: null,
        categoryId: null,
        subcategoryId: null,
        subcategoria: null,
        fechaGasto: new Date('2026-01-01'),
        medioPago: null,
        sheetName: original!.sheetName,
        rowIndex: 7,
        categoriaConfidence: null,
        rawMessage: 'fixture',
        isDeleted: false,
        deletedAt: null,
      });
      await deliverWebhookAndProcess(
        h,
        origin === 'file' ? 'Quiero cambiar de archivo' : 'Quiero cambiar de hoja',
        99901,
      );
      await deliverWebhookAndProcess(h, origin === 'file' ? '3' : '4', 99902, true);
      if (origin === 'file') await deliverWebhookAndProcess(h, 'Viaje', 99903, true);
      await settingsClick(h, 'o', 99904, 2);
      if (origin === 'sheet') await settingsClick(h, 'o', 99905, 2);
      const before = (await h.stateRepo.findByUserId(h.userId))!;
      const old = currentSettingsPresentation(before)!.reference;
      const messagesBefore = h.messages.length;
      await deliverWebhookAndProcess(h, 'medio_pago=2', 99906, true);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      const replies = h.messages
        .slice(messagesBefore)
        .filter((text) => !text.includes('procesando'));
      expect(replies).toHaveLength(1);
      expect(replies[0]).toContain('ya está asociada');
      const beforeMismatchedField = h.messages.length;
      await deliverWebhookAndProcess(h, 'fecha en "Pago"', 99912, true);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(
        h.messages.slice(beforeMismatchedField).filter((text) => !text.includes('procesando')),
      ).toHaveLength(1);
      await deliverWebhookAndProcess(h, 'Medio de pago culumna 1', 99907, true);
      let edited = (await h.stateRepo.findByUserId(h.userId))!;
      expect(edited.statePayload?.mappings).toContainEqual({
        field: 'medio_pago',
        columnIndex: 0,
        columnHeader: 'Pago',
      });
      expect(h.routerDecide.mock.calls.at(-1)?.[0].rawMessage).toBe('Medio de pago culumna 1');
      const afterTypo = structuredClone(edited);
      await deliverWebhookAndProcess(h, 'Medio de pago en la columna "Pago"', 99913, true);
      edited = (await h.stateRepo.findByUserId(h.userId))!;
      expect(edited.revision).not.toBe(afterTypo.revision);
      expect(edited.statePayload?.mappings).toEqual(afterTypo.statePayload?.mappings);
      await settingsClick(h, 'c', 99908, undefined, old);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(edited);
      await settingsClick(h, 'c', 99909);
      const categories = await h.stateRepo.findByUserId(h.userId);
      wired.readPayments.mockRejectedValueOnce(new Error('private payment provider details'));
      const beforeReadFailure = h.messages.length;
      await settingsClick(h, 'c', 99914);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(categories);
      const failureReplies = h.messages
        .slice(beforeReadFailure)
        .filter((text) => !text.includes('procesando'));
      expect(failureReplies).toHaveLength(1);
      expect(failureReplies[0]).toContain('Continuar revisión');
      expect(failureReplies[0]).not.toContain('private payment provider details');
      expect(failureReplies[0]).not.toContain('Escribí confirmar');
      if (origin === 'sheet') wired.readPayments.mockResolvedValue([]);
      const beforePaymentReview = h.messages.length;
      await settingsClick(h, 'c', 99910);
      const paymentReplies = h.messages
        .slice(beforePaymentReview)
        .filter((text) => !text.includes('procesando'));
      expect(paymentReplies).toHaveLength(1);
      expect(paymentReplies[0]).toContain('columna 1 (Pago)');
      if (origin === 'sheet')
        expect(paymentReplies[0]).toContain('No se encontraron medios de pago');
      expect(wired.readPayments).toHaveBeenCalledWith(
        origin === 'file' ? 'new-file' : original!.fileId,
        0,
        'Nueva',
        2,
      );
      expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.id).toBe(
        original!.id,
      );
      const beforeCatalogEdit = (await h.stateRepo.findByUserId(h.userId))!;
      const beforeEditReplies = h.messages.length;
      await deliverWebhookAndProcess(h, 'agregar Efectivo', 99915, true);
      const catalogEdited = (await h.stateRepo.findByUserId(h.userId))!;
      expect(catalogEdited.statePayload?.mappings).toEqual(
        beforeCatalogEdit.statePayload?.mappings,
      );
      expect(catalogEdited.statePayload?.paymentMethods).toEqual(
        origin === 'file' ? ['Visa', 'Efectivo'] : ['Efectivo'],
      );
      expect(
        h.messages.slice(beforeEditReplies).filter((text) => !text.includes('procesando')),
      ).toHaveLength(1);
      expect(wired.readPayments).toHaveBeenCalledTimes(2);
      await settingsClick(
        h,
        'a',
        99916,
        undefined,
        currentSettingsPresentation(beforeCatalogEdit)!.reference,
      );
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(catalogEdited);
      expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.id).toBe(
        original!.id,
      );
      await settingsClick(h, 'a', 99911);
      const active = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      expect(
        await new DrizzleColumnMappingRepository(db).findBySpreadsheetId(active!.id),
      ).toContainEqual(expect.objectContaining({ GasttoField: 'medio_pago', columnIndex: 0 }));
      const methods = await db
        .select()
        .from(schema.userPaymentMethods)
        .where(eq(schema.userPaymentMethods.spreadsheetId, active!.id));
      expect(
        methods
          .filter((method) => method.isActive)
          .map((method) => method.displayName)
          .sort(),
      ).toEqual(origin === 'file' ? ['Efectivo', 'Visa'] : ['Efectivo']);
      const records = await db
        .select()
        .from(schema.expenseRecords)
        .where(eq(schema.expenseRecords.id, historical.id));
      expect(records[0]?.spreadsheetId).toBe(original!.id);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
    },
  );

  it('routes settings entry and the complete sheet change through text and current callbacks without financial writes', async () => {
    const h = await buildHarness();
    wireSettings(h);
    const original = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
    await deliverWebhookAndProcess(h, 'Quiero cambiar de hoja', 99001);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_MENU');
    await deliverWebhookAndProcess(h, '4', 99002, true);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_SHEET');
    await deliverWebhookAndProcess(h, 'la segunda', 99003, true);
    expect((await h.stateRepo.findByUserId(h.userId))?.statePayload?.sheetName).toBe('Nueva');
    await settingsClick(h, 'o', 99004, 2);
    await settingsClick(h, 'c', 99005);
    await settingsClick(h, 'c', 99006);
    const final = await h.stateRepo.findByUserId(h.userId);
    const reference = currentSettingsPresentation(final!)!.reference;
    expect(final?.statePayload?.stage).toBe('payment_methods');
    expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.id).toBe(
      original?.id,
    );
    const before = structuredClone(final);
    await deliverWebhookAndProcess(h, 'confirmar', 99007);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    const calls = h.routerDecide.mock.calls.length;
    h.setMode('off');
    h.routerDecide.mockRejectedValue(new Error('router unavailable'));
    await settingsClick(h, 'a', 99008);
    expect(h.routerDecide).toHaveBeenCalledTimes(calls);
    expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.sheetName).toBe(
      'Nueva',
    );
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('IDLE');
    await settingsClick(h, 'a', 99009, undefined, reference);
    expect(
      await db
        .select()
        .from(schema.spreadsheetConfigs)
        .where(eq(schema.spreadsheetConfigs.userId, h.userId)),
    ).toHaveLength(2);
    expect(h.messages.at(-1)).toContain('ya está aplicado');
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.deleteRow).not.toHaveBeenCalled();
  });

  it.each(['recent', 'search', 'link'] as const)(
    'completes file %s through real webhook/queue/state and commits once after failed notification',
    async (path) => {
      const h = await buildHarness();
      const settings = wireSettings(h);
      const original = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      const historical = await h.expenseRepo.create({
        userId: h.userId,
        spreadsheetId: original!.id,
        concepto: 'Historical fixture',
        monto: 10,
        moneda: 'EUR',
        categoria: null,
        categoryId: null,
        subcategoryId: null,
        subcategoria: null,
        fechaGasto: new Date('2026-01-01'),
        medioPago: null,
        sheetName: original!.sheetName,
        rowIndex: 7,
        categoriaConfidence: null,
        rawMessage: 'fixture',
        isDeleted: false,
        deletedAt: null,
      });
      await deliverWebhookAndProcess(h, 'Quiero cambiar de archivo', 99801);
      expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_MENU');
      await deliverWebhookAndProcess(h, '3', 99802, true);
      expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_FILE');
      if (path === 'search') {
        await deliverWebhookAndProcess(h, 'buscar Viaje', 99803, true);
        await deliverWebhookAndProcess(h, '1', 99804, true);
      } else if (path === 'link')
        await deliverWebhookAndProcess(
          h,
          'https://docs.google.com/spreadsheets/d/link-file/edit',
          99804,
          true,
        );
      else await deliverWebhookAndProcess(h, 'Viaje', 99804, true);
      expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_SHEET');
      const calls = h.routerDecide.mock.calls.length;
      h.setMode('off');
      h.routerDecide.mockRejectedValue(new Error('router unavailable'));
      await settingsClick(h, 'o', 99805, 2);
      expect((await h.stateRepo.findByUserId(h.userId))?.statePayload?.step).toBe('review');
      await settingsClick(h, 'c', 99806);
      await settingsClick(h, 'c', 99807);
      expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.id).toBe(
        original?.id,
      );
      const ref = currentSettingsPresentation(
        (await h.stateRepo.findByUserId(h.userId))!,
      )!.reference;
      const messaging = h.deps.messagingAdapters.telegram;
      const send = vi.spyOn(messaging, 'sendMessage');
      send.mockRejectedValueOnce(new Error('send after commit'));
      await settingsClick(h, 'a', 99808);
      const active = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      expect(active?.fileId).toBe(
        path === 'search' ? 'searched-file' : path === 'link' ? 'link-file' : 'new-file',
      );
      expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('IDLE');
      await settingsClick(h, 'a', 99809, undefined, ref);
      const versions = await db
        .select()
        .from(schema.spreadsheetConfigs)
        .where(eq(schema.spreadsheetConfigs.userId, h.userId));
      expect(versions).toHaveLength(2);
      expect(versions.filter((v) => v.isActive)).toHaveLength(1);
      expect(versions.find((v) => v.id === original?.id)?.fileId).toBe(original?.fileId);
      expect(await h.expenseRepo.findLatestByUserId(h.userId)).toEqual(historical);
      expect(h.routerDecide).toHaveBeenCalledTimes(calls);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
      expect(settings.token).toHaveBeenCalled();
    },
  );

  it.each(['file', 'sheet'] as const)(
    'recovers a local-only payment review without replaying catalog edits (%s)',
    async (origin) => {
      const h = await buildHarness();
      const wired = wireSettings(h, true);
      const original = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      await deliverWebhookAndProcess(
        h,
        origin === 'file' ? 'Quiero cambiar de archivo' : 'Quiero cambiar de hoja',
        99701,
      );
      await deliverWebhookAndProcess(h, origin === 'file' ? '3' : '4', 99702, true);
      if (origin === 'file') await deliverWebhookAndProcess(h, 'Viaje', 99703, true);
      await settingsClick(h, 'o', 99704, 2);
      if (origin === 'sheet') await settingsClick(h, 'o', 99705, 2);
      await settingsClick(h, 'c', 99706);
      const beforeReview = h.messages.length;
      await settingsClick(h, 'c', 99707);
      const reviews = h.messages.slice(beforeReview).filter((text) => !text.includes('procesando'));
      expect(reviews).toHaveLength(1);
      expect(reviews[0]).toContain('solo en Gastto');
      expect(reviews[0]).toContain('Volver otra vez');
      expect(wired.readPayments).not.toHaveBeenCalled();
      const previousFinal = (await h.stateRepo.findByUserId(h.userId))!;
      wired.presenter.present.mockResolvedValueOnce({
        status: 'failure',
        errorCode: 'test_delivery_failure',
      });
      await deliverWebhookAndProcess(h, 'agregar Efectivo', 99708, true);
      const updated = (await h.stateRepo.findByUserId(h.userId))!;
      expect(updated.statePayload?.paymentMethods).toEqual(['Efectivo']);
      expect(updated.statePayload?.mappings).toEqual(previousFinal.statePayload?.mappings);
      expect(currentSettingsPresentation(updated)).toBeNull();
      expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.id).toBe(
        original!.id,
      );
      await settingsClick(
        h,
        'a',
        99709,
        undefined,
        currentSettingsPresentation(previousFinal)!.reference,
      );
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(updated);
      await deliverWebhookAndProcess(h, '/ajustes', 99710, true);
      const recovered = (await h.stateRepo.findByUserId(h.userId))!;
      expect(recovered.expiresAt).toEqual(updated.expiresAt);
      expect(recovered.statePayload?.paymentMethods).toEqual(['Efectivo']);
      expect(recovered.statePayload?.mappings).toEqual(updated.statePayload?.mappings);
      const currentFinal = currentSettingsPresentation(recovered)!.reference;
      expect(currentSettingsPresentation(recovered)?.actions).toContain('a');
      await settingsClick(h, 'a', 99711);
      const active = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      expect(active!.id).not.toBe(original!.id);
      const methods = await db
        .select()
        .from(schema.userPaymentMethods)
        .where(eq(schema.userPaymentMethods.spreadsheetId, active!.id));
      expect(
        methods.filter((method) => method.isActive).map((method) => method.displayName),
      ).toEqual(['Efectivo']);
      expect(
        await new DrizzleColumnMappingRepository(db).findBySpreadsheetId(active!.id),
      ).not.toContainEqual(expect.objectContaining({ GasttoField: 'medio_pago' }));
      await settingsClick(h, 'a', 99712, undefined, currentFinal);
      expect((await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))?.id).toBe(
        active!.id,
      );
      expect(wired.readPayments).not.toHaveBeenCalled();
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
    },
  );

  it('blocks settings during review, does not retain entry and requires a fresh idle request', async () => {
    const h = await buildHarness();
    wireSettings(h);
    await deliverWebhookAndProcess(h, 'Taxi 20 euros TC', 99101);
    await deliverWebhookAndProcess(h, 'Taxi 20 euros TC', 99102);
    await deliverWebhookAndProcess(h, 'Taxi 20 euros TC', 99103);
    expect(await h.queueRepo.findByUserId(h.userId)).toHaveLength(2);
    const queued = await h.queueRepo.findByUserId(h.userId);
    const before = await h.stateRepo.findByUserId(h.userId);
    expect(before?.currentState).toBe('EXPENSE_REVIEW');
    await deliverWebhookAndProcess(h, 'Quiero cambiar de hoja', 99104);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.messages.at(-1)).toContain('volvé a pedir');
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queued);
    await deliverWebhookAndProcess(h, '/cancelar', 99105);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('EXPENSE_REVIEW');
    await deliverWebhookAndProcess(h, 'Quiero cambiar de hoja', 99106);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('EXPENSE_REVIEW');
    await deliverWebhookAndProcess(h, '/cancelar', 99107);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('EXPENSE_REVIEW');
    await deliverWebhookAndProcess(h, '/cancelar', 99108);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('IDLE');
    await deliverWebhookAndProcess(h, 'Quiero cambiar de hoja', 99109);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_MENU');
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it('recovers idle entry without a model and rejects unseen or superseded controls', async () => {
    const h = await buildHarness('off');
    const settings = wireSettings(h);
    settings.presenter.present.mockResolvedValueOnce({
      status: 'failure',
      errorCode: 'test-delivery',
    });
    await deliverWebhookAndProcess(h, '/ajustes', 99201);
    const unseen = (await h.stateRepo.findByUserId(h.userId))!.statePayload!
      .settingsPresentation as { reference: string };
    await settingsClick(h, 'e', 99202, undefined, unseen.reference);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('IDLE');
    await deliverWebhookAndProcess(h, '/ajustes', 99203);
    const current = currentSettingsPresentation((await h.stateRepo.findByUserId(h.userId))!)!;
    await settingsClick(h, 'e', 99204, undefined, unseen.reference);
    expect(
      currentSettingsPresentation((await h.stateRepo.findByUserId(h.userId))!)?.reference,
    ).toBe(current.reference);
    await settingsClick(h, 'e', 99205);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_MENU');
    expect(h.routerDecide).not.toHaveBeenCalled();
    await deliverWebhookAndProcess(h, '/cancelar', 99206);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('IDLE');
  });

  it('stops file selection after actual Redis ownership loss and preserves the presented candidate', async () => {
    const h = await buildHarness();
    const settings = wireSettings(h);
    await deliverWebhookAndProcess(h, 'Quiero cambiar de archivo', 99701);
    await settingsClick(h, 'o', 99702, 3);
    const before = await h.stateRepo.findByUserId(h.userId);
    settings.token.mockImplementationOnce(async () => {
      await redis.set('process-message:lock:' + h.userId, 'file-successor', 'PX', 60000);
      return { accessToken: 'settings-test-token' };
    });
    await settingsClick(h, 'o', 99703, 1);
    expect(settings.listSheets).not.toHaveBeenCalled();
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await redis.get('process-message:lock:' + h.userId)).toBe('file-successor');
  });

  it('recovers old Telegram file payload before interpreting queued legacy text', async () => {
    const h = await buildHarness();
    const settings = wireSettings(h);
    const source = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
    await db
      .update(schema.conversationStates)
      .set({
        currentState: 'SETTINGS_FILE',
        expiresAt: new Date(Date.now() + 60000),
        statePayload: {
          flowId: 'legacy-file',
          sourceConfigId: source!.id,
          origin: 'file',
          fileId: source!.fileId,
          fileName: source!.fileName,
          files: [{ id: 'new-file', name: 'Viaje' }],
        },
      })
      .where(eq(schema.conversationStates.userId, h.userId));
    const calls = h.routerDecide.mock.calls.length;
    await deliverWebhookAndProcess(h, '1', 99711);
    const recovered = await h.stateRepo.findByUserId(h.userId);
    expect(recovered?.currentState).toBe('SETTINGS_FILE');
    expect(currentSettingsPresentation(recovered!)).toMatchObject({
      version: 2,
      kind: 'file-change',
      screen: 'file',
    });
    expect(h.routerDecide).toHaveBeenCalledTimes(calls);
    expect(settings.listSheets).not.toHaveBeenCalled();
    await settingsClick(h, 'o', 99712, 1);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('SETTINGS_SHEET');
  });

  it('stops settings provider work after losing actual Redis ownership during token admission', async () => {
    const h = await buildHarness();
    const settings = wireSettings(h);
    await deliverWebhookAndProcess(h, 'Quiero cambiar de hoja', 99301);
    const before = await h.stateRepo.findByUserId(h.userId);
    settings.token.mockImplementationOnce(async () => {
      await redis.set('process-message:lock:' + h.userId, 'settings-successor', 'PX', 60000);
      return { accessToken: 'settings-test-token' };
    });
    await settingsClick(h, 'o', 99302, 4);
    expect(settings.listSheets).not.toHaveBeenCalled();
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await redis.get('process-message:lock:' + h.userId)).toBe('settings-successor');
  });

  async function openCategoryChoice(h: ExpenseFlowHarness, base: number) {
    const config = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
    await db.insert(schema.userCategories).values(
      ['Comida', 'Transporte'].map((rawValue) => ({
        spreadsheetId: config!.id,
        rawValue,
        normalizedValue: rawValue.toLowerCase(),
        isActive: true,
      })),
    );
    await deliverWebhookAndProcess(h, 'Restaurante 10 EUR', base);
    h.interpretCorrection.mockResolvedValueOnce({
      intent: 'correction',
      changedFields: ['categoria'],
      monto: null,
      moneda: null,
      categoriaRaw: 'Mascotas',
      subcategoriaRaw: null,
      fechaRaw: null,
    });
    await deliverWebhookAndProcess(h, 'categoría: Mascotas', base + 1);
    const state = await h.stateRepo.findByUserId(h.userId);
    expect(state?.currentState).toBe('EXPENSE_CORRECTING');
    const choice = parseExpenseCategoryChoice(state?.statePayload)!;
    expect(choice.presentation?.presentedAt).toBeTruthy();
    expect(h.messages.at(-1)).toContain('1. Comida');
    return { state: state!, choice };
  }

  async function openChildChoice(h: ExpenseFlowHarness, base: number, mapped = true, count = 2) {
    const config = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
    const parents = await db
      .insert(schema.userCategories)
      .values(
        ['Comida', 'Viajes'].map((rawValue) => ({
          spreadsheetId: config!.id,
          rawValue,
          normalizedValue: rawValue.toLowerCase(),
          isActive: true,
        })),
      )
      .returning();
    const parent = parents.find((row) => row.rawValue === 'Comida')!;
    const foreign = parents.find((row) => row.rawValue === 'Viajes')!;
    const names =
      count === 2
        ? ['Alimentos', 'Restaurante']
        : Array.from({ length: count }, (_, index) => `Hija ${String(index + 1).padStart(2, '0')}`);
    await db.insert(schema.userSubcategories).values([
      ...names.map((rawValue) => ({
        categoryId: parent.id,
        rawValue,
        normalizedValue: rawValue.toLowerCase(),
        isActive: true,
      })),
      {
        categoryId: foreign.id,
        rawValue: 'Alimentos',
        normalizedValue: 'alimentos',
        isActive: true,
      },
    ]);
    await new DrizzleColumnMappingRepository(db).upsertMany([
      mapping(config!.id, 'categoria', 5),
      ...(mapped ? [mapping(config!.id, 'subcategoria', 6)] : []),
    ]);
    h.extractExpense.mockResolvedValueOnce({
      ...extractedFor('12'),
      monto: 10,
      categoriaRaw: 'Comida',
    });
    await deliverWebhookAndProcess(h, 'Comida 10 EUR', base);
    h.interpretCorrection.mockResolvedValueOnce({
      intent: 'correction',
      changedFields: ['subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: 'Peajes',
      fechaRaw: null,
    });
    await deliverWebhookAndProcess(h, 'subcategoría: Peajes', base + 1);
    const state = (await h.stateRepo.findByUserId(h.userId))!;
    const choice = parseExpenseCategoryChoice(state.statePayload)!;
    expect(choice).toMatchObject({
      kind: 'subcategory',
      parentCategoryId: parent.id,
      parentCategoryName: 'Comida',
      presentation: { presentedAt: expect.any(String) as string },
    });
    expect(h.messages.at(-1)).toContain('dentro de "Comida"');
    return { state, choice, parent, foreign };
  }

  it.each(['la primera', 'usá Alimentos', 'button'])(
    'selects a parent-scoped child through webhook %s, rejects duplicates and saves only with current review controls',
    async (reference) => {
      const h = await buildHarness();
      const { state, choice, parent } = await openChildChoice(h, 98500);
      const catalog = await db.select().from(schema.userSubcategories);
      await h.queueRepo.enqueue(h.userId, 'Taxi 20 EUR', 'telegram');
      const queue = await h.queueRepo.findByUserId(h.userId);
      const calls = h.routerDecide.mock.calls.length;
      const callback = encodeExpenseChoiceCallback({
        action: 's',
        reference: choice.presentation!.presentationId,
        position: 1,
      });
      if (reference === 'button') {
        h.routerDecide.mockRejectedValue(new Error('provider outage'));
        const jobs = await deliverWebhook(h, '', 98502, callback);
        await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
      } else await deliverWebhookAndProcess(h, reference, 98502, true);
      const review = await h.stateRepo.findByUserId(h.userId);
      expect(review).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        expiresAt: state.expiresAt,
        statePayload: {
          resolvedCategoryId: parent.id,
          resolvedCategory: 'Comida',
          resolvedSubcategoryId: choice.presentation!.options[0]!.id,
          resolvedSubcategory: 'Alimentos',
          correctionCycles: choice.correctionCycles,
        },
      });
      expect(h.summaries.at(-1)?.summary).toMatchObject({
        category: 'Comida',
        subcategory: 'Alimentos',
      });
      expect(h.routerDecide.mock.calls.length - calls).toBe(reference === 'button' ? 0 : 1);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(await h.expenseRepo.findLatestByUserId(h.userId)).toBeNull();
      expect(await db.select().from(schema.userSubcategories)).toEqual(catalog);
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queue);
      const old = await deliverWebhook(h, '', 98503, callback);
      await processMessageJob({ data: old[0] } as Job<ProcessMessageJobData>, h.deps);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(review);
      await processMessageJob(
        callbackJob(h, choice.original.reviewBinding!, 'old-child-review', futureTimestamp()),
        h.deps,
      );
      expect(h.appendRow).not.toHaveBeenCalled();
      const current = await currentReviewCallback(h, 'child-final-confirm');
      await processMessageJob(current, h.deps);
      await processMessageJob(current, h.deps);
      expect(h.appendRow).toHaveBeenCalledOnce();
      expect(await h.expenseRepo.findLatestByUserId(h.userId)).toMatchObject({
        categoryId: parent.id,
        subcategoryId: choice.presentation!.options[0]!.id,
      });
      expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        statePayload: { rawMessage: 'Taxi 20 EUR' },
      });
    },
  );

  it('keeps an unmapped child visible in the review with truthful column guidance and no early write', async () => {
    const h = await buildHarness();
    await openChildChoice(h, 98600, false);
    expect(h.messages.at(-1)).toContain('columna de subcategoría');
    await deliverWebhookAndProcess(h, 'la primera', 98602, true);
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { resolvedSubcategory: 'Alimentos', subcategoryEnabled: true },
    });
    expect(h.summaries.at(-1)?.summary).toMatchObject({
      category: 'Comida',
      subcategory: 'Alimentos',
    });
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it.each(['off', 'shadow'] as const)(
    'keeps queued child text read-only after %s rollback and formal recovery preserves FIFO',
    async (mode) => {
      const h = await buildHarness();
      const { state } = await openChildChoice(h, 98700);
      const queued = job(h, 'la primera', 'child-queued-before-rollback', futureTimestamp());
      h.setMode(mode);
      await processMessageJob(queued, h.deps);
      for (const [index, raw] of [
        'elegir Alimentos',
        'sí',
        'cancelar',
        'agregar',
        'volver',
        '/cancelar gasto',
      ].entries())
        await deliverWebhookAndProcess(h, raw, 98702 + index);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(state);
      h.routerDecide.mockRejectedValue(new Error('provider outage'));
      const calls = h.routerDecide.mock.calls.length;
      await deliverWebhookAndProcess(h, '/opciones', 98720);
      expect(h.messages.at(-1)).not.toContain('la primera');
      expect((await h.stateRepo.findByUserId(h.userId))?.expiresAt).toEqual(state.expiresAt);
      await h.queueRepo.enqueue(h.userId, 'Taxi 20 EUR', 'telegram');
      await h.queueRepo.enqueue(h.userId, 'Farmacia 8 EUR', 'telegram');
      await deliverWebhookAndProcess(h, '/cancelar', 98721);
      expect(h.routerDecide).toHaveBeenCalledTimes(calls);
      expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        statePayload: { rawMessage: 'Taxi 20 EUR' },
      });
      expect((await h.queueRepo.findByUserId(h.userId)).map((row) => row.rawMessage)).toEqual([
        'Farmacia 8 EUR',
      ]);
      expect(h.appendRow).not.toHaveBeenCalled();
    },
  );

  it.each(['parent', 'move', 'lease'] as const)(
    'rejects a child %s change during interpretation without mutating draft, queue or catalog',
    async (change) => {
      const h = await buildHarness();
      const { state, choice, parent, foreign } = await openChildChoice(h, 98800);
      const calls = h.routerDecide.mock.calls.length;
      h.routerDecide.mockImplementationOnce(async (input) => {
        if (change === 'parent')
          await db
            .update(schema.userCategories)
            .set({ rawValue: 'Renamed' })
            .where(eq(schema.userCategories.id, parent.id));
        if (change === 'move')
          await db
            .update(schema.userSubcategories)
            .set({ categoryId: foreign.id })
            .where(eq(schema.userSubcategories.id, choice.presentation!.options[1]!.id));
        if (change === 'lease')
          await redis.set('process-message:lock:' + h.userId, 'child-successor', 'PX', 60000);
        return {
          status: 'proposed',
          decision: semanticDecision(input.state, input.rawMessage),
          metadata: ROUTER_METADATA,
        };
      });
      await deliverWebhookAndProcess(h, 'la primera', 98802, true);
      expect(h.routerDecide).toHaveBeenCalledTimes(calls + 1);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(state);
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
      expect(await h.expenseRepo.findLatestByUserId(h.userId)).toBeNull();
      expect(h.appendRow).not.toHaveBeenCalled();
      if (change === 'parent') {
        await deliverWebhookAndProcess(h, '/opciones', 98803);
        expect(await h.stateRepo.findByUserId(h.userId)).toEqual(state);
      }
    },
  );

  it('recovers legacy child pages, invalidates old pages and keeps add consent independent', async () => {
    const h = await buildHarness();
    const { state, choice } = await openChildChoice(h, 98900, true, 21);
    const { presentation: _presentation, ...legacy } = choice;
    await h.stateRepo.transition({
      userId: h.userId,
      expected: {
        revision: state.revision,
        currentState: 'EXPENSE_CORRECTING',
        expiry: 'unexpired',
      },
      nextState: 'EXPENSE_CORRECTING',
      payload: { ...legacy },
      expiresAt: state.expiresAt,
    });
    const calls = h.routerDecide.mock.calls.length;
    await deliverWebhookAndProcess(h, 'la primera', 98902);
    expect(h.routerDecide).toHaveBeenCalledTimes(calls);
    const current = parseExpenseCategoryChoice(
      (await h.stateRepo.findByUserId(h.userId))?.statePayload,
    )!;
    const click = async (action: 'n' | 's' | 'a', reference: string, id: number) => {
      const jobs = await deliverWebhook(
        h,
        '',
        id,
        encodeExpenseChoiceCallback(
          action === 's' ? { action, reference, position: 1 } : { action, reference },
        ),
      );
      await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
    };
    await click('n', current.presentation!.presentationId, 98903);
    const page = (await h.stateRepo.findByUserId(h.userId))!;
    const shown = parseExpenseCategoryChoice(page.statePayload)!;
    expect(shown.presentation!.options.map((row) => row.label)).toEqual(['Hija 21']);
    await click('s', current.presentation!.presentationId, 98904);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(page);
    await click('a', shown.presentation!.presentationId, 98905);
    const confirm = await h.stateRepo.findByUserId(h.userId);
    expect(confirm?.statePayload?.stage).toBe('confirm');
    expect(h.messages.at(-1)).toContain('"Peajes" dentro de "Comida"');
    const catalog = await db.select().from(schema.userSubcategories);
    await click('s', shown.presentation!.presentationId, 98906);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(confirm);
    expect(await db.select().from(schema.userSubcategories)).toEqual(catalog);
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it.each(['exact', 'missing', 'add'] as const)(
    'recovers combined correction through %s child with independent catalog and financial authority',
    async (scenario) => {
      const h = await buildHarness();
      const base = 100000;
      const { state, choice } = await openCategoryChoice(h, base);
      // Replace the originating correction with a complete persisted intent at the same real worker boundary.
      // Return to root, then submit the actual combined correction through routing/provider dispatch.
      const back = await deliverWebhook(
        h,
        '',
        base + 2,
        encodeExpenseChoiceCallback({
          action: 'b',
          reference: choice.presentation!.presentationId,
        }),
      );
      await processMessageJob({ data: back[0] } as Job<ProcessMessageJobData>, h.deps);
      const config = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
      const parents = await db.select().from(schema.userCategories);
      const parent = parents.find((row) => row.rawValue === 'Comida')!;
      if (scenario === 'exact')
        await db.insert(schema.userSubcategories).values({
          categoryId: parent.id,
          rawValue: 'Supermercado',
          normalizedValue: 'supermercado',
        });
      h.interpretCorrection.mockResolvedValueOnce({
        intent: 'correction',
        changedFields: ['monto', 'moneda', 'fecha', 'medio_pago', 'categoria', 'subcategoria'],
        monto: 35,
        moneda: 'USD',
        fechaRaw: '2026-12-03',
        medioPago: 'tarjeta',
        categoriaRaw: 'AlimentosNuevos',
        subcategoriaRaw: 'Supermercado',
      });
      h.routerDecide.mockResolvedValueOnce({
        status: 'proposed',
        decision: { action: 'correct_expense' },
        metadata: ROUTER_METADATA,
      });
      await deliverWebhookAndProcess(
        h,
        'eran 35 USD el 2026-12-03 con tarjeta, categoría AlimentosNuevos y subcategoría Supermercado',
        base + 3,
      );
      const pending = parseExpenseCategoryChoice(
        (await h.stateRepo.findByUserId(h.userId))!.statePayload,
      )!;
      expect(pending.pendingHierarchy).toEqual({
        version: 1,
        requestedSubcategory: 'Supermercado',
      });
      const calls = h.interpretCorrection.mock.calls.length;
      const queueBefore = await h.queueRepo.findByUserId(h.userId);
      if (scenario === 'add') {
        await processChoiceCallback(
          h,
          encodeExpenseChoiceCallback({
            action: 'a',
            reference: pending.presentation!.presentationId,
          }),
          base + 4,
        );
        let current = parseExpenseCategoryChoice(
          (await h.stateRepo.findByUserId(h.userId))!.statePayload,
        )!;
        expect(current.catalogPresentation?.presentedAt).toBeTruthy();
        const before = await h.stateRepo.findByUserId(h.userId);
        const beforeRouter = h.routerDecide.mock.calls.length;
        for (const [index, raw] of [
          'sí',
          'confirmar agregar',
          'no lo agregues',
          'agregalo y guardalo',
          'Para cambiar de hoja, ¿qué tengo que hacer?',
        ].entries()) {
          await deliverWebhookAndProcess(h, raw, base + 5 + index, true);
          expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
        }
        expect(h.routerDecide.mock.calls.length - beforeRouter).toBe(5);
        expect(await db.select().from(schema.userCategories)).toHaveLength(2);
        h.setMode('off');
        h.routerDecide.mockRejectedValue(new Error('model outage'));
        await processChoiceCallback(
          h,
          encodeExpenseCatalogCallback({
            action: 'c',
            reference: current.catalogPresentation!.presentationId,
          }),
          base + 11,
        );
        current = parseExpenseCategoryChoice(
          (await h.stateRepo.findByUserId(h.userId))!.statePayload,
        )!;
        expect(current).toMatchObject({
          kind: 'subcategory',
          attemptedName: 'Supermercado',
          presentation: { presentedAt: expect.any(String) as string },
        });
        expect(await db.select().from(schema.userCategories)).toHaveLength(3);
        expect(await db.select().from(schema.userSubcategories)).toHaveLength(0);
        await processChoiceCallback(
          h,
          encodeExpenseChoiceCallback({
            action: 'a',
            reference: current.presentation!.presentationId,
          }),
          base + 12,
        );
        current = parseExpenseCategoryChoice(
          (await h.stateRepo.findByUserId(h.userId))!.statePayload,
        )!;
        await processChoiceCallback(
          h,
          encodeExpenseCatalogCallback({
            action: 'c',
            reference: current.catalogPresentation!.presentationId,
          }),
          base + 13,
        );
        expect(await db.select().from(schema.userSubcategories)).toHaveLength(1);
      } else {
        await processChoiceCallback(
          h,
          encodeExpenseChoiceCallback({
            action: 's',
            reference: pending.presentation!.presentationId,
            position: 1,
          }),
          base + 4,
        );
        if (scenario === 'missing') {
          const child = parseExpenseCategoryChoice(
            (await h.stateRepo.findByUserId(h.userId))!.statePayload,
          )!;
          expect(child).toMatchObject({
            kind: 'subcategory',
            parentCategoryId: parent.id,
            attemptedName: 'Supermercado',
            presentation: { options: [], presentedAt: expect.any(String) as string },
          });
          const before = await h.stateRepo.findByUserId(h.userId);
          await processChoiceCallback(
            h,
            encodeExpenseChoiceCallback({
              action: 'a',
              reference: pending.presentation!.presentationId,
            }),
            base + 5,
          );
          expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
          await processChoiceCallback(
            h,
            encodeExpenseChoiceCallback({
              action: 'b',
              reference: child.presentation!.presentationId,
            }),
            base + 6,
          );
          expect((await h.stateRepo.findByUserId(h.userId))!.statePayload).toMatchObject({
            extracted: { monto: 10 },
          });
          return;
        }
      }
      const review = (await h.stateRepo.findByUserId(h.userId))!;
      expect(review).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        expiresAt: state.expiresAt,
        statePayload: {
          extracted: { monto: 35, moneda: 'USD', medioPago: 'tarjeta' },
          resolvedDate: '2026-12-03',
          resolvedSubcategory: 'Supermercado',
        },
      });
      expect(h.interpretCorrection).toHaveBeenCalledTimes(calls);
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queueBefore);
      expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
      expect(config).not.toBeNull();
      const save = await currentReviewCallback(h, 'combined-final-confirm');
      await processMessageJob(save, h.deps);
      await processMessageJob(save, h.deps);
      expect(h.appendRow).toHaveBeenCalledTimes(1);
    },
    30000,
  );

  it('offers only guarded root recovery for malformed persisted child intent after restart', async () => {
    const h = await buildHarness();
    const base = 100300;
    const { state, choice } = await openCategoryChoice(h, base);
    await db
      .update(schema.conversationStates)
      .set({
        statePayload: {
          ...choice,
          pendingHierarchy: { version: 9, requestedSubcategory: 'Supermercado' },
        },
      })
      .where(eq(schema.conversationStates.userId, h.userId));
    await deliverWebhookAndProcess(h, '/opciones', base + 2);
    const recovered = (await h.stateRepo.findByUserId(h.userId))!;
    expect(recovered.statePayload!.pendingHierarchy).toEqual({
      version: 9,
      requestedSubcategory: 'Supermercado',
    });
    const reference = (recovered.statePayload!.presentation as { presentationId: string })
      .presentationId;
    expect(h.messages.at(-1)).toContain('gasto original');
    await processChoiceCallback(
      h,
      encodeExpenseChoiceCallback({ action: 's', reference, position: 1 }),
      base + 3,
    );
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(recovered);
    await processChoiceCallback(
      h,
      encodeExpenseChoiceCallback({ action: 'b', reference }),
      base + 4,
    );
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      expiresAt: state.expiresAt,
      statePayload: { extracted: { monto: 10 } },
    });
    expect(h.appendRow).not.toHaveBeenCalled();
  }, 30000);

  it('recovers after catalog creation and failed review delivery without replaying creation', async () => {
    const h = await buildHarness();
    const base = 100100;
    const { choice } = await openCategoryChoice(h, base);
    await processChoiceCallback(
      h,
      encodeExpenseChoiceCallback({
        action: 'a',
        reference: choice.presentation!.presentationId,
      }),
      base + 2,
    );
    const catalog = parseExpenseCategoryChoice(
      (await h.stateRepo.findByUserId(h.userId))!.statePayload,
    )!;
    const consent = encodeExpenseCatalogCallback({
      action: 'c',
      reference: catalog.catalogPresentation!.presentationId,
    });
    const send = vi.mocked(h.deps.messagingAdapters.telegram).sendMessage.getMockImplementation()!;
    const fail = vi
      .spyOn(h.deps.messagingAdapters.telegram, 'sendMessage')
      .mockImplementation(async (id, text) =>
        text.startsWith('REVIEW') ? { status: 'failure', errorCode: 'TEST' } : send(id, text),
      );
    await processChoiceCallback(h, consent, base + 3);
    const review = await h.stateRepo.findByUserId(h.userId);
    expect(review).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { resolvedCategory: 'Mascotas', reviewBinding: { presentedAt: null } },
    });
    const catalogAfter = await db.select().from(schema.userCategories);
    expect(catalogAfter).toHaveLength(3);
    fail.mockImplementation(send);
    await processChoiceCallback(h, consent, base + 4);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(review);
    await deliverWebhookAndProcess(h, '/revisar', base + 5);
    expect((await h.stateRepo.findByUserId(h.userId))!.statePayload!.reviewBinding).toMatchObject({
      presentedAt: expect.any(String) as string,
    });
    expect(await db.select().from(schema.userCategories)).toEqual(catalogAfter);
    expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
    expect(h.appendRow).not.toHaveBeenCalled();
  }, 30000);

  it.each(['off', 'shadow', 'enabled'] as const)(
    'catalog recovery/cancel preserves FIFO in %s mode and outage',
    async (mode) => {
      const h = await buildHarness();
      const base = 100200;
      const { choice } = await openCategoryChoice(h, base);
      await processChoiceCallback(
        h,
        encodeExpenseChoiceCallback({
          action: 'a',
          reference: choice.presentation!.presentationId,
        }),
        base + 2,
      );
      await h.queueRepo.enqueue(h.userId, 'Taxi 20 EUR', 'telegram');
      const current = (await h.stateRepo.findByUserId(h.userId))!;
      const old = parseExpenseCategoryChoice(current.statePayload)!.catalogPresentation!
        .presentationId;
      h.setMode(mode);
      h.routerDecide.mockRejectedValue(new Error('unavailable'));
      const calls = h.routerDecide.mock.calls.length;
      await deliverWebhookAndProcess(h, '/opciones', base + 3);
      expect(h.routerDecide).toHaveBeenCalledTimes(calls);
      const refreshed = (await h.stateRepo.findByUserId(h.userId))!;
      expect(refreshed.expiresAt).toEqual(current.expiresAt);
      expect(
        parseExpenseCategoryChoice(refreshed.statePayload)!.catalogPresentation!.presentationId,
      ).not.toBe(old);
      await processChoiceCallback(
        h,
        encodeExpenseCatalogCallback({ action: 'c', reference: old }),
        base + 4,
      );
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(refreshed);
      await deliverWebhookAndProcess(h, '/cancelar', base + 5);
      expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        statePayload: { rawMessage: 'Taxi 20 EUR' },
      });
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
      expect(await db.select().from(schema.userCategories)).toHaveLength(2);
      expect(h.routerDecide).toHaveBeenCalledTimes(calls);
      expect(h.appendRow).not.toHaveBeenCalled();
    },
    30000,
  );

  async function processChoiceCallback(h: ExpenseFlowHarness, data: string, updateId: number) {
    const jobs = await deliverWebhook(h, '', updateId, data);
    await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
  }

  it.each(['la primera', 'usá Comida', 'button'])(
    'selects a category through webhook %s, rejects old controls and saves once with current review controls',
    async (reference) => {
      const h = await buildHarness();
      const { state, choice } = await openCategoryChoice(h, 98000);
      const beforeCatalog = await db.select().from(schema.userCategories);
      await h.queueRepo.enqueue(h.userId, 'Taxi 20 EUR', 'telegram');
      const queue = await h.queueRepo.findByUserId(h.userId);
      const priorCalls = h.routerDecide.mock.calls.length;
      const button = encodeExpenseChoiceCallback({
        action: 's',
        reference: choice.presentation!.presentationId,
        position: 1,
      });
      if (reference === 'button') {
        const jobs = await deliverWebhook(h, '', 98002, button);
        await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
      } else await deliverWebhookAndProcess(h, reference, 98002, true);
      const review = await h.stateRepo.findByUserId(h.userId);
      expect(review).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        expiresAt: state.expiresAt,
        statePayload: {
          resolvedCategoryId: choice.presentation!.options[0]!.id,
          resolvedCategory: 'Comida',
        },
      });
      expect(h.summaries.at(-1)?.summary.category).toBe('Comida');
      expect(h.routerDecide.mock.calls.length - priorCalls).toBe(reference === 'button' ? 0 : 1);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
      expect(await h.expenseRepo.findLatestByUserId(h.userId)).toBeNull();
      expect(await db.select().from(schema.userCategories)).toEqual(beforeCatalog);
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queue);
      const old = await deliverWebhook(h, '', 98003, button);
      await processMessageJob({ data: old[0] } as Job<ProcessMessageJobData>, h.deps);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(review);
      const current = await currentReviewCallback(h, 'choice-final-confirm');
      await processMessageJob(current, h.deps);
      await processMessageJob(current, h.deps);
      expect(h.appendRow).toHaveBeenCalledOnce();
      expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        statePayload: { rawMessage: 'Taxi 20 EUR' },
      });
    },
  );

  it('recovers a committed selection after failed summary delivery without replaying selection', async () => {
    const h = await buildHarness();
    const { choice } = await openCategoryChoice(h, 98300);
    const oldBinding = choice.original.reviewBinding!;
    const send = vi.mocked(h.deps.messagingAdapters.telegram).sendMessage.getMockImplementation()!;
    const fail = vi
      .spyOn(h.deps.messagingAdapters.telegram, 'sendMessage')
      .mockImplementation(async (id, text) =>
        text.startsWith('REVIEW') ? { status: 'failure', errorCode: 'TEST' } : send(id, text),
      );
    const button = encodeExpenseChoiceCallback({
      action: 's',
      reference: choice.presentation!.presentationId,
      position: 1,
    });
    const jobs = await deliverWebhook(h, '', 98302, button);
    await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
    const review = await h.stateRepo.findByUserId(h.userId);
    expect(review).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { resolvedCategory: 'Comida', reviewBinding: { presentedAt: null } },
    });
    expect(h.appendRow).not.toHaveBeenCalled();
    fail.mockImplementation(send);
    await deliverWebhookAndProcess(h, '/revisar', 98303);
    const recovered = await h.stateRepo.findByUserId(h.userId);
    expect(recovered?.statePayload?.reviewBinding).toMatchObject({
      presentedAt: expect.any(String) as string,
    });
    await processMessageJob(
      callbackJob(h, oldBinding, 'old-review-after-choice', futureTimestamp()),
      h.deps,
    );
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(recovered);
    await processMessageJob(await currentReviewCallback(h, 'recovered-choice-save'), h.deps);
    expect(h.appendRow).toHaveBeenCalledOnce();
  });

  it('re-presents an unseen legacy choice without applying that queued reply', async () => {
    const h = await buildHarness();
    const { state, choice } = await openCategoryChoice(h, 98400);
    const { presentation: _presentation, ...legacy } = choice;
    await h.stateRepo.transition({
      userId: h.userId,
      expected: {
        revision: state.revision,
        currentState: 'EXPENSE_CORRECTING',
        expiry: 'unexpired',
      },
      nextState: 'EXPENSE_CORRECTING',
      payload: { ...legacy },
      expiresAt: state.expiresAt,
    });
    const calls = h.routerDecide.mock.calls.length;
    await deliverWebhookAndProcess(h, 'la primera', 98402, true);
    const next = await h.stateRepo.findByUserId(h.userId);
    expect(next?.currentState).toBe('EXPENSE_CORRECTING');
    expect(parseExpenseCategoryChoice(next?.statePayload)?.presentation?.presentedAt).toBeTruthy();
    expect(h.routerDecide).toHaveBeenCalledTimes(calls);
    expect(h.appendRow).not.toHaveBeenCalled();
    await deliverWebhookAndProcess(h, 'la primera', 98403, true);
    expect((await h.stateRepo.findByUserId(h.userId))?.currentState).toBe('EXPENSE_REVIEW');
  });

  it.each(['off', 'shadow'] as const)(
    'keeps retired choice text read-only in %s and exact recovery usable without the model',
    async (mode) => {
      const h = await buildHarness();
      const { state } = await openCategoryChoice(h, 98100);
      h.setMode(mode);
      for (const [index, raw] of [
        'elegir Comida',
        'sí',
        'cancelar',
        'agregar',
        'volver',
        'configuración',
        '/cancelar gasto',
      ].entries())
        await deliverWebhookAndProcess(h, raw, 98102 + index);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(state);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
      h.routerDecide.mockRejectedValue(new Error('provider outage'));
      const count = h.routerDecide.mock.calls.length;
      await deliverWebhookAndProcess(h, '/opciones', 98120);
      expect(h.messages.at(-1)).not.toContain('la primera');
      expect(h.messages.at(-1)).not.toContain('usá Comida');
      expect(h.messages.at(-1)).toContain('/opciones');
      expect(h.messages.at(-1)).toContain('/cancelar');

      const shown = await h.stateRepo.findByUserId(h.userId);
      expect(shown?.expiresAt).toEqual(state.expiresAt);
      expect(
        parseExpenseCategoryChoice(shown?.statePayload)?.presentation?.presentationId,
      ).not.toBe(parseExpenseCategoryChoice(state.statePayload)?.presentation?.presentationId);
      await deliverWebhookAndProcess(h, '/cancelar', 98121);
      expect(h.routerDecide).toHaveBeenCalledTimes(count);
      expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({ currentState: 'IDLE' });
    },
  );

  it('rejects renamed catalog selection and requires a newly presented list plus fresh reply', async () => {
    const h = await buildHarness();
    const { state, choice } = await openCategoryChoice(h, 98200);
    await db
      .update(schema.userCategories)
      .set({ isActive: false })
      .where(eq(schema.userCategories.id, choice.presentation!.options[0]!.id));
    await deliverWebhookAndProcess(h, 'la primera', 98202, true);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(state);
    expect(h.appendRow).not.toHaveBeenCalled();
    await deliverWebhookAndProcess(h, '/opciones', 98203);
    const refreshed = parseExpenseCategoryChoice(
      (await h.stateRepo.findByUserId(h.userId))?.statePayload,
    )!;
    expect(refreshed.presentation?.options.map((option) => option.label)).toEqual(['Transporte']);
    await deliverWebhookAndProcess(h, 'la primera', 98204, true);
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { resolvedCategory: 'Transporte' },
    });
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it.each([
    ['IDLE', 'LLM_EMPTY_RESPONSE'],
    ['EXPENSE_RECEIVING', 'LLM_EMPTY_RESPONSE'],
    ['IDLE', 'LLM_TIMEOUT'],
    ['EXPENSE_RECEIVING', 'LLM_TIMEOUT'],
  ] as const)(
    'recovers failed extraction from %s (%s) and saves a resent expense exactly once',
    async (initialState, failureCode) => {
      const harness = await buildHarness('off');
      if (initialState === 'EXPENSE_RECEIVING') {
        await harness.deps.transitionState.runForUser(harness.userId, () =>
          harness.deps.transitionState.execute({
            userId: harness.userId,
            targetState: 'EXPENSE_RECEIVING',
            payload: { raw_message: 'previous attempt' },
          }),
        );
      }
      harness.extractExpense.mockRejectedValueOnce(new LLMExtractionError(failureCode));
      await deliverWebhookAndProcess(harness, 'almuerzo 200 euros', 92001);
      expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
        currentState: 'IDLE',
        statePayload: null,
        expiresAt: null,
      });
      expect(
        harness.messages.filter(
          (text) =>
            text ===
            (failureCode === 'LLM_TIMEOUT'
              ? expenseCopies.extractionTimeout()
              : expenseCopies.extractionFailed()),
        ),
      ).toHaveLength(1);
      expect(harness.appendRow).not.toHaveBeenCalled();
      expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();
      harness.extractExpense.mockResolvedValueOnce({
        ...extractedFor('Taxi 25 euros'),
        monto: 200,
        categoriaRaw: 'Almuerzo',
      });
      await deliverWebhookAndProcess(harness, 'almuerzo 200 euros', 92002);
      expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        statePayload: { extracted: { monto: 200, moneda: 'EUR' } },
      });
      expect(harness.appendRow).not.toHaveBeenCalled();
      const confirm = await currentReviewCallback(harness, 'confirm-recovered');
      await processMessageJob(confirm, harness.deps);
      await processMessageJob(confirm, harness.deps);
      expect(harness.appendRow).toHaveBeenCalledOnce();
      expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toMatchObject({
        monto: 200,
        moneda: 'EUR',
      });
      expect(harness.routerDecide).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['off', 'IDLE', false],
    ['enabled', 'IDLE', false],
    ['off', 'IDLE', true],
    ['off', 'EXPENSE_RECEIVING', true],
    ['enabled', 'IDLE', true],
    ['enabled', 'EXPENSE_RECEIVING', true],
  ] as const)(
    'reviews the reported receipt in %s from %s after prior failure=%s and confirms exactly once',
    async (mode, initialState, priorFailure) => {
      const harness = await buildHarness(mode);
      if (initialState === 'EXPENSE_RECEIVING')
        await harness.deps.transitionState.runForUser(harness.userId, () =>
          harness.deps.transitionState.execute({
            userId: harness.userId,
            targetState: 'EXPENSE_RECEIVING',
            payload: { raw_message: 'earlier attempt' },
          }),
        );
      const extracted = {
        ...extractedFor(REPORTED_RECEIPT),
        monto: 13.79,
        fechaRaw: '24 Nov 2026 at 17:12',
      };
      if (priorFailure) {
        harness.extractExpense.mockResolvedValueOnce({ ...extracted, fechaRaw: '2026-11-31' });
        await deliverWebhookAndProcess(harness, REPORTED_RECEIPT, 93001);
        expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
          currentState: 'IDLE',
          statePayload: null,
          expiresAt: null,
        });
        expect(
          harness.messages.filter((text) => text === expenseCopies.invalidDateRecovered()),
        ).toHaveLength(1);
        expect(harness.summaries).toHaveLength(0);
        expect(harness.appendRow).not.toHaveBeenCalled();
        expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();
        expect(harness.errors).toHaveBeenCalledWith(
          expect.objectContaining({
            code: 'EXPENSE_DATE_INVALID',
            stage: 'expense_date_validation',
            reason: 'invalid-calendar-date',
          }),
        );
        expect(harness.errors).not.toHaveBeenCalledWith(
          expect.objectContaining({ code: 'UNEXPECTED_HANDLER_ERROR' }),
        );
      }
      harness.extractExpense.mockResolvedValueOnce(extracted);
      await deliverWebhookAndProcess(harness, REPORTED_RECEIPT, 93002);
      expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
        currentState: 'EXPENSE_REVIEW',
        statePayload: { resolvedDate: '2026-11-24', extracted: { monto: 13.79, moneda: 'EUR' } },
      });
      expect(harness.summaries).toHaveLength(1);
      expect(harness.messages).toContain('REVIEW 2026-11-24 13.79 EUR');
      expect(harness.summaries[0]?.summary).toMatchObject({
        date: '2026-11-24',
        amount: 13.79,
        currency: 'EUR',
      });
      expect(harness.appendRow).not.toHaveBeenCalled();
      expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();
      const confirm = await currentReviewCallback(harness, 'confirm-receipt-date');
      await processMessageJob(confirm, harness.deps);
      await processMessageJob(confirm, harness.deps);
      expect(harness.appendRow).toHaveBeenCalledOnce();
      expect(await db.select().from(schema.expenseRecords)).toHaveLength(1);
      const saved = await harness.expenseRepo.findLatestByUserId(harness.userId);
      expect(saved).toMatchObject({ monto: 13.79, moneda: 'EUR' });
      expect(saved?.fechaGasto.toISOString().slice(0, 10)).toBe('2026-11-24');
    },
  );

  it.each(['off', 'enabled'] as const)(
    'preserves clarification and its replacement in %s when their extracted dates are invalid',
    async (mode) => {
      const harness = await buildHarness(mode);
      harness.extractExpense.mockResolvedValueOnce({
        ...extractedFor('Cafe'),
        monto: null,
        fechaRaw: null,
      });
      await deliverWebhookAndProcess(harness, 'Taxi en euros', 94001);
      const before = await harness.stateRepo.findByUserId(harness.userId);
      expect(before?.currentState).toBe('EXPENSE_CLARIFYING');
      harness.extractExpense.mockResolvedValueOnce({
        ...extractedFor('Cafe'),
        fechaRaw: 'unsupported',
      });
      await deliverWebhookAndProcess(harness, '25', 94002);
      expect(await harness.stateRepo.findByUserId(harness.userId)).toEqual(before);
      harness.extractExpense.mockResolvedValueOnce({
        ...extractedFor(REPORTED_RECEIPT),
        fechaRaw: '2026-11-31',
      });
      await deliverWebhookAndProcess(harness, REPORTED_RECEIPT, 94003);
      expect(await harness.stateRepo.findByUserId(harness.userId)).toEqual(before);
      expect(harness.messages).not.toContain(expenseCopies.invalidDateRecovered());
      expect(harness.messages).not.toContain(expenseCopies.clarificationInterrupted());
      expect(harness.appendRow).not.toHaveBeenCalled();
      expect(harness.summaries).toHaveLength(0);
      expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();
    },
  );

  it('retains the queued expense when its date fails after confirming the active review', async () => {
    const harness = await buildHarness('enabled');
    await deliverWebhookAndProcess(harness, MERCADONA_MESSAGE, 95001);
    await deliverWebhookAndProcess(harness, REPORTED_RECEIPT, 95002);
    const queued = await harness.queueRepo.findByUserId(harness.userId);
    expect(queued).toHaveLength(1);
    harness.extractExpense.mockResolvedValueOnce({
      ...extractedFor(REPORTED_RECEIPT),
      fechaRaw: '2026-11-31',
    });
    await processMessageJob(
      await currentReviewCallback(harness, 'confirm-before-invalid-queue'),
      harness.deps,
    );
    expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual(queued);
    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'EXPENSE_RECEIVING',
    });
    expect(harness.appendRow).toHaveBeenCalledOnce();
    expect(await db.select().from(schema.expenseRecords)).toHaveLength(1);
    expect(harness.summaries).toHaveLength(1);
    expect(harness.messages).not.toContain(expenseCopies.invalidDateRecovered());
    expect(harness.messages).not.toContain(expenseCopies.expenseQueueClosingSummary(1));
    expect(harness.messages).toContain(expenseCopies.invalidDate('cancellable'));
  });

  it('runs the canonical webhook conversation and saves the exact expense only after bound confirmation', async () => {
    const harness = await buildHarness();
    const processJobs = await deliverWebhook(harness, MERCADONA_MESSAGE, 91001);

    expect(processJobs).toHaveLength(1);
    await processMessageJob({ data: processJobs[0] } as Job<ProcessMessageJobData>, harness.deps);

    const reviewState = await harness.stateRepo.findByUserId(harness.userId);
    expect({
      reviewState,
      errors: harness.errors.mock.calls,
      observations: harness.observations,
      messages: harness.messages,
      routerCalls: harness.routerDecide.mock.calls,
      extractCalls: harness.extractExpense.mock.calls,
    }).toMatchObject({
      reviewState: { currentState: 'EXPENSE_REVIEW' },
      errors: [],
    });
    expect(reviewState?.statePayload).toMatchObject({
      rawMessage: MERCADONA_MESSAGE,
      resolvedDate: '2026-09-11',
      extracted: {
        monto: 16.55,
        moneda: 'EUR',
        categoriaRaw: 'Mercadona',
        medioPago: 'CREDITO SANTANDER',
      },
      reviewBinding: { presentedAt: expect.any(String) as string },
    });
    expect(harness.appendRow).not.toHaveBeenCalled();
    expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();

    await processMessageJob(await currentReviewCallback(harness, 'confirm-1'), harness.deps);

    const saved = await harness.expenseRepo.findLatestByUserId(harness.userId);
    expect(saved).toMatchObject({
      monto: 16.55,
      moneda: 'EUR',
      concepto: 'Mercadona',
      medioPago: 'CREDITO SANTANDER',
      rawMessage: MERCADONA_MESSAGE,
    });
    expect(saved?.fechaGasto.toISOString().slice(0, 10)).toBe('2026-09-11');
    expect(harness.appendRow).toHaveBeenCalledOnce();
    expect(harness.deleteRow).not.toHaveBeenCalled();
    expect(harness.routerDecide).toHaveBeenCalledOnce();
    expect(harness.extractExpense).toHaveBeenCalledOnce();
    expect(harness.observations).toEqual([
      expect.objectContaining({
        mode: 'enabled',
        state: 'IDLE',
        proposedAction: 'register_expense',
        policyOutcome: 'allowed_enabled',
        provider: 'openai',
        model: 'gpt-4o-mini-2024-07-18',
        promptVersion: 'semantic-openai-v14',
        contractVersion: 'semantic-contract-v12',
        policyVersion: 'semantic-policy-v13',
        latencyMs: 11,
      }),
      expect.objectContaining({ state: 'EXPENSE_REVIEW', policyOutcome: 'deterministic_bypass' }),
    ]);
    expect(JSON.stringify(harness.observations)).not.toMatch(
      /Mercadona|34600111222|operationId|reviewBinding|providerBody|reasoning|integration-token/,
    );
  });

  it('completes clarification, queues another expense, cancels, and advances FIFO without losing source text', async () => {
    const harness = await buildHarness();

    await deliverWebhookAndProcess(harness, 'Taxi en euros', 92001);
    expect({
      state: await harness.stateRepo.findByUserId(harness.userId),
      errors: harness.errors.mock.calls,
    }).toMatchObject({
      state: {
        currentState: 'EXPENSE_CLARIFYING',
        statePayload: { rawMessage: 'Taxi en euros', missingField: 'monto' },
      },
      errors: [],
    });

    await deliverWebhookAndProcess(harness, '25', 92002);
    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { rawMessage: 'Taxi en euros 25', extracted: { monto: 25, moneda: 'EUR' } },
    });

    await deliverWebhookAndProcess(harness, 'Farmacia 8 EUR', 92003);
    expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual([
      expect.objectContaining({ position: 1, rawMessage: 'Farmacia 8 EUR' }),
    ]);
    expect((await harness.stateRepo.findByUserId(harness.userId))?.currentState).toBe(
      'EXPENSE_REVIEW',
    );

    await processMessageJob(job(harness, '/cancelar', 'cancel-1', futureTimestamp()), harness.deps);

    expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual([]);
    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: {
        rawMessage: 'Farmacia 8 EUR',
        extracted: { monto: 8, moneda: 'EUR' },
        queueRegisteredCount: 0,
      },
    });
    expect(harness.extractExpense).toHaveBeenCalledTimes(3);
    expect(harness.appendRow).not.toHaveBeenCalled();
    expect(harness.deleteRow).not.toHaveBeenCalled();
  });

  it('invalidates the old binding after semantic correction and saves the corrected amount once', async () => {
    const harness = await buildHarness();
    await deliverWebhookAndProcess(harness, MERCADONA_MESSAGE, 93001);
    const first = (await harness.stateRepo.findByUserId(harness.userId))!;
    const oldBinding = first.statePayload?.reviewBinding as ExpenseReviewBinding;

    await deliverWebhookAndProcess(harness, 'sí, pero cambia el importe a 25', 93002);
    const corrected = (await harness.stateRepo.findByUserId(harness.userId))!;
    const newBinding = corrected.statePayload?.reviewBinding as ExpenseReviewBinding;
    expect(corrected.statePayload).toMatchObject({ extracted: { monto: 25 } });
    expect(newBinding.revision).toBe(oldBinding.revision + 1);
    expect(newBinding.presentedAt).toEqual(expect.any(String));
    expect(harness.appendRow).not.toHaveBeenCalled();

    await processMessageJob(
      callbackJob(harness, oldBinding, 'old-confirm', futureTimestamp()),
      harness.deps,
    );
    expect(harness.appendRow).not.toHaveBeenCalled();

    const rebound = (await harness.stateRepo.findByUserId(harness.userId))!.statePayload
      ?.reviewBinding as ExpenseReviewBinding;
    await processMessageJob(
      callbackJob(harness, rebound, 'new-confirm', futureTimestamp()),
      harness.deps,
    );

    expect(harness.appendRow).toHaveBeenCalledOnce();
    expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toMatchObject({
      monto: 25,
      rawMessage: MERCADONA_MESSAGE,
    });
    expect(harness.interpretCorrection).toHaveBeenCalledOnce();
    expect(harness.routerDecide).toHaveBeenCalledTimes(2);
  });

  it('handles clarification replacement and review queue overflow through webhook-to-worker delivery', async () => {
    const harness = await buildHarness();

    await deliverWebhookAndProcess(harness, 'Taxi en euros', 94001);
    await deliverWebhookAndProcess(harness, MERCADONA_MESSAGE, 94002);

    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: {
        rawMessage: MERCADONA_MESSAGE,
        resolvedDate: '2026-09-11',
        extracted: { monto: 16.55, moneda: 'EUR' },
      },
    });

    await deliverWebhookAndProcess(harness, 'Farmacia 8 EUR', 94003);
    await deliverWebhookAndProcess(harness, 'Taxi 7 EUR', 94004);
    await deliverWebhookAndProcess(harness, 'Supermercado 9 EUR', 94005);

    expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual([
      expect.objectContaining({ position: 1, rawMessage: 'Farmacia 8 EUR' }),
      expect.objectContaining({ position: 2, rawMessage: 'Taxi 7 EUR' }),
    ]);
    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { rawMessage: MERCADONA_MESSAGE },
    });
    expect(harness.extractExpense).toHaveBeenCalledTimes(2);
    expect(harness.appendRow).not.toHaveBeenCalled();
    expect(harness.deleteRow).not.toHaveBeenCalled();
    expect(
      harness.messages.some((message) =>
        message.includes('Confirmá o cancelá el actual antes de agregar otro'),
      ),
    ).toBe(true);
  });

  it.each([
    ['provider timeout', { status: 'failed', code: 'TIMEOUT' }],
    ['provider refusal', { status: 'failed', code: 'MODEL_REFUSAL' }],
    ['invalid provider output', { unexpected: true }],
  ] as const)(
    'fails closed on %s without expense, queue, or spreadsheet effects',
    async (_name, result) => {
      const harness = await buildHarness();
      harness.routerDecide.mockResolvedValueOnce(result as never);

      await deliverWebhookAndProcess(harness, 'Mercadona 16,55 EUR', 95001);

      expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
        currentState: 'IDLE',
        statePayload: null,
      });
      expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();
      expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual([]);
      expect(harness.extractExpense).not.toHaveBeenCalled();
      expect(harness.interpretCorrection).not.toHaveBeenCalled();
      expect(harness.appendRow).not.toHaveBeenCalled();
      expect(harness.deleteRow).not.toHaveBeenCalled();
      expect(harness.messages).toHaveLength(2);
      expect(harness.observations).toEqual([
        expect.objectContaining({ mode: 'enabled', policyOutcome: 'router_failure' }),
      ]);
    },
  );

  it('rejects an invalid legacy review payload before router or financial effects', async () => {
    const harness = await buildHarness();
    await sql`
      update conversation_states
      set current_state = 'EXPENSE_REVIEW',
          state_payload = ${JSON.stringify({ legacy: true })}::jsonb,
          revision = revision + 1
      where user_id = ${harness.userId}
    `;

    await deliverWebhookAndProcess(harness, 'Cambia el importe a 25', 96001);

    expect(harness.routerDecide).not.toHaveBeenCalled();
    expect(harness.extractExpense).not.toHaveBeenCalled();
    expect(harness.interpretCorrection).not.toHaveBeenCalled();
    expect(await harness.expenseRepo.findLatestByUserId(harness.userId)).toBeNull();
    expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual([]);
    expect(harness.appendRow).not.toHaveBeenCalled();
    expect(harness.deleteRow).not.toHaveBeenCalled();
    expect(harness.observations).toEqual([
      expect.objectContaining({
        mode: 'enabled',
        policyOutcome: 'invalid_context',
        errorCode: 'INVALID_STATE_CONTEXT',
      }),
    ]);
  });

  it('expires the previous save grant during queued review help without changing the review binding', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98000);
    await h.queueRepo.enqueue(h.userId, 'Farmacia 8 EUR', 'telegram');
    await processMessageJob(
      callbackJob(h, h.summaries.at(-1)!.binding, 'save-before-review-help', futureTimestamp()),
      h.deps,
    );
    const before = (await h.stateRepo.findByUserId(h.userId))!;
    expect(before.currentState).toBe('EXPENSE_REVIEW');
    expect(before.statePayload!.immediateUndoExpenseId).toBeTruthy();
    await h.queueRepo.enqueue(h.userId, 'Taxi 7 EUR', 'telegram');
    const queue = await h.queueRepo.findByUserId(h.userId);
    const record = await h.expenseRepo.findLatestByUserId(h.userId);
    await deliverWebhookAndProcess(h, '¿Cómo cambio de hoja?', 98001);
    const after = (await h.stateRepo.findByUserId(h.userId))!;
    const expectedPayload = { ...before.statePayload };
    delete expectedPayload.immediateUndoExpenseId;
    expect(after.statePayload).toEqual(expectedPayload);
    expect(BigInt(after.revision)).toBe(BigInt(before.revision) + 1n);
    expect(after.expiresAt).toEqual(before.expiresAt);
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queue);
    await deliverWebhookAndProcess(h, 'deshacer', 98002);
    expect(h.deleteRow).not.toHaveBeenCalled();
    expect(await h.expenseRepo.findLatestByUserId(h.userId)).toEqual(record);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(after);
    expect(h.appendRow).toHaveBeenCalledOnce();
  });

  it.each(['enabled', 'shadow', 'off'] as const)(
    'does not cancel a Para-prefixed question in %s mode',
    async (mode) => {
      const h = await buildHarness();
      await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98100);
      await h.queueRepo.enqueue(h.userId, 'Farmacia 8 EUR', 'telegram');
      const before = await h.stateRepo.findByUserId(h.userId);
      const queue = await h.queueRepo.findByUserId(h.userId);
      h.setMode(mode);
      const calls = h.routerDecide.mock.calls.length;
      await deliverWebhookAndProcess(h, 'Para cambiar de hoja, ¿qué tengo que hacer?', 98101);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queue);
      expect(h.routerDecide.mock.calls.length).toBe(calls + (mode === 'off' ? 0 : 1));
      expect(h.messages).not.toContain('Registro cancelado.');
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
    },
  );

  it('rejects a cached non-help proposal when the lease is lost during OAuth', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98200);
    const before = await h.stateRepo.findByUserId(h.userId);
    const realLock = h.deps.userProcessingLock;
    const renew = vi.fn().mockResolvedValue(false);
    h.deps.userProcessingLock = {
      acquire: (...args) => realLock.acquire(...args),
      renew,
      isOwned: (...args) => realLock.isOwned(...args),
      release: (...args) => realLock.release(...args),
    };
    let enter!: () => void;
    let finish!: () => void;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const contextValidity: boolean[] = [];
    h.deps.accessRequests = {
      findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
    } as never;
    h.deps.requestAccess = { execute: vi.fn() } as never;
    h.deps.oauthAdmission = {
      getValidAccessToken: vi.fn(async () => {
        contextValidity.push(h.deps.transitionState.currentState(h.userId) !== null);
        enter();
        await gate;
        contextValidity.push(h.deps.transitionState.currentState(h.userId) !== null);
        return { accessToken: 'test-token', expiresAt: new Date('2099-01-01'), refreshed: false };
      }),
    } as never;
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const processing = processMessageJob(job(h, 'Farmacia 8 EUR', 'lease-lost-oauth'), h.deps);
    try {
      await Promise.race([
        entered,
        processing.then(() => {
          throw new Error('Message processing ended before entering OAuth admission');
        }),
      ]);
      await vi.advanceTimersByTimeAsync(30_001);
      expect(renew).toHaveBeenCalled();
      finish();
      await processing;
    } finally {
      finish();
      try {
        await processing;
      } finally {
        vi.useRealTimers();
      }
    }
    expect(contextValidity).toEqual([true, false]);
    expect(h.errors).toHaveBeenCalledWith(expect.objectContaining({ code: 'LOCK_RENEW_LOST' }));
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
    expect(h.extractExpense).toHaveBeenCalledOnce();
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.observations.at(-1)).toMatchObject({
      proposedAction: 'register_expense',
      toolDispatched: false,
      toolResultCode: 'lease_lost',
      policyOutcome: 'dispatch_rejected',
    });
  });

  it('records OAuth rejection without dispatching a non-informational proposal', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98300);
    const before = await h.stateRepo.findByUserId(h.userId);
    h.deps.accessRequests = {
      findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
    } as never;
    h.deps.requestAccess = { execute: vi.fn() } as never;
    h.deps.oauthAdmission = {
      getValidAccessToken: vi
        .fn()
        .mockRejectedValue(new SpreadsheetError('test rejection', { code: 'AUTH_ERROR' })),
    } as never;
    await deliverWebhookAndProcess(h, 'Farmacia 8 EUR', 98301);
    expect(h.observations.at(-1)).toMatchObject({
      proposedAction: 'register_expense',
      toolDispatched: false,
      toolResultCode: 'oauth_rejected',
      policyOutcome: 'dispatch_rejected',
    });
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it.each(['missing', 'revoked'] as const)(
    'provides a working reconnect path for %s credentials without approval',
    async (status) => {
      const h = await buildHarness('enabled', false);
      if (status === 'revoked')
        await new DrizzleOAuthTokenRepository(db).upsert({
          userId: h.userId,
          provider: 'google',
          accessTokenEnc: Buffer.alloc(32),
          refreshTokenEnc: Buffer.alloc(32),
          iv: Buffer.alloc(16),
          refreshIv: Buffer.alloc(16),
          accessTokenExpiresAt: new Date(0),
          scope: [],
          grantedAt: new Date(),
          lastRefreshedAt: null,
          revokedAt: new Date(),
        });
      const before = await h.stateRepo.findByUserId(h.userId);
      h.deps.startSettingsReauthorization = new StartSettingsReauthorization({
        oauthService: {
          buildAuthUrl: vi.fn().mockReturnValue('https://example.test/authorize'),
        } as never,
        configRepository: h.deps.spreadsheetConfigRepository,
        redis,
        reminderQueue: {
          add: vi.fn().mockResolvedValue({ id: 'reconnect-reminder' }),
          remove: vi.fn(),
        } as never,
        transitionState: h.deps.transitionState,
        messagingPort: h.deps.messagingAdapters.telegram,
        redirectUri: 'https://example.test/callback',
        generateState: () => 'reconnect-test-nonce',
      });
      wireSettings(h);
      await deliverWebhookAndProcess(h, '¿Qué puedo configurar?', 98400);
      expect(h.messages.at(-1)).toContain('elegí 2');
      expect(h.messages.at(-1)).not.toContain('Escribí empezar');
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      await deliverWebhookAndProcess(h, 'configuración', 98401);
      await deliverWebhookAndProcess(h, '2', 98402, true);
      expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
        currentState: 'SETTINGS_OAUTH',
      });
      expect(h.messages.at(-1)).toContain('https://example.test/authorize');
      expect(h.extractExpense).not.toHaveBeenCalled();
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
    },
  );

  it('runs help, the reported standalone amount correction and a queued Taxi without repeating messages', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98500);
    await deliverWebhookAndProcess(h, 'Para cambiar de hoja, ¿qué tengo que hacer?', 98501);
    await deliverWebhookAndProcess(h, 'El importe era 12 euros', 98502);
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { extracted: { monto: 12 } },
    });
    await deliverWebhookAndProcess(h, 'Taxi 20 euros TC', 98503);
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual([
      expect.objectContaining({ rawMessage: 'Taxi 20 euros TC' }),
    ]);
    expect(h.interpretCorrection).toHaveBeenCalledOnce();
    expect(h.appendRow).not.toHaveBeenCalled();
    const confirm = callbackJob(
      h,
      h.summaries.at(-1)!.binding,
      'reported-flow-confirm',
      futureTimestamp(),
    );
    await processMessageJob(confirm, h.deps);
    expect(h.appendRow).toHaveBeenCalledOnce();
    expect(await h.expenseRepo.findLatestByUserId(h.userId)).toMatchObject({ monto: 12 });
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { rawMessage: 'Taxi 20 euros TC' },
    });
  });

  it('acknowledges each accepted message, preserves the review, and rejects overflow without a success notice', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98700);
    const before = await h.stateRepo.findByUserId(h.userId);
    for (const [index, id] of [98701, 98702].entries()) {
      const start = h.messages.length;
      await deliverWebhookAndProcess(h, 'Taxi 20 euros TC', id);
      expect(h.messages.slice(start)).toEqual([
        expect.stringContaining('procesando'),
        expenseCopies.expenseQueued((index + 1) as 1 | 2),
      ]);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(await h.queueRepo.findByUserId(h.userId)).toHaveLength(index + 1);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.interpretCorrection).not.toHaveBeenCalled();
    }
    const overflowStart = h.messages.length;
    await deliverWebhookAndProcess(h, 'Taxi 20 euros TC', 98703);
    expect(h.messages.slice(overflowStart)).toEqual([
      expect.stringContaining('procesando'),
      expenseCopies.expenseQueueFull(),
    ]);
    expect(await h.queueRepo.findByUserId(h.userId)).toHaveLength(2);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    const confirmStart = h.messages.length;
    await processMessageJob(
      callbackJob(h, h.summaries.at(-1)!.binding, 'queued-notice-confirm', futureTimestamp()),
      h.deps,
    );
    const confirmation = h.messages.slice(confirmStart);
    expect(confirmation).toContain(expenseCopies.expenseQueueNotice(2));
    expect(confirmation).not.toContain('Tenés 3 gastos pendientes. Vamos con el siguiente:');
    expect(h.appendRow).toHaveBeenCalledOnce();
    expect(await h.queueRepo.findByUserId(h.userId)).toHaveLength(1);
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { rawMessage: 'Taxi 20 euros TC' },
    });
  });

  it.each(['failure', 'throw'] as const)(
    'retains admission when its acknowledgment delivery returns %s without sending resend guidance',
    async (delivery) => {
      const h = await buildHarness();
      await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98800);
      const before = await h.stateRepo.findByUserId(h.userId);
      const send = vi.spyOn(h.deps.messagingAdapters.telegram, 'sendMessage');
      const start = h.messages.length;
      if (delivery === 'failure')
        send.mockResolvedValueOnce({ status: 'failure', errorCode: 'NETWORK' });
      else send.mockRejectedValueOnce(new Error('delivery unavailable'));

      await processMessageJob(job(h, 'Taxi 20 euros TC', 'notice-delivery-failed'), h.deps);

      expect(h.messages.slice(start)).toEqual([]);
      expect(await h.queueRepo.findByUserId(h.userId)).toHaveLength(1);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(h.errors).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'EXPENSE_QUEUE_NOTICE_FAILED' }),
      );
      expect(h.routerDecide).toHaveBeenCalledTimes(2);
      expect(h.appendRow).not.toHaveBeenCalled();
    },
  );

  it('explains a rejected generation without claiming a correction or queue admission', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 98600);
    const before = await h.stateRepo.findByUserId(h.userId);
    h.routerDecide.mockResolvedValueOnce({
      status: 'failed',
      code: 'INVALID_OUTPUT',
      metadata: ROUTER_METADATA,
    } as never);
    const calls = h.routerDecide.mock.calls.length;
    await deliverWebhookAndProcess(h, 'El importe era 12 euros', 98601);
    expect(h.messages.at(-1)).toContain('No pude interpretar este mensaje');
    expect(h.messages.at(-1)).toContain('no se agregó a la cola');
    expect(h.messages.at(-1)).not.toContain('¿Confirmamos el registro');
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
    expect(h.interpretCorrection).not.toHaveBeenCalled();
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.routerDecide.mock.calls.length).toBe(calls + 1);
    expect(h.observations.at(-1)).toMatchObject({
      policyOutcome: 'router_failure',
      errorCode: 'INVALID_OUTPUT',
    });
  });

  it.each(['stop', 'length', 'provider_error'] as const)(
    'handles the reported unknown-child correction through real Groq HTTP adaptation (%s)',
    async (result) => {
      const h = await buildHarness();
      const { choice } = await openChildChoice(h, 99000);
      const jobs = await deliverWebhook(
        h,
        '',
        99002,
        encodeExpenseChoiceCallback({
          action: 's',
          reference: choice.presentation!.presentationId,
          position: 2,
        }),
      );
      await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
      const before = (await h.stateRepo.findByUserId(h.userId))!;
      expect(before.statePayload).toMatchObject({
        resolvedCategory: 'Comida',
        resolvedSubcategory: 'Restaurante',
      });
      const catalog = await db.select().from(schema.userSubcategories);
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify(
            result === 'provider_error'
              ? {
                  error: {
                    message: 'private provider body',
                    type: 'rate_limit_error',
                    code: 'rate_limit_exceeded',
                  },
                }
              : {
                  id: 'correction-test',
                  object: 'chat.completion',
                  created: 0,
                  model: 'openai/gpt-oss-20b',
                  choices: [
                    {
                      index: 0,
                      message: {
                        role: 'assistant',
                        content:
                          result === 'length'
                            ? null
                            : JSON.stringify({
                                intent: 'correction',
                                changed_fields: ['subcategoria'],
                                monto: null,
                                moneda: null,
                                categoria_raw: null,
                                subcategoria_raw: 'HijaPruebaXYZ',
                                fecha_raw: null,
                                medio_pago: null,
                              }),
                      },
                      finish_reason: result,
                    },
                  ],
                },
          ),
          {
            status: result === 'provider_error' ? 429 : 200,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      );
      vi.stubGlobal('fetch', fetchMock);
      try {
        const adapter = new GroqAdapter('test-only');
        h.interpretCorrection.mockImplementationOnce((raw, current, context) =>
          adapter.interpretCorrection(raw, current, context),
        );
        await deliverWebhookAndProcess(h, 'cambiá la subcategoría a HijaPruebaXYZ', 99003, true);
        expect(fetchMock).toHaveBeenCalledOnce();
        const init = fetchMock.mock.calls[0]![1] as RequestInit;
        expect(JSON.parse(init.body as string)).toMatchObject({
          reasoning_effort: 'low',
          max_completion_tokens: 1024,
          response_format: { type: 'json_schema', json_schema: { strict: true } },
        });
        const after = await h.stateRepo.findByUserId(h.userId);
        if (result === 'stop') {
          expect(after?.expiresAt).toEqual(before.expiresAt);
          expect(parseExpenseCategoryChoice(after?.statePayload)).toMatchObject({
            kind: 'subcategory',
            attemptedName: 'HijaPruebaXYZ',
            parentCategoryName: 'Comida',
            presentation: {
              presentedAt: expect.any(String) as string,
              options: [
                { position: 1, label: 'Alimentos' },
                { position: 2, label: 'Restaurante' },
              ],
            },
          });
        } else {
          expect(after).toEqual(before);
          expect(h.messages.at(-1)).toContain('No pude completar la corrección');
          expect(h.messages.at(-1)).toContain('/revisar');
          expect(h.observations.at(-1)).toMatchObject({
            proposedAction: 'correct_expense',
            policyOutcome: 'dispatch_failed',
          });
        }
        expect(await db.select().from(schema.userSubcategories)).toEqual(catalog);
        expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
        expect(await h.expenseRepo.findLatestByUserId(h.userId)).toBeNull();
        expect(h.appendRow).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it('answers review help through webhook delivery, preserves the queue, and later saves once', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 97000);
    await h.queueRepo.enqueue(h.userId, 'Farmacia 8 EUR', 'telegram');
    const before = await h.stateRepo.findByUserId(h.userId);
    const queue = await h.queueRepo.findByUserId(h.userId);
    for (const [index, message] of ['¿Cómo cambio de hoja?', '¿Qué puedo configurar?'].entries()) {
      await deliverWebhookAndProcess(h, message, 97001 + index);
      expect(h.messages.at(-1)).toContain('configuración');
      expect(h.messages.at(-1)).toContain('Primero confirmá o cancelá');
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queue);
    }
    await deliverWebhookAndProcess(h, 'Sí, pero ¿cómo cambio de hoja?', 97003);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.interpretCorrection).not.toHaveBeenCalled();
    expect(h.extractExpense).toHaveBeenCalledOnce();
    expect(h.observations.filter((o) => o.proposedAction === 'request_contextual_help')).toEqual([
      expect.objectContaining({
        helpTopic: 'change_sheet',
        toolDispatched: true,
        deliveryOutcome: 'success',
      }),
      expect.objectContaining({
        helpTopic: 'settings_overview',
        toolDispatched: true,
        deliveryOutcome: 'success',
      }),
    ]);
    await deliverWebhookAndProcess(h, 'cambia el importe a 25', 97004);
    const confirm = callbackJob(h, h.summaries.at(-1)!.binding, 'help-confirm', futureTimestamp());
    await processMessageJob(confirm, h.deps);
    await processMessageJob(confirm, h.deps);
    expect(h.appendRow).toHaveBeenCalledOnce();
    expect(h.deleteRow).not.toHaveBeenCalled();
    expect(await h.expenseRepo.findLatestByUserId(h.userId)).toMatchObject({
      monto: 25,
      rawMessage: MERCADONA_MESSAGE,
    });
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { rawMessage: 'Farmacia 8 EUR' },
    });
  });

  it('answers idle setup help before OAuth and leaves configuration and conversation unchanged', async () => {
    const h = await buildHarness();
    const before = await h.stateRepo.findByUserId(h.userId);
    const config = await h.deps.spreadsheetConfigRepository.findByUserId(h.userId);
    h.deps.accessRequests = {
      findApproved: vi.fn().mockResolvedValue({ id: 'approved' }),
    } as never;
    h.deps.requestAccess = { execute: vi.fn() } as never;
    const getValidAccessToken = vi.fn().mockRejectedValue(new Error('OAuth must not run for help'));
    h.deps.oauthAdmission = { getValidAccessToken } as unknown as NonNullable<
      MessageWorkerDeps['oauthAdmission']
    >;
    await deliverWebhookAndProcess(h, '¿Qué puedo configurar?', 97100);
    expect(h.messages.at(-1)).toContain('Escribí continuar');
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await h.deps.spreadsheetConfigRepository.findByUserId(h.userId)).toEqual(config);
    expect(getValidAccessToken).not.toHaveBeenCalled();
    expect(h.extractExpense).not.toHaveBeenCalled();
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(h.observations.at(-1)).toMatchObject({
      toolResultCode: 'setup_required',
      helpTopic: 'settings_overview',
    });
  });

  it('consumes immediate-undo eligibility once before an idle help snapshot', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 97200);
    await processMessageJob(
      callbackJob(h, h.summaries.at(-1)!.binding, 'pre-help-save', futureTimestamp()),
      h.deps,
    );
    const saved = (await h.stateRepo.findByUserId(h.userId))!;
    expect(saved.statePayload?.immediateUndoExpenseId).toBeTruthy();
    await deliverWebhookAndProcess(h, '¿Cómo cambio de hoja?', 97201);
    const after = (await h.stateRepo.findByUserId(h.userId))!;
    expect(after).toMatchObject({ currentState: 'IDLE', statePayload: null });
    expect(after.revision).not.toBe(saved.revision);
    expect(h.appendRow).toHaveBeenCalledOnce();
    expect(h.deleteRow).not.toHaveBeenCalled();
    expect(h.messages.at(-1)).toContain('4. Cambiar hoja');
  });

  it.each(['shadow', 'off'] as const)(
    'rolls a queued help question back to %s without help dispatch',
    async (mode) => {
      const h = await buildHarness();
      await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 97300);
      const before = await h.stateRepo.findByUserId(h.userId);
      const queued = job(h, '¿Cómo cambio de hoja?', 'queued-help');
      h.setMode(mode);
      const calls = h.routerDecide.mock.calls.length;
      await processMessageJob(queued, h.deps);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(h.routerDecide.mock.calls.length).toBe(calls + (mode === 'shadow' ? 1 : 0));
      expect(h.observations.some((o) => o.toolDispatched)).toBe(false);
      expect(h.appendRow).not.toHaveBeenCalled();
      expect(h.deleteRow).not.toHaveBeenCalled();
    },
  );

  it('answers webhook category queries, deduplicates and keeps the binding for later correction and one save', async () => {
    const h = await buildHarness();
    const config = (await h.deps.spreadsheetConfigRepository.findByUserId(h.userId))!;
    const otherUser = await createUser(db);
    const foreign = await createSpreadsheetConfig(db, { userId: otherUser.userId });
    await db.insert(schema.userCategories).values([
      { spreadsheetId: config.id, rawValue: 'Comida', normalizedValue: 'comida', isActive: true },
      {
        spreadsheetId: config.id,
        rawValue: 'Transporte',
        normalizedValue: 'transporte',
        isActive: true,
      },
      {
        spreadsheetId: config.id,
        rawValue: 'Archivada',
        normalizedValue: 'archivada',
        isActive: false,
      },
      {
        spreadsheetId: foreign.id,
        rawValue: 'Privada',
        normalizedValue: 'privada',
        isActive: true,
      },
    ]);
    await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 93000);
    await h.queueRepo.enqueue(h.userId, 'Farmacia 8 EUR', 'telegram');
    const queuedBefore = await h.queueRepo.findByUserId(h.userId);
    const before = await h.stateRepo.findByUserId(h.userId);
    for (const [i, query] of [
      '¿Qué categorías tengo?',
      '¿Con qué categorías puedo clasificar este gasto?',
    ].entries()) {
      const jobs = await deliverWebhook(h, query, 93001 + i);
      await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
      expect(h.messages.at(-1)).toContain('Comida');
      expect(h.messages.at(-1)).toContain('Transporte');
      expect(h.messages.at(-1)).not.toMatch(/Archivada|Privada/);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    }
    expect(h.observations.filter((o) => o.proposedAction === 'list_expense_categories')).toEqual([
      expect.objectContaining({ toolDispatched: true, toolResultCode: 'available' }),
      expect.objectContaining({ toolDispatched: true, toolResultCode: 'available' }),
    ]);
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual(queuedBefore);
    await deliverWebhookAndProcess(h, '¿Qué categorías tengo? y cambia el importe a 25', 93003);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.observations.at(-1)).toMatchObject({ proposedAction: 'request_clarification' });
    await deliverWebhookAndProcess(h, 'cambia el importe a 25', 93004);
    expect(await h.stateRepo.findByUserId(h.userId)).toMatchObject({
      statePayload: { extracted: { monto: 25 } },
    });
    const confirm = callbackJob(
      h,
      h.summaries.at(-1)!.binding,
      'category-confirm',
      futureTimestamp(),
    );
    await processMessageJob(confirm, h.deps);
    await processMessageJob(confirm, h.deps);
    expect(h.appendRow).toHaveBeenCalledOnce();
    expect(h.deleteRow).not.toHaveBeenCalled();
    expect(await h.expenseRepo.findLatestByUserId(h.userId)).toMatchObject({ monto: 25 });
  });

  it.each(['shadow', 'off'] as const)(
    'does not dispatch the category tool after switching an active review to %s',
    async (mode) => {
      const h = await buildHarness();
      await deliverWebhookAndProcess(h, MERCADONA_MESSAGE, 94000);
      const before = await h.stateRepo.findByUserId(h.userId);
      h.setMode(mode);
      const calls = h.routerDecide.mock.calls.length;
      await deliverWebhookAndProcess(h, '¿Qué categorías tengo?', 94001);
      expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
      expect(h.observations.some((o) => o.toolDispatched)).toBe(false);
      expect(h.routerDecide.mock.calls.length).toBe(calls + (mode === 'shadow' ? 1 : 0));
      expect(h.appendRow).not.toHaveBeenCalled();
    },
  );

  it('keeps normal-review text read-only and uses recoverable current buttons through the webhook', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, 'Restaurante 10 EUR', 94001);
    const before = (await h.stateRepo.findByUserId(h.userId))!;
    expect(before.currentState).toBe('EXPENSE_REVIEW');
    expect(before.statePayload).toMatchObject({
      extracted: { monto: 10 },
      reviewBinding: { presentedAt: expect.any(String) as string },
    });
    for (const [index, text] of ['sí', 'guardalo', 'cancelar'].entries())
      await deliverWebhookAndProcess(h, text, 94002 + index);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(h.appendRow).not.toHaveBeenCalled();
    await deliverWebhookAndProcess(h, '/revisar', 94010);
    const current = (await h.stateRepo.findByUserId(h.userId))!;
    expect(current.expiresAt).toEqual(before.expiresAt);
    const stale = before.statePayload!.reviewBinding as ExpenseReviewBinding;
    const fresh = current.statePayload!.reviewBinding as ExpenseReviewBinding;
    expect(fresh.operationId).toBe(stale.operationId);
    expect(fresh.revision).toBe(stale.revision + 1);
    const oldJobs = await deliverWebhook(
      h,
      '',
      94011,
      encodeExpenseReviewCallback('confirm', stale.operationId, stale.revision),
    );
    await processMessageJob({ data: oldJobs[0] } as Job<ProcessMessageJobData>, h.deps);
    expect(h.appendRow).not.toHaveBeenCalled();
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(current);
    h.routerDecide.mockRejectedValue(new Error('provider unavailable'));
    const calls = h.routerDecide.mock.calls.length;
    const jobs = await deliverWebhook(
      h,
      '',
      94012,
      encodeExpenseReviewCallback('confirm', fresh.operationId, fresh.revision),
    );
    await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
    await processMessageJob({ data: jobs[0] } as Job<ProcessMessageJobData>, h.deps);
    expect(h.routerDecide).toHaveBeenCalledTimes(calls);
    expect(h.appendRow).toHaveBeenCalledOnce();
  });

  it('rejects dispatch after Redis ownership changes before periodic renewal', async () => {
    const h = await buildHarness();
    await deliverWebhookAndProcess(h, 'Restaurante 10 EUR', 94101);
    const before = await h.stateRepo.findByUserId(h.userId);
    h.routerDecide.mockImplementationOnce(async (input) => {
      await redis.set('process-message:lock:' + h.userId, 'successor-token', 'PX', 60000);
      return {
        status: 'proposed',
        decision: semanticDecision(input.state, input.rawMessage),
        metadata: ROUTER_METADATA,
      };
    });
    await deliverWebhookAndProcess(h, 'Taxi 20 EUR', 94102);
    expect(await h.stateRepo.findByUserId(h.userId)).toEqual(before);
    expect(await h.queueRepo.findByUserId(h.userId)).toEqual([]);
    expect(await redis.get('process-message:lock:' + h.userId)).toBe('successor-token');
    expect(h.appendRow).not.toHaveBeenCalled();
  });

  it('rolls queued work back from enabled to shadow and off with active payloads intact', async () => {
    const harness = await buildHarness('enabled');
    await processMessageJob(job(harness, 'Taxi en euros', 'clarification-start'), harness.deps);
    const clarification = (await harness.stateRepo.findByUserId(harness.userId))!;
    const queuedClarificationReply = job(harness, '25', 'queued-before-shadow');
    harness.setMode('shadow');

    await processMessageJob(queuedClarificationReply, harness.deps);

    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { rawMessage: 'Taxi en euros 25' },
    });
    expect(clarification.statePayload).toMatchObject({ rawMessage: 'Taxi en euros' });
    expect(harness.routerDecide).toHaveBeenCalledTimes(2);

    const queuedReviewCancellation = job(
      harness,
      '/cancelar',
      'queued-before-off',
      futureTimestamp(),
    );
    harness.setMode('off');
    await processMessageJob(queuedReviewCancellation, harness.deps);

    expect(await harness.stateRepo.findByUserId(harness.userId)).toMatchObject({
      currentState: 'IDLE',
      statePayload: null,
    });
    expect(await harness.queueRepo.findByUserId(harness.userId)).toEqual([]);
    expect(harness.appendRow).not.toHaveBeenCalled();
    expect(harness.deleteRow).not.toHaveBeenCalled();
    expect(harness.observations).toEqual([
      expect.objectContaining({ mode: 'enabled', policyOutcome: 'allowed_enabled' }),
      expect.objectContaining({ mode: 'shadow', policyOutcome: 'allowed_shadow' }),
    ]);
  });

  async function currentReviewCallback(harness: ExpenseFlowHarness, sourceId: string) {
    const state = await harness.stateRepo.findByUserId(harness.userId);
    const binding = state?.statePayload?.reviewBinding as ExpenseReviewBinding;
    return callbackJob(harness, binding, sourceId, futureTimestamp());
  }

  async function deliverWebhook(
    harness: ExpenseFlowHarness,
    text: string,
    updateId: number,
    callbackData?: string,
    freshChoiceReply = false,
  ): Promise<ProcessMessageJobData[]> {
    const incomingJobs: IncomingMessageJobData[] = [];
    const processJobs: ProcessMessageJobData[] = [];
    const app = Fastify({ logger: false });
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    registerTelegramWebhook(app, {
      webhookSecret: WEBHOOK_SECRET,
      incomingMessageQueue: {
        add: vi.fn((_name: string, data: IncomingMessageJobData) => {
          incomingJobs.push(data);
          return Promise.resolve();
        }),
      } as unknown as Queue<IncomingMessageJobData>,
      handleStartCommand: { execute: vi.fn() } as never,
      sendImmediateAcknowledgement: new SendImmediateAcknowledgement(
        harness.deps.messagingAdapters.telegram,
      ),
      resolveIdentity: new ResolveUserIdentityUseCase(harness.deps.userRepo, harness.stateRepo),
      messaging: harness.deps.messagingAdapters.telegram,
    } satisfies TelegramWebhookDeps);
    const response = await app.inject({
      method: 'POST',
      url: '/webhook/telegram',
      headers: { 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
      payload: callbackData
        ? {
            update_id: updateId,
            callback_query: {
              id: String(updateId),
              from: { id: Number(EXTERNAL_ID) },
              data: callbackData,
              message: {
                message_id: updateId,
                date: Math.floor(Date.now() / 1000),
                chat: { id: Number(EXTERNAL_ID), type: 'private' },
              },
            },
          }
        : {
            update_id: updateId,
            message: {
              message_id: updateId,
              from: { id: Number(EXTERNAL_ID) },
              chat: { id: Number(EXTERNAL_ID), type: 'private' },
              text,
              date: Math.floor(Date.now() / 1000) + (freshChoiceReply ? 1 : 0),
            },
          },
    });
    expect(response.statusCode).toBe(200);
    expect(incomingJobs).toHaveLength(1);

    const route = new RouteIncomingMessage({
      messageQueue: {
        add: vi.fn((_name: string, data: ProcessMessageJobData) => {
          processJobs.push(data);
          return Promise.resolve();
        }),
      } as unknown as Queue<ProcessMessageJobData>,
      resolveIdentity: new ResolveUserIdentityUseCase(harness.deps.userRepo, harness.stateRepo),
      handleUnsupportedMessage: new HandleUnsupportedMessage(
        harness.deps.messagingAdapters.telegram,
      ),
      deterministicRoutingPolicy: harness.deps.deterministicRoutingPolicy,
      sendGuidance: harness.deps.sendGuidance,
      getConversationState: harness.deps.getConversationState,
      processedMessageRepository: new RedisProcessedMessageRepository(redis),
      semanticRoutingPolicy: harness.policy,
    });
    await processIncomingMessageJob(
      { data: incomingJobs[0] } as Job<IncomingMessageJobData>,
      route,
    );
    await processIncomingMessageJob(
      { data: incomingJobs[0] } as Job<IncomingMessageJobData>,
      route,
    );
    expect(processJobs).toHaveLength(1);
    await app.close();
    return processJobs;
  }

  async function deliverWebhookAndProcess(
    harness: ExpenseFlowHarness,
    text: string,
    updateId: number,
    freshChoiceReply = false,
  ): Promise<void> {
    const processJobs = await deliverWebhook(harness, text, updateId, undefined, freshChoiceReply);
    await processMessageJob({ data: processJobs[0] } as Job<ProcessMessageJobData>, harness.deps);
  }
});

function mapping(
  spreadsheetId: string,
  GasttoField:
    | 'monto'
    | 'moneda'
    | 'fecha'
    | 'concepto'
    | 'medio_pago'
    | 'categoria'
    | 'subcategoria',
  columnIndex: number,
) {
  return {
    spreadsheetId,
    GasttoField,
    columnIndex,
    columnHeader: GasttoField,
    inferred: false,
    confirmedAt: new Date(),
  };
}

function extractedFor(rawMessage: string) {
  if (rawMessage.includes('Mercadona')) {
    return {
      monto: 16.55,
      moneda: 'EUR' as const,
      categoriaRaw: 'Mercadona',
      subcategoriaRaw: null,
      fechaRaw: '2026-09-11',
      medioPago: 'CREDITO SANTANDER',
      confianzaCategoria: 'alta' as const,
      confianzaSubcategoria: 'nula' as const,
    };
  }
  if (rawMessage.includes('Farmacia')) {
    return {
      monto: 8,
      moneda: 'EUR' as const,
      categoriaRaw: 'Farmacia',
      subcategoriaRaw: null,
      fechaRaw: '2026-09-16',
      medioPago: null,
      confianzaCategoria: 'alta' as const,
      confianzaSubcategoria: 'nula' as const,
    };
  }
  return {
    monto: rawMessage.includes('25') ? 25 : rawMessage.includes('12') ? 12 : null,
    moneda: 'EUR' as const,
    categoriaRaw: 'Taxi',
    subcategoriaRaw: null,
    fechaRaw: '2026-09-16',
    medioPago: null,
    confianzaCategoria: 'alta' as const,
    confianzaSubcategoria: 'nula' as const,
  };
}

function semanticDecision(state: string, rawMessage: string) {
  if (state === 'EXPENSE_CORRECTING')
    return rawMessage === 'la primera' ||
      rawMessage === 'usá Comida' ||
      rawMessage === 'usá Alimentos'
      ? {
          action: 'select_option' as const,
          userReference: rawMessage === 'la primera' ? 'la primera' : rawMessage.slice(4),
        }
      : { action: 'request_clarification' as const, reason: 'ambiguous_reference' as const };
  if (
    state === 'EXPENSE_REVIEW' &&
    (rawMessage === 'categoría: Mascotas' ||
      rawMessage === 'subcategoría: Peajes' ||
      rawMessage === 'cambiá la subcategoría a HijaPruebaXYZ')
  )
    return { action: 'correct_expense' as const };
  if (
    ['IDLE', 'EXPENSE_REVIEW'].includes(state) &&
    ['¿Qué hoja estoy usando?', '¿A qué planilla van mis gastos?'].includes(rawMessage)
  )
    return { action: 'get_current_destination' as const };
  if (
    rawMessage === '¿Qué categorías tengo y qué hoja uso?' ||
    rawMessage === 'Sí, guardalo y decime qué hoja uso' ||
    rawMessage === 'No quiero cancelar'
  )
    return { action: 'request_clarification' as const, reason: 'mixed_intents' as const };
  if (
    state === 'EXPENSE_REVIEW' &&
    ['sí', 'si', 'guardalo', 'cancelar', 'mostrame los botones'].includes(rawMessage)
  )
    return {
      action: 'request_review_controls' as const,
      intent:
        rawMessage === 'cancelar'
          ? ('cancel' as const)
          : rawMessage === 'mostrame los botones'
            ? ('show' as const)
            : ('confirm' as const),
    };
  if (state === 'EXPENSE_REVIEW' && rawMessage === 'El importe era 12 euros')
    return { action: 'correct_expense' as const };
  if (
    ['IDLE', 'EXPENSE_REVIEW'].includes(state) &&
    (rawMessage.includes('hoja') || rawMessage.includes('configurar'))
  ) {
    if (rawMessage.startsWith('Sí') || rawMessage.includes(' y '))
      return { action: 'request_clarification' as const, reason: 'mixed_intents' as const };
    return {
      action: 'request_contextual_help' as const,
      topic: rawMessage.includes('hoja')
        ? ('change_sheet' as const)
        : ('settings_overview' as const),
    };
  }
  if (['IDLE', 'EXPENSE_REVIEW'].includes(state) && rawMessage.includes('categorías')) {
    return rawMessage.includes('cambia')
      ? { action: 'request_clarification' as const, reason: 'mixed_intents' as const }
      : { action: 'list_expense_categories' as const };
  }
  if (state === 'EXPENSE_CLARIFYING' && rawMessage === '25') {
    return { action: 'provide_missing_expense_data' as const };
  }
  if (state === 'EXPENSE_REVIEW' && rawMessage.includes('cambia el importe')) {
    return { action: 'correct_expense' as const };
  }
  return { action: 'register_expense' as const };
}

function job(
  harness: ExpenseFlowHarness,
  rawMessage: string,
  externalMessageId: string,
  receivedAt = new Date().toISOString(),
): Job<ProcessMessageJobData> {
  return {
    data: {
      userId: harness.userId,
      rawMessage,
      channel: 'telegram',
      externalId: EXTERNAL_ID,
      externalMessageId,
      receivedAt,
    },
  } as Job<ProcessMessageJobData>;
}

function callbackJob(
  harness: ExpenseFlowHarness,
  binding: ExpenseReviewBinding,
  externalMessageId: string,
  receivedAt: string,
): Job<ProcessMessageJobData> {
  return {
    data: {
      ...job(harness, '', externalMessageId, receivedAt).data,
      callbackData: {
        version: 1,
        action: 'confirm',
        operationId: binding.operationId,
        reviewRevision: binding.revision,
      },
    },
  } as Job<ProcessMessageJobData>;
}

function futureTimestamp(): string {
  return new Date(Date.now() + 1_000).toISOString();
}
