import { describe, expect, it, vi } from 'vitest';
import {
  buildHelpConversation,
  buildHelpConfig,
} from '../../../__tests__/factories/contextual-help';
import type { IConversationStateRepository } from '../../../domain/ports/repositories';
import type { UserCategory } from '../../../domain/entities/SpreadsheetConfig';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { ListExpenseCategories } from './ListExpenseCategories';
import { GetCurrentSpreadsheetDestination } from '../conversation/GetCurrentSpreadsheetDestination';
import { currentDataQueryCopy } from '../../copies/current-data-queries.copies';
import { normalizeExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';

function queryHarness(review = false) {
  const state = buildHelpConversation(review);
  const config = buildHelpConfig();
  const repository = { findByUserId: vi.fn().mockResolvedValue(state) };
  const configs = { findByUserId: vi.fn().mockResolvedValue(config) };
  const users = { findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: state.userId }) };
  const rows: UserCategory[] = ['Comida', 'Transporte'].map((rawValue, index) => ({
    id: `category-${index}`,
    spreadsheetId: config.id,
    rawValue,
    normalizedValue: rawValue.toLowerCase(),
    isActive: true,
    usageCount: 0,
    createdAt: new Date(),
  }));
  const categories = { findActiveBySpreadsheetId: vi.fn().mockResolvedValue(rows) };
  let owned = true;
  const deps = {
    users,
    configs,
    categories,
    logger: { error: vi.fn() },
    snapshotValidator: new ValidateConversationSnapshot(
      repository as unknown as IConversationStateRepository,
      () => owned,
    ),
  };
  return {
    ...deps,
    state,
    config,
    rows,
    repository,
    loseLease: () => {
      owned = false;
    },
    operation: new ListExpenseCategories(deps),
    input: {
      userId: state.userId,
      externalId: 'query-chat',
      channel: 'telegram' as const,
      expected: {
        revision: state.revision,
        currentState: state.currentState,
        expiry: 'unexpired' as const,
      },
    },
  };
}

describe('Current-data query zero-amount continuation', () => {
  it.each(['categories', 'destination'] as const)(
    'explains the existing written confirmation after a %s query',
    async (query) => {
      const h = queryHarness(true);
      const payload = normalizeExpenseReviewPayload(h.state.statePayload);
      h.state.statePayload = {
        ...payload,
        extracted: { ...payload.extracted, monto: 0 },
        awaitingZeroConfirmation: true,
      };
      const before = structuredClone(h.state);
      const operation =
        query === 'categories' ? h.operation : new GetCurrentSpreadsheetDestination(h);
      const result = await operation.execute(h.input);
      expect(result.code).toBe('available');
      const reply = currentDataQueryCopy(result, h.state);
      expect(reply).toContain('Respondé sí');
      expect(reply).not.toMatch(/controles|botones|tocá/i);
      expect(h.state).toEqual(before);
    },
  );
});

describe('ListExpenseCategories current-data query', () => {
  it('rejects a financial claim before identity/configuration reads', async () => {
    const h = queryHarness(true);
    h.state.statePayload!.executionClaim = {
      claimId: 'claim',
      kind: 'save',
      operationId: 'operation',
      sourceMessageId: null,
      status: 'in_flight',
      target: {},
    };
    expect(await h.operation.execute(h.input)).toEqual({ code: 'stale_context' });
    expect(h.users.findByMessagingIdentity).not.toHaveBeenCalled();
    expect(h.configs.findByUserId).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    'returns active owned labels without changing state (review=%s)',
    async (review) => {
      const h = queryHarness(review);
      h.rows.push(
        { ...h.rows[0]!, id: 'foreign', spreadsheetId: 'other', rawValue: 'Privada' },
        { ...h.rows[0]!, id: 'inactive', isActive: false, rawValue: 'Archivada' },
      );
      const before = structuredClone(h.state);
      expect(await h.operation.execute(h.input)).toEqual({
        code: 'available',
        labels: ['Comida', 'Transporte'],
      });
      expect(h.state).toEqual(before);
      expect(h.users.findByMessagingIdentity).toHaveBeenCalledWith('telegram', 'query-chat');
    },
  );

  it.each(['empty', 'missing_configuration', 'unavailable'] as const)(
    'distinguishes %s',
    async (code) => {
      const h = queryHarness();
      if (code === 'empty') h.categories.findActiveBySpreadsheetId.mockResolvedValue([]);
      if (code === 'missing_configuration') h.configs.findByUserId.mockResolvedValue(null);
      if (code === 'unavailable')
        h.categories.findActiveBySpreadsheetId.mockRejectedValue(new Error('private-detail'));
      expect(await h.operation.execute(h.input)).toEqual({ code });
      expect(JSON.stringify(h.logger.error.mock.calls)).not.toContain('private-detail');
    },
  );

  it.each([
    'identity',
    'foreign_config',
    'unpresented',
    'step',
    'screen',
    'whatsapp',
    'missing_deadline',
  ])('rejects invalid %s before reading categories', async (kind) => {
    const h = queryHarness(kind !== 'screen');
    if (kind === 'identity') h.users.findByMessagingIdentity.mockResolvedValue({ userId: 'other' });
    if (kind === 'foreign_config') h.config.userId = 'other';
    if (kind === 'unpresented') h.state.statePayload!.reviewBinding = null;
    if (kind === 'step') h.state.statePayload!.step = 'unknown';
    if (kind === 'screen') h.state.statePayload = { screen: 'settings' };
    if (kind === 'missing_deadline') h.state.expiresAt = null;
    expect(
      await h.operation.execute({
        ...h.input,
        channel: kind === 'whatsapp' ? 'whatsapp' : 'telegram',
      }),
    ).toEqual({ code: 'invalid_state_context' });
    expect(h.categories.findActiveBySpreadsheetId).not.toHaveBeenCalled();
  });

  it.each(['revision', 'expiry', 'lease', 'file', 'sheet', 'config_id', 'catalog'])(
    'rejects a concurrent %s change',
    async (kind) => {
      const h = queryHarness(true);
      h.categories.findActiveBySpreadsheetId.mockImplementation(() => {
        if (kind === 'revision') h.state.revision = '8';
        if (kind === 'expiry') h.state.expiresAt = new Date(0);
        if (kind === 'lease') h.loseLease();
        if (kind === 'file') h.config.fileName = 'Changed';
        if (kind === 'sheet') h.config.sheetName = 'Changed';
        if (kind === 'config_id') h.config.id = 'replaced';
        if (kind === 'catalog' && h.categories.findActiveBySpreadsheetId.mock.calls.length > 1)
          h.rows[0]!.rawValue = 'Renamed';
        return Promise.resolve(h.rows);
      });
      expect(await h.operation.execute(h.input)).toEqual({ code: 'stale_context' });
    },
  );

  it.each(['awaitingZeroConfirmation', 'pendingHighAmountConfirmation'])(
    'preserves %s',
    async (flag) => {
      const h = queryHarness(true);
      h.state.statePayload![flag] = true;
      const before = structuredClone(h.state);
      expect((await h.operation.execute(h.input)).code).toBe('available');
      expect(h.state).toEqual(before);
    },
  );
});

describe('GetCurrentSpreadsheetDestination', () => {
  it.each([false, true])(
    'returns exact stored names independently of credentials (review=%s)',
    async (review) => {
      const h = queryHarness(review);
      const before = structuredClone(h.state);
      const result = await new GetCurrentSpreadsheetDestination(h).execute(h.input);
      expect(result).toEqual({
        code: 'available',
        provider: 'google',
        fileName: 'Gastos',
        sheetName: 'Noviembre',
      });
      expect(currentDataQueryCopy(result, h.state)).toContain('configuración guardada');
      expect(h.categories.findActiveBySpreadsheetId).not.toHaveBeenCalled();
      expect(h.state).toEqual(before);
    },
  );

  it.each(['fileName', 'sheetName', 'fileId', 'id', 'provider', 'version', 'revision', 'lease'])(
    'rejects a concurrent %s change',
    async (kind) => {
      const h = queryHarness(true);
      h.configs.findByUserId.mockImplementation(() => {
        if (h.configs.findByUserId.mock.calls.length === 3) {
          if (kind === 'version') h.config.updatedAt = new Date(0);
          else if (kind === 'provider') h.config.provider = 'microsoft';
          else if (kind === 'revision') h.state.revision = '8';
          else if (kind === 'lease') h.loseLease();
          else if (
            kind === 'fileName' ||
            kind === 'sheetName' ||
            kind === 'fileId' ||
            kind === 'id'
          )
            h.config[kind] = 'changed';
        }
        return Promise.resolve(h.config);
      });
      expect(await new GetCurrentSpreadsheetDestination(h).execute(h.input)).toEqual({
        code: 'stale_context',
      });
    },
  );

  it.each(['absent', 'inactive', 'incomplete', 'foreign', 'read_failure'])(
    'distinguishes %s configuration without revealing foreign names',
    async (kind) => {
      const h = queryHarness();
      if (kind === 'absent') h.configs.findByUserId.mockResolvedValue(null);
      if (kind === 'inactive') h.config.isActive = false;
      if (kind === 'incomplete') h.config.sheetName = ' ';
      if (kind === 'foreign') h.config.userId = 'other';
      if (kind === 'read_failure')
        h.configs.findByUserId.mockRejectedValue(new Error('private-error'));
      expect(await new GetCurrentSpreadsheetDestination(h).execute(h.input)).toEqual({
        code:
          kind === 'foreign'
            ? 'invalid_state_context'
            : kind === 'read_failure'
              ? 'unavailable'
              : 'missing_configuration',
      });
      expect(JSON.stringify(h.logger.error.mock.calls)).not.toContain('private-error');
    },
  );

  it.each(['awaitingZeroConfirmation', 'pendingHighAmountConfirmation'])(
    'preserves %s without minting controls',
    async (flag) => {
      const h = queryHarness(true);
      h.state.statePayload![flag] = true;
      const before = structuredClone(h.state);
      const result = await new GetCurrentSpreadsheetDestination(h).execute(h.input);
      expect(result.code).toBe('available');
      expect(currentDataQueryCopy(result, h.state)).toContain(
        flag === 'awaitingZeroConfirmation' ? 'importe cero' : 'importe alto',
      );
      expect(h.state).toEqual(before);
    },
  );
});
