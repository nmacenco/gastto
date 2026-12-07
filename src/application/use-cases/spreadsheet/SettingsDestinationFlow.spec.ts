import type { SettingsConfigurationActivation } from '../../ports/SettingsConfigurationActivation';
import { settingsFixture } from './settings-test-fixture';
import { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { currentSettingsPresentation } from '../../services/settings-interactions';
import { DispatchSettingsInteraction } from './DispatchSettingsInteraction';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationState, FsmState } from '../../../domain/entities/ConversationState';
import type { SpreadsheetConfig } from '../../../domain/entities/SpreadsheetConfig';
import {
  SettingsDestinationFlow,
  parseGoogleSpreadsheetLink,
  type SettingsDestinationFlowDeps,
} from './SettingsDestinationFlow';

const config: SpreadsheetConfig = {
  id: 'config-old',
  userId: 'user-1',
  provider: 'google',
  fileId: 'file-old',
  fileName: 'Expenses',
  sheetName: 'Old',
  isActive: true,
  headerRowIndex: 1,
  accessVerifiedAt: new Date(),
  categoriesConfirmedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
};
const sheets = [
  { name: 'Old', index: 0 },
  { name: 'New', index: 1 },
];
const preview = {
  provider: 'google',
  fileId: 'file-old',
  sheetName: 'New',
  rows: [
    { index: 1, values: ['Amount', 'Category'] },
    { index: 2, values: [5, 'Food'] },
  ],
};
const payload = {
  flowId: 'flow-1',
  sourceConfigId: 'config-old',
  fileId: 'file-old',
  fileName: 'Expenses',
  sheetName: 'New',
  proposalId: 'proposal-1',
  sheets,
  preview: preview.rows,
  accessVerifiedAt: new Date().toISOString(),
};
const filePayload = {
  flowId: 'flow-file',
  sourceConfigId: 'config-old',
  origin: 'file',
  fileId: 'file-old',
  fileName: 'Expenses',
  files: [
    { id: 'file-new', name: 'New Expenses' },
    { id: 'file-other', name: 'Other Expenses' },
  ],
};

function state(
  currentState: FsmState,
  statePayload: Record<string, unknown> | null,
): ConversationState {
  return {
    userId: 'user-1',
    revision: '3',
    currentState,
    statePayload,
    enteredAt: new Date(),
    updatedAt: new Date(),
    expiresAt: new Date(Date.now() + 60_000),
  };
}

function setup() {
  const transition = vi.fn().mockResolvedValue({ status: 'updated' });
  const sendMessage = vi
    .fn<SettingsDestinationFlowDeps['messaging']['sendMessage']>()
    .mockResolvedValue({ status: 'success' });
  const findByUserId = vi.fn().mockResolvedValue(config);
  const findBySpreadsheetId = vi.fn().mockResolvedValue([
    { GasttoField: 'monto', columnIndex: 0, columnHeader: 'Amount' },
    { GasttoField: 'categoria', columnIndex: 1, columnHeader: 'Category' },
  ]);
  const validateSpreadsheetAccess = vi.fn().mockResolvedValue({ kind: 'success', preview });
  const infer = vi.fn().mockResolvedValue({
    mappings: [
      { gasttoField: 'monto', columnIndex: 0, columnHeader: 'Amount', confidence: 'alta' },
      { gasttoField: 'categoria', columnIndex: 1, columnHeader: 'Category', confidence: 'alta' },
    ],
    noHeaderFound: false,
    unmappedFields: [],
  });
  const activate = vi.fn<SettingsConfigurationActivation['execute']>().mockResolvedValue({
    status: 'activated',
    configurationId: 'new-config',
    state: state('IDLE', null),
  });
  const listRecentSpreadsheets = vi.fn().mockResolvedValue([
    { id: 'file-new', name: 'New Expenses' },
    { id: 'file-other', name: 'Other Expenses' },
  ]);
  const searchSpreadsheets = vi.fn().mockResolvedValue([{ id: 'file-searched', name: 'Searched' }]);
  const validateFileAccess = vi.fn().mockResolvedValue({ kind: 'accessible' });
  const listSheets = vi.fn().mockResolvedValue(sheets);
  const getValidAccessToken = vi.fn().mockResolvedValue({ accessToken: 'token' });
  const detectPaymentMethods = vi.fn().mockResolvedValue({ names: ['Visa'], columnMapped: true });
  const deps = {
    configRepository: { findByUserId },
    cloudStorage: { listRecentSpreadsheets, searchSpreadsheets, validateFileAccess },
    mappingRepository: { findBySpreadsheetId },
    spreadsheetPortFactory: { create: () => ({ listSheets }) },
    accessPortFactory: { create: () => ({ validateSpreadsheetAccess }) },
    headerDetector: { detectHeaderRow: vi.fn().mockResolvedValue(1) },
    columnInference: { infer },
    categoryReaderFactory: {
      create: () => ({ readCategories: vi.fn().mockResolvedValue(['Food']) }),
    },
    categoryHierarchyReaderFactory: { create: () => ({ readHierarchy: vi.fn() }) },
    tokenService: { getValidAccessToken },
    detectPaymentMethods: { execute: detectPaymentMethods },
    activation: { execute: activate },
    transitionState: {
      execute: transition,
      precondition: (observed: ConversationState) => ({
        revision: observed.revision,
        currentState: observed.currentState,
        expiry: 'unexpired',
      }),
    },
    messaging: { sendMessage },
  } as unknown as SettingsDestinationFlowDeps;
  return {
    deps,
    flow: new SettingsDestinationFlow(deps),
    transition,
    sendMessage,
    findByUserId,
    findBySpreadsheetId,
    validateSpreadsheetAccess,
    infer,
    activate,
    listRecentSpreadsheets,
    searchSpreadsheets,
    validateFileAccess,
    listSheets,
    tokenService: { getValidAccessToken },
    detectPaymentMethods,
  };
}

describe('parseGoogleSpreadsheetLink', () => {
  it('accepts supported Google spreadsheet links and rejects other hosts', () => {
    expect(parseGoogleSpreadsheetLink('https://docs.google.com/spreadsheets/d/abc_123/edit')).toBe(
      'abc_123',
    );
    expect(parseGoogleSpreadsheetLink('https://drive.google.com/file/d/xyz-7/view')).toBe('xyz-7');
    expect(parseGoogleSpreadsheetLink('https://drive.google.com/open?id=xyz-7')).toBe('xyz-7');
    expect(parseGoogleSpreadsheetLink('https://drive.google.com/other?id=xyz-7')).toBeNull();
    expect(parseGoogleSpreadsheetLink('https://evil.example/spreadsheets/d/abc_123')).toBeNull();
    expect(
      parseGoogleSpreadsheetLink('http://docs.google.com/spreadsheets/d/abc_123/edit'),
    ).toBeNull();
  });
});

describe('SettingsDestinationFlow', () => {
  it.each([
    { channel: undefined, evidence: {} },
    { channel: 'telegram', evidence: {} },
    { channel: 'whatsapp', evidence: { settingsInteractionVersion: 1 } },
    { channel: 'whatsapp', evidence: { settingsPresentation: null } },
  ] as const)(
    'rejects legacy selection without trusted unmarked WhatsApp context: %j',
    async ({ channel, evidence }) => {
      const t = setup();
      const f = settingsFixture({
        currentState: 'SETTINGS_SHEET',
        statePayload: { ...payload, origin: 'sheet', ...evidence },
        expiresAt: new Date(Date.now() + 60_000),
      });
      const flow = new SettingsDestinationFlow({ ...t.deps, transitionState: f.transition });
      const before = structuredClone(f.state());
      await f.run(() => flow.reply(f.state(), '2', 'chat', channel));
      expect(f.state()).toEqual(before);
      expect(t.validateSpreadsheetAccess).not.toHaveBeenCalled();
      expect(t.activate).not.toHaveBeenCalled();
      expect(t.sendMessage).toHaveBeenCalledWith('chat', expect.stringContaining('/ajustes'));
    },
  );

  it.each([undefined, 'telegram', 'whatsapp'] as const)(
    'marks a new sheet flow when the root already requires controls (%s)',
    async (channel) => {
      const t = setup();
      const f = settingsFixture({
        currentState: 'SETTINGS_MENU',
        statePayload: { settingsInteractionVersion: 1 },
        expiresAt: new Date(Date.now() + 60_000),
      });
      const flow = new SettingsDestinationFlow({
        ...t.deps,
        configRepository: { ...t.deps.configRepository, findByUserId: f.findConfig },
        transitionState: f.transition,
      });
      await f.run(() => flow.startSheet(f.state(), 'chat', channel));
      expect(f.state().currentState).toBe('SETTINGS_SHEET');
      expect(f.state().statePayload?.settingsInteractionVersion).toBe(1);
      expect(t.sendMessage).not.toHaveBeenCalled();
      const before = structuredClone(f.state());
      await f.run(() => flow.reply(f.state(), '2', 'chat', 'whatsapp'));
      expect(f.state()).toEqual(before);
    },
  );

  it.each(['queued', 'new'] as const)(
    'preserves the complete legacy WhatsApp sheet flow for a %s candidate',
    async (kind) => {
      const t = setup();
      const f = settingsFixture({
        currentState: kind === 'queued' ? 'SETTINGS_SHEET' : 'SETTINGS_MENU',
        statePayload:
          kind === 'queued'
            ? { ...payload, origin: 'sheet', sourceConfigId: 'config', fileId: 'file' }
            : null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      const flow = new SettingsDestinationFlow({
        ...t.deps,
        configRepository: { ...t.deps.configRepository, findByUserId: f.findConfig },
        transitionState: f.transition,
      });
      if (kind === 'new') await f.run(() => flow.startSheet(f.state(), 'chat', 'whatsapp'));
      expect(f.state().statePayload?.origin).toBe('sheet');
      for (const [reply, nextState, stage] of [
        ['2', 'SETTINGS_MAPPING', 'same-columns'],
        ['sí', 'SETTINGS_MAPPING', 'review'],
        ['confirmar', 'SETTINGS_CATEGORIES', undefined],
        ['confirmar', 'SETTINGS_CATEGORIES', 'payment_methods'],
      ] as const) {
        await f.run(() => flow.reply(f.state(), reply, 'chat', 'whatsapp'));
        expect(f.state().currentState).toBe(nextState);
        expect(f.state().statePayload?.step === 'same-columns').toBe(stage === 'same-columns');
        if (stage === 'payment_methods') expect(f.state().statePayload?.stage).toBe(stage);
        expect(t.activate).not.toHaveBeenCalled();
      }
      expect(t.sendMessage).toHaveBeenCalledWith('chat', expect.stringContaining('sí o no'));
      expect(t.sendMessage).toHaveBeenCalledWith('chat', expect.stringContaining('confirmar'));
      expect(t.sendMessage.mock.calls.some(([, text]) => text.includes('/ajustes'))).toBe(false);
      await f.run(() => flow.reply(f.state(), 'confirmar', 'chat', 'whatsapp'));
      expect(t.activate).toHaveBeenCalledOnce();
      expect(t.activate.mock.calls[0]?.[0]).toMatchObject({
        channel: 'whatsapp',
        candidate: { sheetName: 'New' },
      });
    },
  );

  it('lists recent files in a guarded settings candidate', async () => {
    const t = setup();
    await t.flow.startFile(state('SETTINGS_MENU', { flowId: 'menu' }), 'chat-1');
    expect(t.listRecentSpreadsheets).toHaveBeenCalledWith('token', 'google');
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      targetState: string;
      payload: Record<string, unknown>;
    };
    expect(write.targetState).toBe('SETTINGS_FILE');
    expect(write.payload).toMatchObject({ sourceConfigId: config.id, origin: 'file' });
    expect(t.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('New Expenses'));
  });

  it('uses the candidate credential and keeps its request ID through file selection', async () => {
    const t = setup();
    const getCandidate = vi.fn().mockResolvedValue('candidate-token');
    const flow = new SettingsDestinationFlow({
      ...(t.flow as unknown as { deps: SettingsDestinationFlowDeps }).deps,
      candidateTokens: { getValidAccessToken: getCandidate } as never,
    });
    const candidatePayload = { ...filePayload, accountChangeRequestId: 'request-1' };
    await flow.beginReplacement(state('SETTINGS_FILE', candidatePayload), 'chat-1');
    expect(getCandidate).toHaveBeenCalledWith(expect.objectContaining({ requestId: 'request-1' }));
    expect(t.listRecentSpreadsheets).toHaveBeenCalledWith('candidate-token', 'google');
    await flow.reply(state('SETTINGS_FILE', candidatePayload), '1', 'chat-1');
    const write = t.transition.mock.calls.at(-1)?.[0] as { payload: Record<string, unknown> };
    expect(write.payload.accountChangeRequestId).toBe('request-1');
    expect(t.tokenService.getValidAccessToken).not.toHaveBeenCalled();
  });

  it('discards a replacement credential on cancellation without activating it', async () => {
    const t = setup();
    const discard = vi.fn().mockResolvedValue(undefined);
    const flow = new SettingsDestinationFlow({
      ...(t.flow as unknown as { deps: SettingsDestinationFlowDeps }).deps,
      candidateTokens: { discard } as never,
    });
    await flow.reply(
      state('SETTINGS_FILE', { ...filePayload, accountChangeRequestId: 'request-1' }),
      'cancelar',
      'chat-1',
    );
    expect(t.transition).toHaveBeenCalledWith(
      expect.objectContaining({ targetState: 'IDLE', payload: null }),
    );
    expect(discard).toHaveBeenCalledWith('request-1');
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('requires Drive discovery and Sheets scopes when starting a file change', async () => {
    const t = setup();
    await t.flow.startFile(state('SETTINGS_MENU', { flowId: 'menu' }), 'chat-1');
    expect(t.tokenService.getValidAccessToken).toHaveBeenCalledWith({
      userId: 'user-1',
      provider: 'google',
      requiredScopes: [
        'https://www.googleapis.com/auth/spreadsheets',
        'https://www.googleapis.com/auth/drive.readonly',
      ],
    });
  });

  it('searches files and replaces the displayed list under the observed revision', async () => {
    const t = setup();
    await t.flow.reply(state('SETTINGS_FILE', filePayload), 'buscar viaje', 'chat-1');
    expect(t.searchSpreadsheets).toHaveBeenCalledWith('token', 'google', 'viaje');
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      targetState: string;
      expected: { revision: string };
      payload: { files: unknown[] };
    };
    expect(write).toMatchObject({ targetState: 'SETTINGS_FILE', expected: { revision: '3' } });
    expect(write.payload.files).toEqual([{ id: 'file-searched', name: 'Searched' }]);
  });

  it('selects a displayed file and lists its sheets without changing the active configuration', async () => {
    const t = setup();
    await t.flow.reply(state('SETTINGS_FILE', filePayload), '2', 'chat-1');
    expect(t.validateFileAccess).toHaveBeenCalledWith('file-other', 'token', 'google');
    expect(t.listSheets).toHaveBeenCalledWith('file-other');
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      targetState: string;
      payload: Record<string, unknown>;
    };
    expect(write.targetState).toBe('SETTINGS_SHEET');
    expect(write.payload).toMatchObject({ fileId: 'file-other', fileName: 'Other Expenses' });
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('discards proposal data when moving from file discovery to another file', async () => {
    const t = setup();
    await t.flow.reply(
      state('SETTINGS_FILE', {
        ...filePayload,
        proposalId: 'older-proposal',
        mappings: [{ field: 'monto', columnIndex: 0, columnHeader: 'Amount' }],
        categories: [{ name: 'Old', subcategories: [] }],
      }),
      '2',
      'chat-1',
    );
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      payload: Record<string, unknown>;
    };
    const next = write.payload;
    expect(next).not.toHaveProperty('proposalId');
    expect(next).not.toHaveProperty('mappings');
    expect(next).not.toHaveProperty('categories');
  });

  it('keeps the file candidate when the selected file has no sheets', async () => {
    const t = setup();
    t.listSheets.mockResolvedValue([]);
    await t.flow.reply(state('SETTINGS_FILE', filePayload), '1', 'chat-1');
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('no tiene hojas'));
  });

  it('accepts a direct Sheets link but rejects an inaccessible file', async () => {
    const t = setup();
    t.validateFileAccess.mockResolvedValue({ kind: 'inaccessible' });
    await t.flow.reply(
      state('SETTINGS_FILE', filePayload),
      'https://docs.google.com/spreadsheets/d/link_7/edit',
      'chat-1',
    );
    expect(t.validateFileAccess).toHaveBeenCalledWith('link_7', 'token', 'google');
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('does not send a sheet list when a stale file selection loses its revision', async () => {
    const t = setup();
    t.transition.mockRejectedValue(new Error('stale'));
    await expect(t.flow.reply(state('SETTINGS_FILE', filePayload), '1', 'chat-1')).rejects.toThrow(
      'stale',
    );
    expect(t.sendMessage).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('always remaps a different file even when the user answers yes', async () => {
    const t = setup();
    await t.flow.reply(
      state('SETTINGS_MAPPING', {
        ...payload,
        origin: 'file',
        fileId: 'file-new',
        step: 'same-columns',
      }),
      'sí',
      'chat-1',
    );
    expect(t.infer).toHaveBeenCalledOnce();
    expect(t.findBySpreadsheetId).not.toHaveBeenCalled();
  });

  it('rejects a read-only sheet in a different file before activation', async () => {
    const t = setup();
    t.validateSpreadsheetAccess.mockResolvedValue({ kind: 'read-only', preview });
    await t.flow.reply(
      state('SETTINGS_SHEET', { ...filePayload, sheets, fileId: 'file-new' }),
      '1',
      'chat-1',
    );
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('cancels a file candidate with a guarded payload clear', async () => {
    const t = setup();
    await t.flow.reply(state('SETTINGS_FILE', filePayload), 'cancelar', 'chat-1');
    expect(t.transition).toHaveBeenCalledWith(
      expect.objectContaining({
        targetState: 'IDLE',
        payload: null,
        expected: { revision: '3', currentState: 'SETTINGS_FILE', expiry: 'unexpired' },
      }),
    );
  });

  it('lists sheets without mutating the active configuration', async () => {
    const t = setup();
    await t.flow.startSheet(state('SETTINGS_MENU', { flowId: 'menu' }), 'chat-1', 'whatsapp');
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      targetState: string;
      payload: Record<string, unknown>;
    };
    expect(write.targetState).toBe('SETTINGS_SHEET');
    expect(write.payload).toMatchObject({
      sourceConfigId: config.id,
      fileId: config.fileId,
      sheets,
    });
    expect(t.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('2. New'));
  });

  it('rejects a read-only destination while retaining the selection state', async () => {
    const t = setup();
    t.validateSpreadsheetAccess.mockResolvedValue({ kind: 'read-only', preview });
    await t.flow.reply(state('SETTINGS_SHEET', payload), '2', 'chat-1');
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.sendMessage).toHaveBeenCalledWith(
      'chat-1',
      expect.stringContaining('lectura y escritura'),
    );
  });

  it('reuses positions only when header metadata and normalized headers match', async () => {
    const t = setup();
    await t.flow.reply(
      state('SETTINGS_MAPPING', { ...payload, step: 'same-columns' }),
      'sí',
      'chat-1',
    );
    expect(t.findBySpreadsheetId).toHaveBeenCalledWith('config-old');
    expect(t.infer).not.toHaveBeenCalled();
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      targetState: string;
      payload: { mappings: Array<{ field: string; columnIndex: number }> };
    };
    expect(write.targetState).toBe('SETTINGS_MAPPING');
    expect(write.payload.mappings).toContainEqual(
      expect.objectContaining({ field: 'monto', columnIndex: 0 }),
    );
  });

  it('remaps when the saved header row is unknown even if the answer is yes', async () => {
    const t = setup();
    t.findByUserId.mockResolvedValue({ ...config, headerRowIndex: null });
    await t.flow.reply(
      state('SETTINGS_MAPPING', { ...payload, step: 'same-columns' }),
      'sí',
      'chat-1',
    );
    expect(t.infer).toHaveBeenCalledOnce();
    expect(t.transition).toHaveBeenCalledWith(
      expect.objectContaining({ targetState: 'SETTINGS_MAPPING' }),
    );
  });

  it('keeps mapping corrections inside the owned proposal', async () => {
    const t = setup();
    await t.flow.reply(
      state('SETTINGS_MAPPING', {
        ...payload,
        step: 'review',
        headerRowIndex: 1,
        mappings: [{ field: 'monto', columnIndex: 1, columnHeader: 'Category' }],
      }),
      'monto=1',
      'chat-1',
    );
    const write = t.transition.mock.calls[0]?.[0] as unknown as {
      payload: { mappings: unknown[] };
    };
    expect(write.payload.mappings).toEqual([
      { field: 'monto', columnIndex: 0, columnHeader: 'Amount' },
    ]);
  });

  it('refreshes the candidate before activation and prevents activation on refresh failure', async () => {
    const t = setup();
    const getCandidate = vi.fn().mockResolvedValue('refreshed-token');
    const flow = new SettingsDestinationFlow({
      ...(t.flow as unknown as { deps: SettingsDestinationFlowDeps }).deps,
      candidateTokens: { getValidAccessToken: getCandidate } as never,
    });
    const reviewed = state('SETTINGS_CATEGORIES', {
      ...payload,
      accountChangeRequestId: 'request-1',
      headerRowIndex: 1,
      mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
      categories: [{ name: 'Food', subcategories: [] }],
      stage: 'payment_methods',
      paymentMethods: ['Visa'],
    });
    t.activate.mockImplementation(() => {
      expect(getCandidate).toHaveBeenCalledWith({
        userId: 'user-1',
        requestId: 'request-1',
        requiredScopes: ['https://www.googleapis.com/auth/spreadsheets'],
      });
      return Promise.resolve({
        status: 'activated' as const,
        configurationId: 'new-config',
        state: state('IDLE', null),
      });
    });
    await flow.reply(reviewed, 'confirmar', 'chat-1');
    expect(t.activate).toHaveBeenCalledOnce();
    t.activate.mockClear();
    t.sendMessage.mockClear();
    getCandidate.mockRejectedValue(new Error('refresh failed'));
    await expect(flow.reply(reviewed, 'confirmar', 'chat-1')).rejects.toThrow('refresh failed');
    expect(t.activate).not.toHaveBeenCalled();
    expect(t.sendMessage).not.toHaveBeenCalled();
  });

  it('activates only after category review and sends completion only on commit', async () => {
    const t = setup();
    const reviewed = {
      ...payload,
      headerRowIndex: 1,
      mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
      categories: [{ name: 'Food', subcategories: [] }],
    };
    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1');
    expect(t.activate).not.toHaveBeenCalled();
    expect(t.detectPaymentMethods).toHaveBeenCalledOnce();
    await t.flow.reply(
      state('SETTINGS_CATEGORIES', {
        ...reviewed,
        stage: 'payment_methods',
        paymentMethods: ['Visa'],
        paymentColumnMapped: true,
      }),
      'confirmar',
      'chat-1',
    );
    const activation = t.activate.mock.calls[0]?.[0] as unknown as {
      candidate: { sourceConfigId: string; fileId: string };
    };
    expect(activation.candidate).toMatchObject({
      sourceConfigId: config.id,
      fileId: config.fileId,
    });
    expect(t.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('quedó activa'));
    t.activate.mockResolvedValue({ status: 'stale' });
    t.sendMessage.mockClear();
    await t.flow.reply(
      state('SETTINGS_CATEGORIES', {
        ...reviewed,
        stage: 'payment_methods',
        paymentMethods: ['Visa'],
        paymentColumnMapped: true,
      }),
      'confirmar',
      'chat-1',
    );
    expect(t.sendMessage).not.toHaveBeenCalled();
  });

  it('retries failed detection, keeps payment edits in the proposal, and cancels without activation', async () => {
    const t = setup();
    const reviewed = {
      ...payload,
      headerRowIndex: 1,
      mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
      categories: [{ name: 'Food', subcategories: [] }],
    };
    t.detectPaymentMethods.mockRejectedValueOnce(new Error('provider unavailable'));
    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1');
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
    expect(t.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('reintentar'));

    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1');
    expect(t.transition).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        payload: {
          ...reviewed,
          stage: 'payment_methods',
          paymentMethods: ['Visa'],
          paymentColumnMapped: true,
        },
      }),
    );
    const paymentReview = {
      ...reviewed,
      stage: 'payment_methods',
      paymentMethods: ['Visa'],
      paymentColumnMapped: true,
    };
    await t.flow.reply(state('SETTINGS_CATEGORIES', paymentReview), 'agregar Efectivo', 'chat-1');
    expect(t.transition.mock.calls[1]?.[0]).toMatchObject({
      payload: { paymentMethods: ['Visa', 'Efectivo'] },
    });
    expect(t.activate).not.toHaveBeenCalled();

    await t.flow.reply(state('SETTINGS_CATEGORIES', paymentReview), 'cancelar', 'chat-1');
    expect(t.transition.mock.calls[2]?.[0]).toMatchObject({ targetState: 'IDLE', payload: null });
    expect(t.activate).not.toHaveBeenCalled();
    expect(config.fileId).toBe('file-old');
  });

  it('activates a reviewed file candidate without changing the historical source', async () => {
    const t = setup();
    const reviewed = {
      ...payload,
      origin: 'file',
      fileId: 'file-new',
      fileName: 'New Expenses',
      headerRowIndex: 1,
      mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
      categories: [{ name: 'Food', subcategories: [] }],
    };
    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1');
    await t.flow.reply(
      state('SETTINGS_CATEGORIES', {
        ...reviewed,
        stage: 'payment_methods',
        paymentMethods: ['Visa'],
        paymentColumnMapped: true,
      }),
      'confirmar',
      'chat-1',
    );
    const call = t.activate.mock.calls[0]?.[0] as unknown as {
      candidate: { sourceConfigId: string; fileId: string; fileName: string };
    };
    expect(call.candidate).toMatchObject({
      sourceConfigId: 'config-old',
      fileId: 'file-new',
      fileName: 'New Expenses',
    });
    expect(config.fileId).toBe('file-old');
    expect(t.sendMessage).toHaveBeenCalledWith(
      'chat-1',
      expect.stringContaining('planilla original'),
    );
  });

  it('cancels only the observed flow and clears its payload', async () => {
    const t = setup();
    await t.flow.reply(state('SETTINGS_MAPPING', payload), 'cancelar', 'chat-1');
    expect(t.transition).toHaveBeenCalledWith(
      expect.objectContaining({
        targetState: 'IDLE',
        payload: null,
        expected: {
          revision: '3',
          currentState: 'SETTINGS_MAPPING',
          expiry: 'unexpired',
        },
      }),
    );
    expect(t.activate).not.toHaveBeenCalled();
  });
  it.each(['1', 'https://docs.google.com/spreadsheets/d/legacy/edit'])(
    'retains the candidate and active destination for unsupported selection %s',
    async (rawMessage) => {
      const t = setup();
      t.validateFileAccess.mockResolvedValue({ kind: 'unsupported-type' });
      await t.flow.reply(state('SETTINGS_FILE', filePayload), rawMessage, 'chat');
      expect(t.listSheets).not.toHaveBeenCalled();
      expect(t.activate).not.toHaveBeenCalled();
      expect(t.transition).not.toHaveBeenCalled();
      expect(t.sendMessage).toHaveBeenCalledWith(
        'chat',
        expect.stringContaining('guardalo como una planilla de Google'),
      );
    },
  );
});

describe('migrated sheet settings with real guarded state', () => {
  async function prepared() {
    const t = setup();
    const f = settingsFixture();
    const flow = new SettingsDestinationFlow({
      ...t.deps,
      transitionState: f.transition,
      configRepository: { ...t.deps.configRepository, findByUserId: f.findConfig },
      snapshotValidator: new ValidateConversationSnapshot(f.repo, (id) =>
        f.transition.isExecutionCurrent(id),
      ),
    });
    const dispatch = new DispatchSettingsInteraction(f.controls, flow);
    await f.run(() => f.entry.execute({ ...f.input(), source: { kind: 'semantic' } }));
    await f.run(() => flow.startSheet(f.state(), 'chat'));
    await f.run(() => f.controls.execute(f.input()));
    const present = () => f.run(() => f.controls.execute(f.input()));
    const select = (userReference: string) =>
      f.run(() =>
        dispatch.execute({
          ...f.input(),
          rawMessage: userReference,
          receivedAt: new Date().toISOString(),
          decision: { action: 'select_option', userReference },
        }),
      );
    const action = (
      verb: 'c' | 'a' | 'b' | 'x',
      reference = currentSettingsPresentation(f.state())!.reference,
    ) =>
      f.run(() =>
        flow.handleAction({
          ...f.input(),
          reference,
          action: verb,
          receivedAt: new Date().toISOString(),
          sourceMessageId: 'click',
        }),
      );
    return { t, f, flow, dispatch, present, select, action };
  }

  it('grounds text and button choices, reuses validated columns and keeps every confirmation separate', async () => {
    const p = await prepared();
    const { f, t } = p;
    const rootReference = currentSettingsPresentation(f.state())!.reference;
    expect(await p.select('esa')).toEqual({ status: 'clarification_required' });
    expect((await p.select('la segunda')).status).toBe('advanced');
    expect(f.state().statePayload?.sheetName).toBe('New');
    expect(currentSettingsPresentation(f.state())).toBeNull();
    await p.present();
    expect((await p.select('sí')).status).toBe('advanced');
    expect(t.infer).not.toHaveBeenCalled();
    await p.present();
    const before = structuredClone(f.state());
    for (const channel of [undefined, 'telegram', 'whatsapp'] as const) {
      await f.run(() => p.flow.reply(f.state(), 'confirmar', 'chat', channel));
      expect(f.state()).toEqual(before);
      expect(t.activate).not.toHaveBeenCalled();
    }
    expect(await p.action('c', rootReference)).toEqual({ status: 'stale_context' });
    expect((await p.action('c')).status).toBe('advanced');
    await p.present();
    expect(f.state().statePayload?.categories).toEqual([{ name: 'Food', subcategories: [] }]);
    const oldCategoryControl = currentSettingsPresentation(f.state())!.reference;
    expect((await p.action('b')).status).toBe('advanced');
    expect(f.state().currentState).toBe('SETTINGS_MAPPING');
    await p.present();
    expect((await p.action('c')).status).toBe('advanced');
    await p.present();
    expect(await p.action('c', oldCategoryControl)).toEqual({ status: 'stale_context' });
    expect((await p.action('c')).status).toBe('advanced');
    await p.present();
    expect(f.state().statePayload?.stage).toBe('payment_methods');
    expect(t.activate).not.toHaveBeenCalled();
    expect(f.config.sheetName).toBe('Actual');
  });

  it('handles new mapping, draft edits and back while superseding old consent', async () => {
    const p = await prepared();
    await p.select('2');
    await p.present();
    await p.select('no');
    await p.present();
    expect(p.t.infer).toHaveBeenCalledOnce();
    const old = currentSettingsPresentation(p.f.state())!.reference;
    const result = await p.f.run(() =>
      p.dispatch.execute({
        ...p.f.input(),
        rawMessage: 'monto=2',
        receivedAt: new Date().toISOString(),
        decision: { action: 'edit_settings_draft', kind: 'mapping' },
      }),
    );
    expect(result.status).toBe('advanced');
    expect(currentSettingsPresentation(p.f.state())).toBeNull();
    await p.present();
    expect(await p.action('c', old)).toEqual({ status: 'stale_context' });
    expect((await p.action('b')).status).toBe('advanced');
    expect(p.f.state().currentState).toBe('SETTINGS_SHEET');
    expect(p.f.config.sheetName).toBe('Actual');
  });

  it('preserves stage, deadline and bindings for help and written confirmation requests', async () => {
    const p = await prepared();
    const before = structuredClone(p.f.state());
    for (const decision of [
      { action: 'request_settings_controls', intent: 'confirm' },
      { action: 'request_contextual_help', topic: 'change_sheet' },
    ] as const) {
      expect(
        (
          await p.f.run(() =>
            p.dispatch.execute({
              ...p.f.input(),
              rawMessage: 'pregunta',
              receivedAt: new Date().toISOString(),
              decision,
            }),
          )
        ).status,
      ).toBe('guidance');
      expect(p.f.state()).toEqual(before);
    }
    expect(p.t.activate).not.toHaveBeenCalled();
  });

  it('records activation before delivery failure and cannot replay it from an old control', async () => {
    const p = await prepared();
    await p.select('2');
    await p.present();
    await p.select('sí');
    await p.present();
    await p.action('c');
    await p.present();
    await p.action('c');
    await p.present();
    const final = currentSettingsPresentation(p.f.state())!.reference;
    p.t.activate.mockImplementationOnce((input) => {
      const state: ConversationState = {
        ...p.f.state(),
        currentState: 'IDLE',
        expiresAt: null,
        revision: String(Number(p.f.state().revision) + 1),
        statePayload: {
          settingsActivationReceipt: {
            reference: input.authorization!.reference,
            configurationId: 'new-config',
            flowId: 'flow',
            committedAt: new Date().toISOString(),
          },
        },
      };
      p.f.setState(state);
      return Promise.resolve({ status: 'activated', configurationId: 'new-config', state });
    });
    p.t.sendMessage.mockRejectedValueOnce(new Error('response failed'));
    await expect(p.action('a')).rejects.toThrow('response failed');
    expect(p.f.state().currentState).toBe('IDLE');
    expect(p.f.state().statePayload).toHaveProperty('settingsActivationReceipt');
    expect(await p.action('a', final)).toEqual({ status: 'stale_context' });
    expect(p.t.activate).toHaveBeenCalledOnce();
  });

  it('rejects source changes, stale text and lost execution ownership before selection', async () => {
    const p = await prepared();
    const old = structuredClone(p.f.state());
    const stale = await p.f.run(() =>
      p.dispatch.execute({
        ...p.f.input(),
        rawMessage: '2',
        receivedAt: '2000-01-01T00:00:00Z',
        decision: { action: 'select_option', userReference: '2' },
      }),
    );
    expect(stale.status).toBe('stale_context');
    p.f.config.id = 'other';
    expect((await p.select('2')).status).toBe('stale_context');
    expect(p.f.state()).toEqual(old);
    p.f.loseLease();
    await expect(p.select('2')).rejects.toThrow();
    expect(p.t.validateSpreadsheetAccess).not.toHaveBeenCalled();
  });
});
