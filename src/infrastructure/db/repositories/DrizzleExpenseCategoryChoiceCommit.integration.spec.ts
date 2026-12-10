import { prepareExpenseChoiceSuccessor } from '../../../application/services/prepareExpenseChoiceSuccessor';
import { ResolveExpenseCategoryChoice } from '../../../application/use-cases/expense/ResolveExpenseCategoryChoice';
import { TransitionConversationState } from '../../../application/use-cases/conversation/TransitionConversationState';
import { DrizzleConversationStateRepository } from './DrizzleConversationStateRepository';
import { DrizzleSpreadsheetConfigRepository } from './DrizzleSpreadsheetConfigRepository';
import { expenseChoiceConfigVersion } from '../../../application/services/expense-choice-controls';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '../schema';
import { DrizzleExpenseCategoryChoiceCommit } from './DrizzleExpenseCategoryChoiceCommit';
import type { ExpenseCategoryChoiceState } from '../../../application/use-cases/expense/ExpenseCategoryChoiceState';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { advanceExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';

const describePostgres = process.env.RUN_POSTGRES_INTEGRATION === 'true' ? describe : describe.skip;
const userId = '11111111-1111-4111-8111-111111111111';
const configId = '22222222-2222-4222-8222-222222222222';
const existingId = '33333333-3333-4333-8333-333333333333';
const newId = '44444444-4444-4444-8444-444444444444';
const otherParentId = '66666666-6666-4666-8666-666666666666';
const otherChildId = '77777777-7777-4777-8777-777777777777';
let container: StartedPostgreSqlContainer;
let client: postgres.Sql;
let db: PostgresJsDatabase<typeof schema>;

const original = (): ExpenseReviewPayload => ({
  rawMessage: 'Cafe 12 EUR',
  extracted: {
    monto: 12,
    moneda: 'EUR',
    categoriaRaw: 'Comida',
    subcategoriaRaw: null,
    fechaRaw: null,
    medioPago: null,
    confianzaCategoria: 'alta',
    confianzaSubcategoria: 'nula',
  },
  resolvedDate: '2026-11-23',
  resolvedCategory: 'Comida',
  resolvedCategoryId: existingId,
  categoryStatus: 'confirmed',
  resolvedSubcategory: null,
  resolvedSubcategoryId: null,
  subcategoryStatus: 'none',
  subcategoryEnabled: false,
  reviewBinding: {
    operationId: 'abcdefghijklmnopqrstuv',
    revision: 1,
    presentedAt: '2026-11-23T10:00:00.000Z',
  },
});
const choice = (): ExpenseCategoryChoiceState => ({
  _type: 'ExpenseCategoryChoice',
  kind: 'category',
  parentCategoryId: null,
  parentCategoryName: null,
  subcategoryColumnMapped: false,
  choiceId: '55555555-5555-4555-8555-555555555555',
  stage: 'confirm',
  attemptedName: 'Mascotas',
  suggestedName: null,
  sourceConfigId: configId,
  baseline: {
    categories: [{ id: existingId, name: 'Comida', normalizedName: 'comida', isActive: true }],
    subcategories: [],
  },
  original: original(),
  proposed: { ...original(), extracted: { ...original().extracted, monto: 25 } },
  correctionCycles: 0,
});
const next = (): ExpenseReviewPayload => ({
  ...choice().proposed,
  extracted: { ...choice().proposed.extracted, categoriaRaw: 'Mascotas' },
  resolvedCategory: 'Mascotas',
  resolvedCategoryId: newId,
  categoryStatus: 'confirmed',
  reviewBinding: advanceExpenseReviewBinding(original().reviewBinding),
});
const childChoice = (): ExpenseCategoryChoiceState => ({
  ...choice(),
  kind: 'subcategory',
  parentCategoryId: existingId,
  parentCategoryName: 'Comida',
  attemptedName: 'Peajes',
  proposed: { ...original(), extracted: { ...original().extracted, monto: 25 } },
});
const childNext = (): ExpenseReviewPayload => ({
  ...childChoice().proposed,
  extracted: {
    ...childChoice().proposed.extracted,
    subcategoriaRaw: 'Peajes',
    confianzaSubcategoria: 'alta',
  },
  resolvedSubcategory: 'Peajes',
  resolvedSubcategoryId: newId,
  subcategoryStatus: 'confirmed',
  subcategoryEnabled: true,
  reviewBinding: advanceExpenseReviewBinding(original().reviewBinding),
});
async function storeChildChoice(pending: ExpenseCategoryChoiceState = childChoice()) {
  await db
    .update(schema.conversationStates)
    .set({ statePayload: pending })
    .where(eq(schema.conversationStates.userId, userId));
}
async function commitChild(
  pending: ExpenseCategoryChoiceState = childChoice(),
  reviewed: ExpenseReviewPayload = childNext(),
) {
  return new DrizzleExpenseCategoryChoiceCommit(db).execute({
    userId,
    channel: 'whatsapp',
    expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
    choice: pending,
    selected: { id: newId, name: 'Peajes', add: true },
    next: { kind: 'review' as const, payload: reviewed },
  });
}

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start();
  client = postgres(container.getConnectionUri(), { max: 5 });
  await client`CREATE EXTENSION IF NOT EXISTS pgcrypto`;
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, '../migrations') });
});
beforeEach(async () => {
  await db.delete(schema.conversationStates);
  await db.delete(schema.userCategories);
  await db.delete(schema.spreadsheetConfigs);
  await db.delete(schema.users);
  await db.insert(schema.users).values({ userId, status: 'active' });
  await db.insert(schema.spreadsheetConfigs).values({
    id: configId,
    userId,
    provider: 'google',
    fileId: 'file',
    fileName: 'File',
    sheetName: 'Sheet',
    accessVerifiedAt: new Date(),
    categoriesConfirmedAt: new Date(),
  });
  await db.insert(schema.userCategories).values({
    id: existingId,
    spreadsheetId: configId,
    rawValue: 'Comida',
    normalizedValue: 'comida',
  });
  await db.insert(schema.conversationStates).values({
    userId,
    currentState: 'EXPENSE_CORRECTING',
    revision: 7n,
    expiresAt: new Date(Date.now() + 60_000),
    statePayload: choice(),
  });
});
afterAll(async () => {
  if (client) await client.end();
  if (container) await container.stop();
});

describePostgres('expense category choice commit (PostgreSQL)', () => {
  async function catalogInput(pending = choice()) {
    const adapter = new DrizzleExpenseCategoryChoiceCommit(db);
    const [config] = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.id, configId));
    pending.sourceConfigVersion = expenseChoiceConfigVersion(config!);
    pending.baseline = await adapter.load(configId);
    pending.catalogPresentation = {
      version: 1,
      presentationId: 'abcdefghijklmnopqrstuv',
      revision: 1,
      choiceId: pending.choiceId,
      stage: 'confirm',
      kind: pending.kind,
      attemptedName: pending.attemptedName,
      parentCategoryId: pending.parentCategoryId,
      parentCategoryName: pending.parentCategoryName,
      sourceConfigVersion: pending.sourceConfigVersion,
      baseline: pending.baseline,
      presentedAt: new Date(Date.now() - 1000).toISOString(),
    };
    await storeChildChoice(pending);
    const post = {
      categories: pending.baseline.categories.some((row) => row.id === newId)
        ? pending.baseline.categories.map((row) =>
            row.id === newId ? { ...row, isActive: true } : row,
          )
        : [
            ...pending.baseline.categories,
            {
              id: newId,
              name: pending.attemptedName,
              normalizedName: pending.attemptedName.toLowerCase(),
              isActive: true,
            },
          ],
      subcategories: pending.baseline.subcategories,
    };
    return {
      adapter,
      input: {
        userId,
        channel: 'telegram' as const,
        expected: {
          revision: '7',
          currentState: 'EXPENSE_CORRECTING' as const,
          expiry: 'unexpired' as const,
        },
        choice: pending,
        selected: { id: newId, name: pending.attemptedName, add: true },
        catalogEvidence: {
          kind: 'presented_catalog' as const,
          presentationId: 'abcdefghijklmnopqrstuv',
          receivedAt: new Date().toISOString(),
        },
        next: prepareExpenseChoiceSuccessor(
          pending,
          { id: newId, name: pending.attemptedName },
          post,
          otherParentId,
        ),
      },
    };
  }
  it('requires current Telegram catalog evidence and commits a parent plus child-choice successor once', async () => {
    const pending = choice();
    pending.pendingHierarchy = { version: 1, requestedSubcategory: 'Supermercado' };
    const { adapter, input } = await catalogInput(pending);
    const before = await db.select().from(schema.conversationStates);
    expect(
      await adapter.execute({
        ...input,
        catalogEvidence: { ...input.catalogEvidence, presentationId: 'zyxwvutsrqponmlkjihgfe' },
      }),
    ).toEqual({ status: 'stale' });
    const { catalogEvidence: _evidence, ...withoutEvidence } = input;
    expect(await adapter.execute(withoutEvidence)).toEqual({ status: 'stale' });
    expect(await db.select().from(schema.conversationStates)).toEqual(before);
    const results = await Promise.all([adapter.execute(input), adapter.execute(input)]);
    expect(results.map((result) => result.status).sort()).toEqual(['stale', 'updated']);
    expect(await db.select().from(schema.userCategories)).toHaveLength(2);
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(0);
    expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
    expect((await db.select().from(schema.conversationStates))[0]).toMatchObject({
      currentState: 'EXPENSE_CORRECTING',
      statePayload: {
        kind: 'subcategory',
        attemptedName: 'Supermercado',
        parentCategoryId: newId,
        original: original(),
        correctionCycles: 0,
      },
    });
  });
  it('reactivates a parent with stable identity without reactivating its old children', async () => {
    await db.insert(schema.userCategories).values({
      id: newId,
      spreadsheetId: configId,
      rawValue: 'Mascotas',
      normalizedValue: 'mascotas',
      isActive: false,
    });
    await db.insert(schema.userSubcategories).values({
      id: otherChildId,
      categoryId: newId,
      rawValue: 'Supermercado',
      normalizedValue: 'supermercado',
      isActive: false,
    });
    const pending = choice();
    pending.pendingHierarchy = { version: 1, requestedSubcategory: 'Supermercado' };
    const { adapter, input } = await catalogInput(pending);
    expect(await adapter.execute(input)).toMatchObject({
      status: 'updated',
      state: {
        currentState: 'EXPENSE_CORRECTING',
        statePayload: {
          kind: 'subcategory',
          attemptedName: 'Supermercado',
          parentCategoryId: newId,
        },
      },
    });
    expect(
      (await db.select().from(schema.userCategories)).find((row) => row.id === newId),
    ).toMatchObject({ isActive: true });
    expect((await db.select().from(schema.userSubcategories))[0]).toMatchObject({
      id: otherChildId,
      isActive: false,
    });
    expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
  });

  it('rolls back catalog creation when successor validation or execution ownership fails', async () => {
    const { adapter, input } = await catalogInput();
    const before = await db.select().from(schema.conversationStates);
    if (input.next.kind !== 'review') throw new Error('expected review');
    expect(
      await adapter.execute({
        ...input,
        next: { kind: 'review', payload: { ...input.next.payload, resolvedDate: '2026-01-01' } },
      }),
    ).toEqual({ status: 'conflict' });
    let checks = 0;
    await expect(
      adapter.execute({
        ...input,
        assertExecutionCurrent: () =>
          ++checks > 1 ? Promise.reject(new Error('lease lost')) : Promise.resolve(),
      }),
    ).rejects.toThrow('lease lost');
    expect(await db.select().from(schema.userCategories)).toHaveLength(1);
    expect(await db.select().from(schema.conversationStates)).toEqual(before);
  });
  it.each(['unseen', 'receipt', 'target', 'baseline', 'config'] as const)(
    'rejects %s catalog authority without creating an orphan',
    async (race) => {
      const { adapter, input } = await catalogInput();
      if (race === 'unseen') {
        input.choice.catalogPresentation!.presentedAt = null;
        await storeChildChoice(input.choice);
      }
      if (race === 'receipt')
        input.catalogEvidence.receivedAt = input.choice.catalogPresentation!.presentedAt!;
      if (race === 'target') input.selected.name = 'Otra';
      if (race === 'baseline')
        await db
          .update(schema.userCategories)
          .set({ isActive: false })
          .where(eq(schema.userCategories.id, existingId));
      if (race === 'config')
        await db
          .update(schema.spreadsheetConfigs)
          .set({ sheetName: 'Changed' })
          .where(eq(schema.spreadsheetConfigs.id, configId));
      const before = await db.select().from(schema.conversationStates);
      expect((await adapter.execute(input)).status).not.toBe('updated');
      expect(await db.select().from(schema.userCategories)).toHaveLength(1);
      expect(await db.select().from(schema.conversationStates)).toEqual(before);
    },
  );

  it.each([true, false])(
    'atomically continues the saved child (exact=%s) and rejects a forged successor',
    async (exact) => {
      const { pending } = await presentedChoice();
      pending.pendingHierarchy = { version: 1, requestedSubcategory: 'Supermercado' };
      await db.insert(schema.userSubcategories).values({
        id: otherChildId,
        categoryId: existingId,
        rawValue: exact ? 'Supermercado' : 'Restaurante',
        normalizedValue: exact ? 'supermercado' : 'restaurante',
      });
      const adapter = new DrizzleExpenseCategoryChoiceCommit(db);
      pending.baseline = await adapter.load(configId);
      await storeChildChoice(pending);
      const selected = { id: existingId, name: 'Comida', add: false };
      const successor = prepareExpenseChoiceSuccessor(pending, selected, pending.baseline, newId);
      const args = {
        userId,
        channel: 'telegram' as const,
        expected: {
          revision: '7',
          currentState: 'EXPENSE_CORRECTING' as const,
          expiry: 'unexpired' as const,
        },
        choice: pending,
        selected,
        next: successor,
      };
      const before = await db.select().from(schema.conversationStates);
      const forged =
        successor.kind === 'choice'
          ? { ...successor, payload: { ...successor.payload, attemptedName: 'Inventada' } }
          : { ...successor, payload: { ...successor.payload, resolvedSubcategoryId: newId } };
      expect(await adapter.execute({ ...args, next: forged })).toEqual({ status: 'conflict' });
      expect(await db.select().from(schema.conversationStates)).toEqual(before);
      expect(await adapter.execute(args)).toMatchObject({
        status: 'updated',
        state: {
          currentState: exact ? 'EXPENSE_REVIEW' : 'EXPENSE_CORRECTING',
          revision: '8',
          expiresAt: before[0]!.expiresAt,
        },
      });
      expect(await db.select().from(schema.userSubcategories)).toHaveLength(1);
      expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
    },
  );

  it.each([
    ['subcategory', 'whatsapp'],
    ['category', 'whatsapp'],
  ] as const)(
    'preserves lexical %s selection on %s with configuration-version checks',
    async (kind, channel) => {
      if (kind === 'subcategory')
        await db.insert(schema.userSubcategories).values({
          id: otherChildId,
          categoryId: existingId,
          rawValue: 'Restaurante',
          normalizedValue: 'restaurante',
        });
      const categories = await db.select().from(schema.userCategories);
      const children = await db.select().from(schema.userSubcategories);
      const transitionState = new TransitionConversationState(
        new DrizzleConversationStateRepository(db),
      );
      const flow = new ResolveExpenseCategoryChoice({
        transitionState,
        commit: new DrizzleExpenseCategoryChoiceCommit(db),
        configs: new DrizzleSpreadsheetConfigRepository(db),
      });
      const common = {
        suggestedName: null,
        sourceConfigId: configId,
        candidates: [],
        payload: original(),
        correctionCycles: 0,
      };
      const correction =
        kind === 'subcategory'
          ? {
              ...common,
              status: 'unresolved_subcategory' as const,
              attemptedName: 'Peajes',
              parentCategoryId: existingId,
              parentCategoryName: 'Comida',
              subcategoryColumnMapped: true,
            }
          : { ...common, status: 'unresolved_category' as const, attemptedName: 'Mascotas' };
      const result = await transitionState.runForUser(userId, async () => {
        const started = await flow.start({ userId, original: original(), correction });
        expect(started.status).toBe('choose');
        if (started.status !== 'choose') throw new Error('choice not started');
        expect(started.choice.sourceConfigVersion).toMatch(/^[a-f0-9]{64}$/);
        expect(started.choice.presentation).toBeUndefined();
        return flow.reply({
          userId,
          channel,
          rawMessage: kind === 'subcategory' ? 'elegir Restaurante' : 'elegir Comida',
          receivedAt: new Date(Date.now() + 1000).toISOString(),
        });
      });
      expect(result).toMatchObject({
        status: 'review',
        payload:
          kind === 'subcategory'
            ? { resolvedCategoryId: existingId, resolvedSubcategoryId: otherChildId }
            : { resolvedCategoryId: existingId },
      });
      expect(await db.select().from(schema.userCategories)).toEqual(categories);
      expect(await db.select().from(schema.userSubcategories)).toEqual(children);
      expect(await db.select().from(schema.expenseRecords)).toEqual([]);
    },
  );

  async function presentedChoice() {
    const [config] = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.id, configId));
    const pending: ExpenseCategoryChoiceState = {
      ...choice(),
      stage: 'choose',
      sourceConfigVersion: expenseChoiceConfigVersion(config!),
      presentation: {
        version: 1,
        presentationId: 'abcdefghijklmnopqrstuv',
        revision: 1,
        kind: 'category',
        parentCategoryId: null,
        page: 0,
        pageCount: 1,
        options: [{ position: 1, id: existingId, label: 'Comida' }],
        presentedAt: new Date().toISOString(),
      },
    };
    await storeChildChoice(pending);
    const reviewed = {
      ...pending.proposed,
      correctionCycles: pending.correctionCycles,
      reviewBinding: advanceExpenseReviewBinding(original().reviewBinding),
    };
    const commit = () =>
      new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'telegram',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: pending,
        selected: { id: existingId, name: 'Comida', add: false },
        next: { kind: 'review' as const, payload: reviewed },
      });
    return { pending, commit };
  }

  it('requires a delivered Telegram category presentation independently of configuration-version metadata', async () => {
    const pending: ExpenseCategoryChoiceState = { ...choice(), stage: 'choose' };
    await storeChildChoice(pending);
    const before = await db.select().from(schema.conversationStates);
    expect(
      await new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'telegram',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: pending,
        selected: { id: existingId, name: 'Comida', add: false },
        next: {
          kind: 'review' as const,
          payload: {
            ...original(),
            reviewBinding: advanceExpenseReviewBinding(original().reviewBinding),
          },
        },
      }),
    ).toEqual({ status: 'stale' });
    expect(await db.select().from(schema.conversationStates)).toEqual(before);
    expect(await db.select().from(schema.expenseRecords)).toEqual([]);
  });

  it('still rejects a same-ID configuration change for lexical WhatsApp selection', async () => {
    const { pending } = await presentedChoice();
    const { presentation: _presentation, ...lexical } = pending;
    await storeChildChoice(lexical);
    const before = await db.select().from(schema.conversationStates);
    await db
      .update(schema.spreadsheetConfigs)
      .set({ sheetName: 'Replacement' })
      .where(eq(schema.spreadsheetConfigs.id, configId));
    expect(
      await new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: lexical,
        selected: { id: existingId, name: 'Comida', add: false },
        next: {
          kind: 'review' as const,
          payload: {
            ...original(),
            reviewBinding: advanceExpenseReviewBinding(original().reviewBinding),
          },
        },
      }),
    ).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.conversationStates)).toEqual(before);
  });

  it('selects one presented existing category exactly once without writing the catalog', async () => {
    const { commit } = await presentedChoice();
    const before = await db.select().from(schema.userCategories);
    const outcomes = await Promise.all([commit(), commit()]);
    expect(outcomes.map((result) => result.status).sort()).toEqual(['stale', 'updated']);
    expect(await db.select().from(schema.userCategories)).toEqual(before);
    expect(await db.select().from(schema.expenseRecords)).toEqual([]);
  });

  it('rejects same-ID configuration edits and preserves the presented draft', async () => {
    const { commit } = await presentedChoice();
    const before = await db.select().from(schema.conversationStates);
    await db
      .update(schema.spreadsheetConfigs)
      .set({ sheetName: 'Replacement' })
      .where(eq(schema.spreadsheetConfigs.id, configId));
    expect(await commit()).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.conversationStates)).toEqual(before);
  });

  it('rejects catalog rename after presentation without changing the draft', async () => {
    const { commit } = await presentedChoice();
    const before = await db.select().from(schema.conversationStates);
    await db
      .update(schema.userCategories)
      .set({ rawValue: 'Renamed' })
      .where(eq(schema.userCategories.id, existingId));
    expect(await commit()).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.conversationStates)).toEqual(before);
  });

  it('rejects unpresented selection and live ownership loss before the write', async () => {
    const { pending, commit } = await presentedChoice();
    pending.presentation = { ...pending.presentation!, presentedAt: null };
    await storeChildChoice(pending);
    expect(await commit()).toEqual({ status: 'stale' });
    const before = await db.select().from(schema.conversationStates);
    const fresh = await presentedChoice();
    await expect(
      new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'telegram',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: fresh.pending,
        selected: { id: existingId, name: 'Comida', add: false },
        next: {
          kind: 'review' as const,
          payload: {
            ...fresh.pending.proposed,
            correctionCycles: fresh.pending.correctionCycles,
            reviewBinding: advanceExpenseReviewBinding(original().reviewBinding),
          },
        },
        assertExecutionCurrent: () => Promise.reject(new Error('lease lost')),
      }),
    ).rejects.toThrow('lease lost');
    const [stored] = await db.select().from(schema.conversationStates);
    expect(stored?.revision).toBe(before[0]?.revision);
    expect(stored?.currentState).toBe('EXPENSE_CORRECTING');
  });

  it('adds a child under its active parent and leaves the expense for final confirmation', async () => {
    await storeChildChoice();
    expect(await commitChild()).toMatchObject({
      status: 'updated',
      state: { currentState: 'EXPENSE_REVIEW' },
    });
    expect(await db.select().from(schema.userSubcategories)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: newId,
          categoryId: existingId,
          rawValue: 'Peajes',
          isActive: true,
        }),
      ]),
    );
    expect((await db.select().from(schema.conversationStates))[0]).toMatchObject({
      statePayload: {
        extracted: { monto: 25 },
        resolvedSubcategoryId: newId,
        subcategoryEnabled: true,
      },
    });
    expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
    expect(await commitChild()).toEqual({ status: 'stale' });
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(1);
  });

  async function presentedChildChoice() {
    await db.insert(schema.userCategories).values({
      id: otherParentId,
      spreadsheetId: configId,
      rawValue: 'Viajes',
      normalizedValue: 'viajes',
    });
    await db.insert(schema.userSubcategories).values([
      {
        id: newId,
        categoryId: existingId,
        rawValue: 'Restaurante',
        normalizedValue: 'restaurante',
      },
      {
        id: otherChildId,
        categoryId: otherParentId,
        rawValue: 'Restaurante',
        normalizedValue: 'restaurante',
      },
    ]);
    const adapter = new DrizzleExpenseCategoryChoiceCommit(db);
    const [config] = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.id, configId));
    const pending: ExpenseCategoryChoiceState = {
      ...childChoice(),
      stage: 'choose',
      sourceConfigVersion: expenseChoiceConfigVersion(config!),
      baseline: await adapter.load(configId),
      presentation: {
        version: 1,
        presentationId: 'abcdefghijklmnopqrstuv',
        revision: 1,
        kind: 'subcategory',
        parentCategoryId: existingId,
        page: 0,
        pageCount: 1,
        options: [{ position: 1, id: newId, label: 'Restaurante' }],
        presentedAt: new Date().toISOString(),
      },
    };
    await storeChildChoice(pending);
    const input = {
      userId,
      channel: 'telegram' as const,
      expected: {
        revision: '7',
        currentState: 'EXPENSE_CORRECTING' as const,
        expiry: 'unexpired' as const,
      },
      choice: pending,
      selected: { id: newId, name: 'Restaurante', add: false },
      next: {
        kind: 'review' as const,
        payload: {
          ...childNext(),
          correctionCycles: pending.correctionCycles,
          extracted: { ...childNext().extracted, subcategoriaRaw: 'Restaurante' },
          resolvedSubcategory: 'Restaurante',
        },
      },
    };
    return { pending, input, adapter };
  }

  it('commits only the presented child under its parent once, without changing either catalog', async () => {
    const { input, adapter } = await presentedChildChoice();
    const categories = await db.select().from(schema.userCategories);
    const children = await db.select().from(schema.userSubcategories);
    expect(
      (await Promise.all([adapter.execute(input), adapter.execute(input)]))
        .map((outcome) => outcome.status)
        .sort(),
    ).toEqual(['stale', 'updated']);
    expect(await db.select().from(schema.userCategories)).toEqual(categories);
    expect(await db.select().from(schema.userSubcategories)).toEqual(children);
    expect(await db.select().from(schema.expenseRecords)).toEqual([]);
    expect((await db.select().from(schema.conversationStates))[0]).toMatchObject({
      statePayload: {
        resolvedCategoryId: existingId,
        resolvedSubcategoryId: newId,
        reviewBinding: { revision: 2, presentedAt: null },
      },
    });
  });

  it.each([
    'parent-rename',
    'parent-inactive',
    'child-moved',
    'child-inactive',
    'config',
    'foreign-child',
    'unpresented',
    'lease',
  ] as const)(
    'rejects presented child %s races and preserves the pending expense',
    async (change) => {
      const { pending, input, adapter } = await presentedChildChoice();
      if (change === 'parent-rename')
        await db
          .update(schema.userCategories)
          .set({ rawValue: 'Renamed' })
          .where(eq(schema.userCategories.id, existingId));
      if (change === 'parent-inactive')
        await db
          .update(schema.userCategories)
          .set({ isActive: false })
          .where(eq(schema.userCategories.id, existingId));
      if (change === 'child-moved') {
        await db
          .delete(schema.userSubcategories)
          .where(eq(schema.userSubcategories.id, otherChildId));
        await db
          .update(schema.userSubcategories)
          .set({ categoryId: otherParentId })
          .where(eq(schema.userSubcategories.id, newId));
      }
      if (change === 'child-inactive')
        await db
          .update(schema.userSubcategories)
          .set({ isActive: false })
          .where(eq(schema.userSubcategories.id, newId));
      if (change === 'config')
        await db
          .update(schema.spreadsheetConfigs)
          .set({ sheetName: 'Replacement' })
          .where(eq(schema.spreadsheetConfigs.id, configId));
      if (change === 'foreign-child') input.selected.id = otherChildId;
      if (change === 'unpresented') {
        pending.presentation!.presentedAt = null;
        await storeChildChoice(pending);
      }
      const before = await db.select().from(schema.conversationStates);
      const categories = await db.select().from(schema.userCategories);
      const children = await db.select().from(schema.userSubcategories);
      if (change === 'lease')
        await expect(
          adapter.execute({
            ...input,
            assertExecutionCurrent: () => Promise.reject(new Error('lease lost')),
          }),
        ).rejects.toThrow('lease lost');
      else
        expect((await adapter.execute(input)).status).toBe(
          change === 'unpresented' || change === 'foreign-child' ? 'stale' : 'conflict',
        );
      expect(await db.select().from(schema.conversationStates)).toEqual(before);
      expect(await db.select().from(schema.userCategories)).toEqual(categories);
      expect(await db.select().from(schema.userSubcategories)).toEqual(children);
      expect(await db.select().from(schema.expenseRecords)).toEqual([]);
    },
  );

  it('allows the same child name under another parent but rejects a duplicate under this parent', async () => {
    await db.insert(schema.userCategories).values({
      id: otherParentId,
      spreadsheetId: configId,
      rawValue: 'Viajes',
      normalizedValue: 'viajes',
    });
    await db.insert(schema.userSubcategories).values({
      id: otherChildId,
      categoryId: otherParentId,
      rawValue: 'Peajes',
      normalizedValue: 'peajes',
    });
    const pending = {
      ...childChoice(),
      baseline: await new DrizzleExpenseCategoryChoiceCommit(db).load(configId),
    };
    await storeChildChoice(pending);
    expect(await commitChild(pending)).toMatchObject({ status: 'updated' });
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(2);
    expect(
      (
        await db
          .select()
          .from(schema.userSubcategories)
          .where(eq(schema.userSubcategories.id, newId))
      )[0]?.categoryId,
    ).toBe(existingId);
  });

  it('reactivates an inactive child with its reserved ID', async () => {
    await db.insert(schema.userSubcategories).values({
      id: newId,
      categoryId: existingId,
      rawValue: 'Peajes',
      normalizedValue: 'peajes',
      isActive: false,
    });
    const pending = {
      ...childChoice(),
      baseline: await new DrizzleExpenseCategoryChoiceCommit(db).load(configId),
    };
    await storeChildChoice(pending);
    expect(await commitChild(pending)).toMatchObject({ status: 'updated' });
    expect((await db.select().from(schema.userSubcategories))[0]).toMatchObject({
      id: newId,
      isActive: true,
    });
  });

  it('rejects a changed parent or duplicate child and keeps the pending review untouched', async () => {
    await storeChildChoice();
    await db
      .update(schema.userCategories)
      .set({ rawValue: 'Alimentos' })
      .where(eq(schema.userCategories.id, existingId));
    expect(await commitChild()).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(0);
    await db
      .update(schema.userCategories)
      .set({ rawValue: 'Comida' })
      .where(eq(schema.userCategories.id, existingId));
    await db
      .insert(schema.userSubcategories)
      .values({ id: newId, categoryId: existingId, rawValue: 'Peajes', normalizedValue: 'peajes' });
    expect(await commitChild()).toEqual({ status: 'conflict' });
    expect((await db.select().from(schema.conversationStates))[0]?.currentState).toBe(
      'EXPENSE_CORRECTING',
    );
  });

  it('rejects a parent that was deactivated before child confirmation', async () => {
    await storeChildChoice();
    await db
      .update(schema.userCategories)
      .set({ isActive: false })
      .where(eq(schema.userCategories.id, existingId));
    expect(await commitChild()).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(0);
    expect((await db.select().from(schema.conversationStates))[0]?.currentState).toBe(
      'EXPENSE_CORRECTING',
    );
  });

  it('rejects a parent removed before child confirmation', async () => {
    await storeChildChoice();
    await db.delete(schema.userCategories).where(eq(schema.userCategories.id, existingId));
    expect(await commitChild()).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(0);
    expect((await db.select().from(schema.conversationStates))[0]?.currentState).toBe(
      'EXPENSE_CORRECTING',
    );
  });

  it('rolls back a new child if the next review points at a different parent', async () => {
    await storeChildChoice();
    expect(
      await commitChild(childChoice(), { ...childNext(), resolvedCategoryId: otherParentId }),
    ).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.userSubcategories)).toHaveLength(0);
    expect((await db.select().from(schema.conversationStates))[0]?.currentState).toBe(
      'EXPENSE_CORRECTING',
    );
  });
  it('atomically adds a category and returns the same expense to review', async () => {
    const commit = new DrizzleExpenseCategoryChoiceCommit(db);
    const result = await commit.execute({
      userId,
      channel: 'whatsapp',
      expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
      choice: choice(),
      selected: { id: newId, name: 'Mascotas', add: true },
      next: { kind: 'review' as const, payload: next() },
    });
    expect(result).toMatchObject({
      status: 'updated',
      state: { currentState: 'EXPENSE_REVIEW', revision: '8' },
    });
    expect(await db.select().from(schema.userCategories)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: newId, rawValue: 'Mascotas', isActive: true }),
      ]),
    );
    expect((await db.select().from(schema.conversationStates))[0]).toMatchObject({
      currentState: 'EXPENSE_REVIEW',
      statePayload: { extracted: { monto: 25 }, resolvedCategoryId: newId },
    });
    expect(await db.select().from(schema.expenseRecords)).toHaveLength(0);
    expect(
      await commit.execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: choice(),
        selected: { id: newId, name: 'Mascotas', add: true },
        next: { kind: 'review' as const, payload: next() },
      }),
    ).toEqual({ status: 'stale' });
    expect(
      (await db.select().from(schema.userCategories)).filter(
        (row) => row.normalizedValue === 'mascotas',
      ),
    ).toHaveLength(1);
  });

  it('rejects a catalog conflict without a partial review transition', async () => {
    await db.insert(schema.userCategories).values({
      id: newId,
      spreadsheetId: configId,
      rawValue: 'Mascotas',
      normalizedValue: 'mascotas',
    });
    const result = await new DrizzleExpenseCategoryChoiceCommit(db).execute({
      userId,
      channel: 'whatsapp',
      expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
      choice: choice(),
      selected: { id: newId, name: 'Mascotas', add: true },
      next: { kind: 'review' as const, payload: next() },
    });
    expect(result).toEqual({ status: 'conflict' });
    expect(
      (
        await db
          .select()
          .from(schema.conversationStates)
          .where(eq(schema.conversationStates.userId, userId))
      )[0]?.currentState,
    ).toBe('EXPENSE_CORRECTING');
  });

  it('rejects expired choices without writing to the catalog', async () => {
    await db
      .update(schema.conversationStates)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(schema.conversationStates.userId, userId));
    expect(
      await new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: choice(),
        selected: { id: newId, name: 'Mascotas', add: true },
        next: { kind: 'review' as const, payload: next() },
      }),
    ).toEqual({ status: 'stale' });
    expect(await db.select().from(schema.userCategories)).toHaveLength(1);
  });

  it('reactivates a reserved inactive name with its original ID', async () => {
    await db.insert(schema.userCategories).values({
      id: newId,
      spreadsheetId: configId,
      rawValue: 'Mascotas',
      normalizedValue: 'mascotas',
      isActive: false,
    });
    const pending = {
      ...choice(),
      baseline: {
        ...choice().baseline,
        categories: [
          ...choice().baseline.categories,
          { id: newId, name: 'Mascotas', normalizedName: 'mascotas', isActive: false },
        ],
      },
    };
    await db
      .update(schema.conversationStates)
      .set({ statePayload: pending })
      .where(eq(schema.conversationStates.userId, userId));
    expect(
      await new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: pending,
        selected: { id: newId, name: 'Mascotas', add: true },
        next: { kind: 'review' as const, payload: next() },
      }),
    ).toMatchObject({ status: 'updated' });
    expect(
      (await db.select().from(schema.userCategories).where(eq(schema.userCategories.id, newId)))[0],
    ).toMatchObject({ id: newId, isActive: true });
  });

  it('rolls back a category insert when the next review is invalid', async () => {
    const invalidNext = { ...next(), resolvedCategory: 'Otra' };
    expect(
      await new DrizzleExpenseCategoryChoiceCommit(db).execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: choice(),
        selected: { id: newId, name: 'Mascotas', add: true },
        next: { kind: 'review' as const, payload: invalidNext },
      }),
    ).toEqual({ status: 'conflict' });
    expect(await db.select().from(schema.userCategories)).toHaveLength(1);
    expect((await db.select().from(schema.conversationStates))[0]?.currentState).toBe(
      'EXPENSE_CORRECTING',
    );
  });

  it('rejects a stale choice ID or financial execution claim', async () => {
    const commit = new DrizzleExpenseCategoryChoiceCommit(db);
    expect(
      await commit.execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: { ...choice(), choiceId: 'other-choice' },
        selected: { id: newId, name: 'Mascotas', add: true },
        next: { kind: 'review' as const, payload: next() },
      }),
    ).toEqual({ status: 'stale' });
    await db
      .update(schema.conversationStates)
      .set({ statePayload: { ...choice(), executionClaim: { claimId: 'claim' } } })
      .where(eq(schema.conversationStates.userId, userId));
    expect(
      await commit.execute({
        userId,
        channel: 'whatsapp',
        expected: { revision: '7', currentState: 'EXPENSE_CORRECTING', expiry: 'unexpired' },
        choice: choice(),
        selected: { id: newId, name: 'Mascotas', add: true },
        next: { kind: 'review' as const, payload: next() },
      }),
    ).toEqual({ status: 'stale' });
    expect(await db.select().from(schema.userCategories)).toHaveLength(1);
  });
});
