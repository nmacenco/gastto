import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import postgres from 'postgres';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { eq } from 'drizzle-orm';
import * as schema from '../schema';
import { DrizzleSettingsConfigurationActivation } from './DrizzleSettingsConfigurationActivation';
import {
  settingsTargetHash,
  settingsSourceHash,
} from '../../../application/services/settings-interactions';

const describePostgres = process.env.RUN_POSTGRES_INTEGRATION === 'true' ? describe : describe.skip;
const userId = '11111111-1111-4111-8111-111111111111';
const sourceConfigId = '22222222-2222-4222-8222-222222222222';
let container: StartedPostgreSqlContainer;
let client: postgres.Sql;
let db: PostgresJsDatabase<typeof schema>;

beforeAll(async () => {
  container = await new PostgreSqlContainer('postgres:16-alpine').start();
  client = postgres(container.getConnectionUri(), { max: 5 });
  await client`CREATE EXTENSION IF NOT EXISTS pgcrypto`;
  db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: path.resolve(__dirname, '../migrations') });
});

beforeEach(async () => {
  await db.delete(schema.conversationStates);
  await db.delete(schema.spreadsheetConfigs);
  await db.delete(schema.users);
  await db.insert(schema.users).values({ userId, status: 'active' });
  await db.insert(schema.spreadsheetConfigs).values({
    id: sourceConfigId,
    userId,
    provider: 'google',
    fileId: 'old-file',
    fileName: 'Old',
    sheetName: 'Old',
    accessVerifiedAt: new Date(),
    categoriesConfirmedAt: new Date(),
    headerRowIndex: 1,
  });
  await db.insert(schema.conversationStates).values({
    userId,
    currentState: 'SETTINGS_CATEGORIES',
    revision: 3n,
    expiresAt: new Date(Date.now() + 60_000),
    statePayload: {
      flowId: 'flow-1',
      proposalId: 'proposal-1',
      sourceConfigId,
      fileId: 'new-file',
      sheetName: 'New',
      stage: 'payment_methods',
      paymentMethods: ['Visa'],
      mappings: [
        { field: 'monto', columnIndex: 0, columnHeader: 'Amount' },
        { field: 'categoria', columnIndex: 1, columnHeader: 'Category' },
      ],
      categories: [{ name: 'Food', subcategories: ['Restaurant'] }],
    },
  });
});

afterAll(async () => {
  if (client) await client.end();
  if (container) await container.stop();
});

function input() {
  return {
    userId,
    expected: { revision: '3', currentState: 'SETTINGS_CATEGORIES', expiry: 'unexpired' as const },
    candidate: {
      flowId: 'flow-1',
      proposalId: 'proposal-1',
      sourceConfigId,
      provider: 'google' as const,
      fileId: 'new-file',
      fileName: 'New',
      sheetName: 'New',
      headerRowIndex: 1,
      accessVerifiedAt: new Date(),
      mappings: [
        { field: 'monto' as const, columnIndex: 0, columnHeader: 'Amount' },
        { field: 'categoria' as const, columnIndex: 1, columnHeader: 'Category' },
      ],
      categories: [{ name: 'Food', subcategories: ['Restaurant'] }],
      paymentMethods: ['Visa'],
    },
  };
}

describePostgres('Settings configuration activation (PostgreSQL)', () => {
  it('defaults existing-style inserts to active and rejects a second active row', async () => {
    const source = (
      await db
        .select()
        .from(schema.spreadsheetConfigs)
        .where(eq(schema.spreadsheetConfigs.id, sourceConfigId))
    )[0];
    expect(source?.isActive).toBe(true);
    await expect(
      db.insert(schema.spreadsheetConfigs).values({
        userId,
        provider: 'google',
        fileId: 'other',
        fileName: 'Other',
        sheetName: 'Other',
        accessVerifiedAt: new Date(),
      }),
    ).rejects.toThrow();
    await db.insert(schema.spreadsheetConfigs).values({
      userId,
      provider: 'google',
      fileId: 'candidate',
      fileName: 'Candidate',
      sheetName: 'Candidate',
      accessVerifiedAt: new Date(),
      isActive: false,
    });
    expect(
      (
        await db
          .select()
          .from(schema.spreadsheetConfigs)
          .where(eq(schema.spreadsheetConfigs.userId, userId))
      ).filter((row) => row.isActive),
    ).toHaveLength(1);
  });

  it('preserves the previous version and permits only one active row', async () => {
    const activation = new DrizzleSettingsConfigurationActivation(db);
    expect(await activation.execute(input())).toMatchObject({ status: 'activated' });
    const rows = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.userId, userId));
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.id === sourceConfigId)).toMatchObject({
      fileId: 'old-file',
      isActive: false,
    });
    const active = rows.find((row) => row.isActive);
    expect(active).toMatchObject({ fileId: 'new-file', headerRowIndex: 1 });
    expect(
      await db
        .select()
        .from(schema.columnMappings)
        .where(eq(schema.columnMappings.spreadsheetId, active!.id)),
    ).toHaveLength(2);
    const categories = await db
      .select()
      .from(schema.userCategories)
      .where(eq(schema.userCategories.spreadsheetId, active!.id));
    expect(categories).toHaveLength(1);
    expect(
      await db
        .select()
        .from(schema.userSubcategories)
        .where(eq(schema.userSubcategories.categoryId, categories[0]!.id)),
    ).toHaveLength(1);
    expect(
      (
        await db
          .select()
          .from(schema.conversationStates)
          .where(eq(schema.conversationStates.userId, userId))
      )[0]?.currentState,
    ).toBe('IDLE');
  });

  it('rolls back the full transaction on a mapping conflict', async () => {
    const duplicate = input();
    duplicate.candidate.mappings[1]!.columnIndex = 0;
    const [observed] = await db
      .select()
      .from(schema.conversationStates)
      .where(eq(schema.conversationStates.userId, userId));
    await db
      .update(schema.conversationStates)
      .set({
        statePayload: {
          ...(observed?.statePayload as Record<string, unknown>),
          mappings: duplicate.candidate.mappings,
        },
      })
      .where(eq(schema.conversationStates.userId, userId));
    await expect(
      new DrizzleSettingsConfigurationActivation(db).execute(duplicate),
    ).rejects.toThrow();
    const rows = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: sourceConfigId, isActive: true });
    expect(
      (
        await db
          .select()
          .from(schema.conversationStates)
          .where(eq(schema.conversationStates.userId, userId))
      )[0]?.currentState,
    ).toBe('SETTINGS_CATEGORIES');
  });

  it('rejects stale and concurrent activation without creating extra versions', async () => {
    const activation = new DrizzleSettingsConfigurationActivation(db);
    const stale = input();
    stale.expected.revision = '2';
    expect(await activation.execute(stale)).toEqual({ status: 'stale' });
    const outcomes = await Promise.all([activation.execute(input()), activation.execute(input())]);
    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['activated', 'stale']);
    expect(
      await db
        .select()
        .from(schema.spreadsheetConfigs)
        .where(eq(schema.spreadsheetConfigs.userId, userId)),
    ).toHaveLength(2);
  });

  async function presentedSheet() {
    const request = input();
    request.candidate.fileId = 'old-file';
    request.candidate.fileName = 'Old';
    const [row] = await db
      .select()
      .from(schema.conversationStates)
      .where(eq(schema.conversationStates.userId, userId));
    const payload = {
      ...(row!.statePayload as Record<string, unknown>),
      origin: 'sheet',
      settingsInteractionVersion: 1,
      fileId: request.candidate.fileId,
      fileName: request.candidate.fileName,
      headerRowIndex: request.candidate.headerRowIndex,
      accessVerifiedAt: request.candidate.accessVerifiedAt.toISOString(),
    };
    const [source] = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.id, sourceConfigId));
    const reference = 'abcdefghijklmnopqrstuv';
    const presentation = {
      version: 1,
      reference,
      revision: 1,
      screen: 'payment',
      sourceConfigId,
      sourceConfigHash: settingsSourceHash({ ...source!, provider: 'google' }),
      targetHash: settingsTargetHash(payload),
      expiresAt: row!.expiresAt!.toISOString(),
      presentedAt: new Date(Date.now() - 1000).toISOString(),
      actions: ['a', 'b', 'x'],
      options: [],
    };
    await db
      .update(schema.conversationStates)
      .set({ statePayload: { ...payload, settingsPresentation: presentation } })
      .where(eq(schema.conversationStates.userId, userId));
    return {
      ...request,
      authorization: { reference, receivedAt: new Date().toISOString(), sourceMessageId: 'click' },
    };
  }

  async function presentedFile() {
    const request = await presentedSheet();
    const [row] = await db
      .select()
      .from(schema.conversationStates)
      .where(eq(schema.conversationStates.userId, userId));
    const [source] = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.id, sourceConfigId));
    const old = row!.statePayload as Record<string, unknown>;
    const payload = {
      ...old,
      origin: 'file',
      settingsInteractionVersion: 2,
      fileId: 'new-file',
      fileName: 'New',
      settingsFileChange: {
        version: 2,
        kind: 'file-change',
        sourceConfigId,
        sourceConfigHash: settingsSourceHash(source!),
      },
    };
    const previous = old.settingsPresentation as Record<string, unknown>;
    await db
      .update(schema.conversationStates)
      .set({
        statePayload: {
          ...payload,
          settingsPresentation: {
            ...previous,
            version: 2,
            kind: 'file-change',
            targetHash: settingsTargetHash(payload),
          },
        },
      })
      .where(eq(schema.conversationStates.userId, userId));
    return {
      ...request,
      channel: 'telegram' as const,
      candidate: { ...request.candidate, fileId: 'new-file', fileName: 'New' },
    };
  }

  it('activates a different delivered file once, with atomic catalogs and a receipt', async () => {
    const request = await presentedFile();
    const owner = new DrizzleSettingsConfigurationActivation(db, () => Promise.resolve(true));
    const result = await owner.execute(request);
    expect(result).toMatchObject({
      status: 'activated',
      state: {
        currentState: 'IDLE',
        statePayload: { settingsActivationReceipt: { reference: request.authorization.reference } },
      },
    });
    expect(await owner.execute(request)).toEqual({ status: 'stale' });
    const versions = await db.select().from(schema.spreadsheetConfigs);
    expect(versions).toHaveLength(2);
    expect(versions.filter((v) => v.isActive)).toHaveLength(1);
    expect(versions.find((v) => v.isActive)?.fileId).toBe('new-file');
    expect(versions.find((v) => v.id === sourceConfigId)?.fileId).toBe('old-file');
    expect(await db.select().from(schema.columnMappings)).toHaveLength(2);
    expect(await db.select().from(schema.userPaymentMethods)).toHaveLength(1);
  });

  it.each([
    'missing_consent',
    'unseen',
    'wrong_file',
    'forged_name',
    'forged_header',
    'forged_access',
    'wrong_version',
    'wrong_kind',
    'whatsapp',
    'no_channel',
    'source',
    'revision',
    'claim',
    'lease_before_commit',
  ] as const)('rejects file %s without another version or catalogs', async (kind) => {
    const request = await presentedFile();
    const [row] = await db
      .select()
      .from(schema.conversationStates)
      .where(eq(schema.conversationStates.userId, userId));
    const payload = { ...(row!.statePayload as Record<string, unknown>) };
    if (kind === 'wrong_file') request.candidate.fileId = 'evil-file';
    if (kind === 'forged_name') request.candidate.fileName = 'Invented';
    if (kind === 'forged_header') request.candidate.headerRowIndex = 99;
    if (kind === 'forged_access') request.candidate.accessVerifiedAt = new Date('2000-01-01');
    if (kind === 'unseen')
      payload.settingsPresentation = {
        ...(payload.settingsPresentation as object),
        presentedAt: null,
      };
    if (kind === 'wrong_version') payload.settingsInteractionVersion = 999;
    if (kind === 'wrong_kind')
      payload.settingsFileChange = {
        ...(payload.settingsFileChange as object),
        kind: 'sheet-change',
      };
    if (kind === 'claim') payload.executionClaim = { kind: 'saving' };
    if (kind === 'revision') request.expected.revision = '2';
    if (kind === 'source')
      await db
        .update(schema.spreadsheetConfigs)
        .set({ sheetName: 'Changed' })
        .where(eq(schema.spreadsheetConfigs.id, sourceConfigId));
    await db
      .update(schema.conversationStates)
      .set({ statePayload: payload })
      .where(eq(schema.conversationStates.userId, userId));
    let checks = 0;
    const owner = new DrizzleSettingsConfigurationActivation(db, () =>
      Promise.resolve(kind !== 'lease_before_commit' || ++checks < 4),
    );
    const { authorization: _authorization, channel: _channel, ...plain } = request;
    const actual =
      kind === 'missing_consent'
        ? { ...plain, channel: 'telegram' as const }
        : kind === 'no_channel'
          ? { ...plain, authorization: request.authorization }
          : kind === 'whatsapp'
            ? { ...request, channel: 'whatsapp' as const }
            : request;
    expect(await owner.execute(actual)).toEqual({ status: 'stale' });
    expect(await db.select().from(schema.spreadsheetConfigs)).toHaveLength(1);
    expect(await db.select().from(schema.columnMappings)).toHaveLength(0);
    expect(await db.select().from(schema.userCategories)).toHaveLength(0);
    expect((await db.select().from(schema.conversationStates))[0]?.currentState).toBe(
      'SETTINGS_CATEGORIES',
    );
  });

  it.each([undefined, 'telegram', 'whatsapp'] as const)(
    'keeps unmarked sheet activation scoped to trusted WhatsApp context (%s)',
    async (channel) => {
      const request = input();
      request.candidate.fileId = 'old-file';
      const [row] = await db
        .select()
        .from(schema.conversationStates)
        .where(eq(schema.conversationStates.userId, userId));
      await db
        .update(schema.conversationStates)
        .set({
          statePayload: {
            ...(row!.statePayload as Record<string, unknown>),
            origin: 'sheet',
            fileId: 'old-file',
          },
        })
        .where(eq(schema.conversationStates.userId, userId));
      const activation = new DrizzleSettingsConfigurationActivation(db);
      expect(
        await activation.execute({ ...request, ...(channel ? { channel } : {}) }),
      ).toMatchObject({
        status: channel === 'whatsapp' ? 'activated' : 'stale',
      });
      const rows = await db
        .select()
        .from(schema.spreadsheetConfigs)
        .where(eq(schema.spreadsheetConfigs.userId, userId));
      expect(rows).toHaveLength(channel === 'whatsapp' ? 2 : 1);
      expect(rows.filter((r) => r.isActive)).toHaveLength(1);
      const [state] = await db
        .select()
        .from(schema.conversationStates)
        .where(eq(schema.conversationStates.userId, userId));
      expect(state?.currentState).toBe(channel === 'whatsapp' ? 'IDLE' : 'SETTINGS_CATEGORIES');
    },
  );

  it.each(['version', 'presentation', 'both'] as const)(
    'never downgrades persisted %s evidence to the WhatsApp activation contract',
    async (evidence) => {
      const { authorization: _authorization, ...request } = await presentedSheet();
      const [row] = await db
        .select()
        .from(schema.conversationStates)
        .where(eq(schema.conversationStates.userId, userId));
      const payload = { ...(row!.statePayload as Record<string, unknown>) };
      if (evidence === 'version') delete payload.settingsPresentation;
      if (evidence === 'presentation') delete payload.settingsInteractionVersion;
      await db
        .update(schema.conversationStates)
        .set({ statePayload: payload })
        .where(eq(schema.conversationStates.userId, userId));
      expect(
        await new DrizzleSettingsConfigurationActivation(db, () => Promise.resolve(true)).execute({
          ...request,
          channel: 'whatsapp',
        }),
      ).toEqual({ status: 'stale' });
      expect(
        await db
          .select()
          .from(schema.spreadsheetConfigs)
          .where(eq(schema.spreadsheetConfigs.userId, userId)),
      ).toHaveLength(1);
    },
  );

  it('requires delivered final consent in the transaction and stores the committed receipt once', async () => {
    const request = await presentedSheet();
    const activation = new DrizzleSettingsConfigurationActivation(db, () => Promise.resolve(true));
    const result = await activation.execute(request);
    expect(result).toMatchObject({
      status: 'activated',
      state: {
        currentState: 'IDLE',
        statePayload: {
          settingsActivationReceipt: {
            reference: request.authorization.reference,
            flowId: request.candidate.flowId,
          },
        },
      },
    });
    expect(await activation.execute(request)).toEqual({ status: 'stale' });
    const configurations = await db
      .select()
      .from(schema.spreadsheetConfigs)
      .where(eq(schema.spreadsheetConfigs.userId, userId));
    expect(configurations).toHaveLength(2);
    expect(configurations.filter((c) => c.isActive)).toHaveLength(1);
    expect(configurations.find((c) => c.id === sourceConfigId)?.sheetName).toBe('Old');
  });

  it.each([
    'missing',
    'wrong_reference',
    'before_delivery',
    'late',
    'forged_header',
    'forged_file',
    'lost_lease',
    'missing_ownership',
    'changed_source',
    'unpresented',
  ] as const)('rejects %s without changing either configuration or candidate', async (kind) => {
    const request = await presentedSheet();
    if (kind === 'wrong_reference') request.authorization.reference = 'zyxwvutsrqponmlkjihgfe';
    if (kind === 'before_delivery') request.authorization.receivedAt = '2000-01-01T00:00:00Z';
    if (kind === 'late') request.authorization.receivedAt = '2099-01-01T00:00:00Z';
    if (kind === 'forged_header') request.candidate.headerRowIndex = 99;
    if (kind === 'forged_file') request.candidate.fileId = 'foreign-file';
    if (kind === 'changed_source')
      await db
        .update(schema.spreadsheetConfigs)
        .set({ sheetName: 'Changed source' })
        .where(eq(schema.spreadsheetConfigs.id, sourceConfigId));
    if (kind === 'unpresented') {
      const [row] = await db
        .select()
        .from(schema.conversationStates)
        .where(eq(schema.conversationStates.userId, userId));
      const payload = row!.statePayload as Record<string, unknown>;
      await db
        .update(schema.conversationStates)
        .set({
          statePayload: {
            ...payload,
            settingsPresentation: {
              ...(payload.settingsPresentation as Record<string, unknown>),
              presentedAt: null,
            },
          },
        })
        .where(eq(schema.conversationStates.userId, userId));
    }
    const activation =
      kind === 'missing_ownership'
        ? new DrizzleSettingsConfigurationActivation(db)
        : new DrizzleSettingsConfigurationActivation(db, () =>
            Promise.resolve(kind !== 'lost_lease'),
          );
    const { authorization: _authorization, ...without } = request;
    expect(await activation.execute(kind === 'missing' ? without : request)).toEqual({
      status: 'stale',
    });
    expect(await db.select().from(schema.spreadsheetConfigs)).toHaveLength(1);
    const [row] = await db
      .select()
      .from(schema.conversationStates)
      .where(eq(schema.conversationStates.userId, userId));
    expect(row?.currentState).toBe('SETTINGS_CATEGORIES');
    expect(row?.revision).toBe(3n);
  });

  it('rolls back inserted destination and catalogs if ownership is lost before commit', async () => {
    const request = await presentedSheet();
    let checks = 0;
    const activation = new DrizzleSettingsConfigurationActivation(db, () =>
      Promise.resolve(++checks < 4),
    );
    expect(await activation.execute(request)).toEqual({ status: 'stale' });
    expect(checks).toBe(4);
    expect(await db.select().from(schema.spreadsheetConfigs)).toHaveLength(1);
    expect(await db.select().from(schema.userCategories)).toHaveLength(0);
    expect(await db.select().from(schema.columnMappings)).toHaveLength(0);
  });
});
