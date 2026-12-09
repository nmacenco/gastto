import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UndoLastExpenseUseCase } from './UndoLastExpense';
import type {
  IExpenseRecordRepository,
  ISpreadsheetConfigRepository,
} from '../../../domain/ports/repositories';
import { SpreadsheetError } from '../../../domain/errors/SpreadsheetError';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import {
  AccountDeletionInProgressError,
  type AccountExternalWorkFence,
} from '../../ports/AccountExternalWorkFence';

const findLatest = vi.fn();
const softDeleteWithAudit = vi.fn();
const findConfig = vi.fn();
const logCreate = vi.fn();
const getValidAccessToken = vi.fn();
const forceRefreshAccessToken = vi.fn();
const deleteRow = vi.fn();
const createPort = vi.fn();
const transition = vi.fn();
const finalizeClaim = vi.fn();
const currentState = vi.fn();

function buildUseCase(externalWorkFence?: AccountExternalWorkFence) {
  return new UndoLastExpenseUseCase(
    { create: createPort },
    { findLatestByUserId: findLatest, softDeleteWithAudit } as unknown as IExpenseRecordRepository,
    { findById: findConfig } as unknown as ISpreadsheetConfigRepository,
    { create: logCreate },
    { getValidAccessToken, forceRefreshAccessToken },
    {
      execute: transition,
      currentState,
      assertCanStartFinancialEffect: vi.fn(),
      finalizeClaim,
    } as unknown as TransitionConversationState,
    { error: vi.fn() } as never,
    externalWorkFence,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getValidAccessToken.mockResolvedValue({
    accessToken: 'access-token',
    expiresAt: new Date(Date.now() + 60_000),
    refreshed: false,
  });
  forceRefreshAccessToken.mockResolvedValue({
    accessToken: 'refreshed-access-token',
    expiresAt: new Date(Date.now() + 60_000),
    refreshed: true,
  });
  findLatest.mockResolvedValue({
    id: 'expense-1',
    spreadsheetId: 'historical-config-1',
    concepto: 'Café',
    monto: 4.5,
    moneda: 'EUR',
    categoria: 'Comida original',
    categoryId: 'category-food',
    subcategoryId: 'subcategory-cafe',
    subcategoria: 'Cafetería original',
    sheetName: 'Gastos',
    rowIndex: 8,
    savedAt: new Date('2026-08-02T10:00:00Z'),
  });
  findConfig.mockResolvedValue({ provider: 'google', fileId: 'file-1' });
  createPort.mockReturnValue({ deleteRow });
  deleteRow.mockResolvedValue(undefined);
  softDeleteWithAudit.mockResolvedValue(undefined);
  transition.mockResolvedValue({ status: 'updated' });
  finalizeClaim.mockResolvedValue({ status: 'updated' });
  currentState.mockReturnValue({ currentState: 'IDLE', statePayload: null, expiresAt: null });
});

describe('UndoLastExpenseUseCase', () => {
  it('does not delete a sheet row when account deletion has fenced the undo', async () => {
    const run = vi.fn(() => Promise.reject(new AccountDeletionInProgressError()));
    await expect(
      buildUseCase({ run }).execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).rejects.toBeInstanceOf(AccountDeletionInProgressError);
    expect(run).toHaveBeenCalledOnce();
    expect(deleteRow).not.toHaveBeenCalled();
    expect(softDeleteWithAudit).not.toHaveBeenCalled();
  });
  it('uses the historical configuration ID even when the active destination differs', async () => {
    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toMatchObject({ status: 'deleted' });
    expect(findConfig).toHaveBeenCalledWith('historical-config-1');
    expect(deleteRow).toHaveBeenCalledWith('file-1', 'Gastos', 8);
  });

  it('rejects an expired delayed confirmation before claiming or deleting', async () => {
    currentState.mockReturnValue({
      currentState: 'EXPENSE_UNDO_CONFIRMING',
      statePayload: {
        pendingExpenseId: 'expense-1',
        actionBinding: {
          operationId: 'abcdefghijklmnopqrstuv',
          revision: 1,
          presentedAt: '2026-09-12T10:00:00.000Z',
        },
      },
      expiresAt: new Date(Date.now() - 1),
    });

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'confirm',
        pendingExpenseId: 'expense-1',
        authorization: {
          kind: 'text',
          receivedAt: '2026-09-13T10:00:00.000Z',
          sourceMessageId: 'message-1',
        },
      }),
    ).resolves.toEqual({ status: 'expired' });
    expect(transition).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
  });

  it('rejects a replaced latest record after consuming delayed authorization', async () => {
    currentState.mockReturnValue({
      currentState: 'EXPENSE_UNDO_CONFIRMING',
      statePayload: {
        pendingExpenseId: 'expense-1',
        actionBinding: {
          operationId: 'abcdefghijklmnopqrstuv',
          revision: 1,
          presentedAt: '2026-09-12T10:00:00.000Z',
        },
      },
      expiresAt: new Date(Date.now() + 60_000),
    });
    findLatest
      .mockResolvedValueOnce({
        id: 'expense-1',
        concepto: 'Café',
        monto: 4.5,
        moneda: 'EUR',
        sheetName: 'Gastos',
        rowIndex: 8,
        savedAt: new Date('2026-08-02T10:00:00Z'),
      })
      .mockResolvedValueOnce({
        id: 'expense-2',
        concepto: 'Taxi',
        monto: 12,
        moneda: 'EUR',
        sheetName: 'Gastos',
        rowIndex: 9,
        savedAt: new Date('2026-09-13T10:00:00Z'),
      });

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'confirm',
        pendingExpenseId: 'expense-1',
        authorization: {
          kind: 'text',
          receivedAt: '2026-09-13T10:00:00.000Z',
          sourceMessageId: 'message-1',
        },
      }),
    ).resolves.toEqual({ status: 'not_found' });
    expect(deleteRow).not.toHaveBeenCalled();
    expect(softDeleteWithAudit).not.toHaveBeenCalled();
    expect(finalizeClaim).toHaveBeenCalledWith(expect.objectContaining({ payload: null }));
  });

  it.each([
    ['renamed vocabulary', 'category-food', 'subcategory-cafe'],
    ['moved subcategory', 'category-food', 'subcategory-cafe'],
    ['soft-disabled vocabulary', 'category-food', 'subcategory-cafe'],
    ['hard-deleted vocabulary', null, null],
  ])(
    'targets the saved sheet row after %s regardless of nullable hierarchy references',
    async (_scenario, categoryId, subcategoryId) => {
      findLatest.mockResolvedValue({
        id: 'expense-1',
        concepto: 'Café',
        monto: 4.5,
        moneda: 'EUR',
        categoria: 'Comida original',
        categoryId,
        subcategoryId,
        subcategoria: 'Cafetería original',
        sheetName: 'Gastos históricos',
        rowIndex: 27,
        savedAt: new Date('2026-08-02T10:00:00Z'),
      });

      await expect(
        buildUseCase().execute({
          userId: 'user-1',
          action: 'request',
          provenance: 'deterministic_command',
          immediateExpenseId: 'expense-1',
        }),
      ).resolves.toMatchObject({ status: 'deleted' });

      expect(findLatest).toHaveBeenCalledWith('user-1');
      expect(deleteRow).toHaveBeenCalledWith('file-1', 'Gastos históricos', 27);
      expect(softDeleteWithAudit).toHaveBeenCalledWith(
        'expense-1',
        'user-1',
        expect.objectContaining({ sheet: 'Gastos históricos', row: 27 }),
      );
    },
  );

  it('deletes externally before atomically soft-deleting and auditing locally', async () => {
    const result = await buildUseCase().execute({
      userId: 'user-1',
      action: 'request',
      provenance: 'deterministic_command',
      immediateExpenseId: 'expense-1',
    });

    expect(result).toMatchObject({
      status: 'deleted',
      expense: { id: 'expense-1', concepto: 'Café' },
    });
    expect(deleteRow).toHaveBeenCalledWith('file-1', 'Gastos', 8);
    expect(softDeleteWithAudit).toHaveBeenCalledWith(
      'expense-1',
      'user-1',
      expect.objectContaining({ row: 8 }),
    );
    expect(deleteRow.mock.invocationCallOrder[0]!).toBeLessThan(
      softDeleteWithAudit.mock.invocationCallOrder[0]!,
    );
  });

  it('does not mutate local state or emit a deletion audit when Sheets rejects the deletion', async () => {
    deleteRow.mockRejectedValue(
      new SpreadsheetError('Google Sheets API error during row deletion: HTTP 403', {
        code: 'AUTH_ERROR',
      }),
    );

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toEqual({ status: 'deletion_failed', errorType: 'AUTH_ERROR' });

    expect(softDeleteWithAudit).not.toHaveBeenCalled();
    expect(logCreate).toHaveBeenCalledWith(
      'user-1',
      'EXPENSE_SAVE_FAILED',
      { phase: 'undo' },
      'AUTH_ERROR',
    );
    expect(finalizeClaim).toHaveBeenLastCalledWith(expect.objectContaining({ payload: null }));
  });

  it('retains an unresolved claim when row deletion may have reached Sheets', async () => {
    deleteRow.mockRejectedValue(
      new SpreadsheetError('Connection closed after deletion request', {
        code: 'NETWORK_ERROR',
        retryable: true,
        outcomeUnknown: true,
      }),
    );

    await buildUseCase().execute({
      userId: 'user-1',
      action: 'request',
      provenance: 'deterministic_command',
      immediateExpenseId: 'expense-1',
    });

    expect(softDeleteWithAudit).not.toHaveBeenCalled();
    expect(JSON.stringify(finalizeClaim.mock.lastCall?.[0])).toContain(
      '"status":"outcome_unknown"',
    );
  });

  it('retains an unresolved claim when local finalization fails after remote deletion', async () => {
    softDeleteWithAudit.mockRejectedValue(new Error('database unavailable'));

    await buildUseCase().execute({
      userId: 'user-1',
      action: 'request',
      provenance: 'deterministic_command',
      immediateExpenseId: 'expense-1',
    });

    expect(deleteRow).toHaveBeenCalledOnce();
    expect(JSON.stringify(finalizeClaim.mock.lastCall?.[0])).toContain(
      '"status":"outcome_unknown"',
    );
  });

  it('retains an unknown outcome for an unexpected error after invoking deletion', async () => {
    deleteRow.mockRejectedValue(new Error('socket closed'));

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toEqual({ status: 'outcome_unknown', errorType: 'NETWORK_ERROR' });

    expect(softDeleteWithAudit).not.toHaveBeenCalled();
    expect(logCreate).toHaveBeenCalledWith(
      'user-1',
      'EXPENSE_SAVE_FAILED',
      { phase: 'undo' },
      'NETWORK_ERROR',
    );
  });

  it('returns a structure error without external or local deletion when configuration is missing', async () => {
    findConfig.mockResolvedValue(null);

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toEqual({ status: 'deletion_failed', errorType: 'STRUCTURE_ERROR' });

    expect(createPort).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
    expect(softDeleteWithAudit).not.toHaveBeenCalled();
    expect(logCreate).not.toHaveBeenCalled();
  });

  it('returns confirmation_required without creating a spreadsheet port when immediate undo is unavailable', async () => {
    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
      }),
    ).resolves.toMatchObject({ status: 'confirmation_required', expense: { id: 'expense-1' } });
    expect(createPort).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
    expect(softDeleteWithAudit).not.toHaveBeenCalled();
  });

  it('requires confirmation without side effects when the immediate expense ID is stale', async () => {
    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'already-deleted-expense',
      }),
    ).resolves.toMatchObject({ status: 'confirmation_required', expense: { id: 'expense-1' } });

    expect(createPort).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
    expect(softDeleteWithAudit).not.toHaveBeenCalled();
    expect(logCreate).not.toHaveBeenCalled();
  });

  it('deletes once with a proactively refreshed expired token', async () => {
    getValidAccessToken.mockResolvedValue({
      accessToken: 'refreshed-access-token',
      expiresAt: new Date(Date.now() + 60_000),
      refreshed: true,
    });

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toMatchObject({ status: 'deleted' });

    expect(createPort).toHaveBeenCalledWith('refreshed-access-token');
    expect(deleteRow).toHaveBeenCalledTimes(1);
    expect(forceRefreshAccessToken).not.toHaveBeenCalled();
  });

  it('forces one refresh and retries deletion at most once after AUTH_ERROR', async () => {
    deleteRow
      .mockRejectedValueOnce(new SpreadsheetError('expired', { code: 'AUTH_ERROR' }))
      .mockResolvedValueOnce(undefined);

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'deterministic_command',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toMatchObject({ status: 'deleted' });

    expect(forceRefreshAccessToken).toHaveBeenCalledTimes(1);
    expect(createPort).toHaveBeenNthCalledWith(1, 'access-token');
    expect(createPort).toHaveBeenNthCalledWith(2, 'refreshed-access-token');
    expect(deleteRow).toHaveBeenCalledTimes(2);
    expect(softDeleteWithAudit).toHaveBeenCalledTimes(1);
  });

  it('requires confirmation for semantic requests even when immediate eligibility is known', async () => {
    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'semantic_request',
      }),
    ).resolves.toMatchObject({ status: 'confirmation_required', expense: { id: 'expense-1' } });

    expect(transition).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
    expect(softDeleteWithAudit).not.toHaveBeenCalled();
  });
});

describe('UndoLastExpenseUseCase typed controls', () => {
  const presentedBinding = {
    operationId: 'abcdefghijklmnopqrstuv',
    revision: 2,
    presentedAt: '2026-09-12T10:00:00.000Z',
  };

  function presentedState(
    binding: {
      operationId: string;
      revision: number;
      presentedAt: string | null;
    } = presentedBinding,
  ) {
    currentState.mockReturnValue({
      currentState: 'EXPENSE_UNDO_CONFIRMING',
      statePayload: { pendingExpenseId: 'expense-1', actionBinding: binding },
      expiresAt: new Date(Date.now() + 60_000),
    });
  }

  it('deletes after a control names the exact presented binding', async () => {
    presentedState();

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'confirm',
        pendingExpenseId: 'expense-1',
        authorization: {
          kind: 'control',
          operationId: presentedBinding.operationId,
          revision: presentedBinding.revision,
          receivedAt: '2026-09-12T10:00:01.000Z',
          sourceMessageId: 'callback-1',
        },
      }),
    ).resolves.toMatchObject({ status: 'deleted' });
    expect(deleteRow).toHaveBeenCalledOnce();
  });

  it('rejects a control from a superseded revision before claiming or deleting', async () => {
    presentedState();

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'confirm',
        pendingExpenseId: 'expense-1',
        authorization: {
          kind: 'control',
          operationId: presentedBinding.operationId,
          revision: presentedBinding.revision - 1,
          receivedAt: '2026-09-12T10:00:01.000Z',
          sourceMessageId: 'callback-1',
        },
      }),
    ).resolves.toEqual({ status: 'stale' });
    expect(transition).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
  });

  it('rejects a control whose binding was never presented', async () => {
    presentedState({ ...presentedBinding, presentedAt: null });

    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'confirm',
        pendingExpenseId: 'expense-1',
        authorization: {
          kind: 'control',
          operationId: presentedBinding.operationId,
          revision: presentedBinding.revision,
          receivedAt: '2026-09-12T10:00:01.000Z',
          sourceMessageId: 'callback-1',
        },
      }),
    ).resolves.toEqual({ status: 'unbound' });
    expect(deleteRow).not.toHaveBeenCalled();
  });

  it('deletes the latest expense for a typed immediate grant that names it', async () => {
    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'typed_control',
        immediateExpenseId: 'expense-1',
      }),
    ).resolves.toMatchObject({ status: 'deleted' });
    expect(deleteRow).toHaveBeenCalledOnce();
  });

  it('never deletes through a typed immediate grant that no longer names the latest expense', async () => {
    await expect(
      buildUseCase().execute({
        userId: 'user-1',
        action: 'request',
        provenance: 'typed_control',
        immediateExpenseId: 'expense-older',
      }),
    ).resolves.toMatchObject({ status: 'confirmation_required' });
    expect(transition).not.toHaveBeenCalled();
    expect(deleteRow).not.toHaveBeenCalled();
  });
});
