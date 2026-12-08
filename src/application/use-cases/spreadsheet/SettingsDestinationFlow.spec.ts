import type { SettingsConfigurationActivation } from '../../ports/SettingsConfigurationActivation';
import { settingsFixture } from './settings-test-fixture';
import { DetectPaymentMethods } from './DetectPaymentMethods';
import { ProjectSemanticRouterInput } from '../../services/semantic-router/ProjectSemanticRouterInput';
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
    { channel: 'whatsapp' as const, account: {} },
    { channel: 'telegram' as const, account: { accountChangeRequestId: 'request-1' } },
  ])(
    'rejects extra category separators in legacy $channel reviews ($account)',
    async ({ channel, account }) => {
      const t = setup();
      const reviewed = state('SETTINGS_CATEGORIES', {
        ...payload,
        ...account,
        origin: 'file',
        headerRowIndex: 1,
        mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
        categories: [{ name: 'Food', subcategories: ['Restaurant'] }],
      });
      const before = structuredClone(reviewed);
      await t.flow.reply(reviewed, 'categorías: Viajes > Vuelos >> Hoteles', 'chat-1', channel);
      expect(t.transition).not.toHaveBeenCalled();
      expect(reviewed).toEqual(before);
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each([
    { channel: 'whatsapp' as const, account: {} },
    { channel: 'telegram' as const, account: { accountChangeRequestId: 'request-1' } },
  ])(
    'preserves legacy category replacement for $channel ($account)',
    async ({ channel, account }) => {
      const t = setup();
      await t.flow.reply(
        state('SETTINGS_CATEGORIES', {
          ...payload,
          ...account,
          origin: 'file',
          headerRowIndex: 1,
          mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
          categories: [{ name: 'Food', subcategories: ['Restaurant'] }],
        }),
        'categorías: viajes',
        'chat-1',
        channel,
      );
      expect(t.transition).toHaveBeenCalledOnce();
      expect(t.transition.mock.calls[0]?.[0]).toMatchObject({
        targetState: 'SETTINGS_CATEGORIES',
        payload: { categories: [{ name: 'viajes', subcategories: [] }] },
      });
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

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
    await t.flow.startFile(state('SETTINGS_MENU', { flowId: 'menu' }), 'chat-1', 'whatsapp');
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
    await t.flow.startFile(state('SETTINGS_MENU', { flowId: 'menu' }), 'chat-1', 'whatsapp');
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
    await t.flow.reply(state('SETTINGS_FILE', filePayload), 'buscar viaje', 'chat-1', 'whatsapp');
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
    await t.flow.reply(state('SETTINGS_FILE', filePayload), '2', 'chat-1', 'whatsapp');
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
      'whatsapp',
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
    await t.flow.reply(state('SETTINGS_FILE', filePayload), '1', 'chat-1', 'whatsapp');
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
      'whatsapp',
    );
    expect(t.validateFileAccess).toHaveBeenCalledWith('link_7', 'token', 'google');
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('does not send a sheet list when a stale file selection loses its revision', async () => {
    const t = setup();
    t.transition.mockRejectedValue(new Error('stale'));
    await expect(
      t.flow.reply(state('SETTINGS_FILE', filePayload), '1', 'chat-1', 'whatsapp'),
    ).rejects.toThrow('stale');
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
      'whatsapp',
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
      'whatsapp',
    );
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('cancels a file candidate with a guarded payload clear', async () => {
    const t = setup();
    await t.flow.reply(state('SETTINGS_FILE', filePayload), 'cancelar', 'chat-1', 'whatsapp');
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
    await t.flow.reply(state('SETTINGS_SHEET', payload), '2', 'chat-1', 'whatsapp');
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
      'whatsapp',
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
      'whatsapp',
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
      'whatsapp',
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
    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1', 'whatsapp');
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
      'whatsapp',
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
      'whatsapp',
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
    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1', 'whatsapp');
    expect(t.transition).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
    expect(t.sendMessage).toHaveBeenCalledWith('chat-1', expect.stringContaining('reintentar'));

    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1', 'whatsapp');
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
    await t.flow.reply(
      state('SETTINGS_CATEGORIES', paymentReview),
      'agregar Efectivo',
      'chat-1',
      'whatsapp',
    );
    expect(t.transition.mock.calls[1]?.[0]).toMatchObject({
      payload: { paymentMethods: ['Visa', 'Efectivo'] },
    });
    expect(t.activate).not.toHaveBeenCalled();

    await t.flow.reply(
      state('SETTINGS_CATEGORIES', paymentReview),
      'cancelar',
      'chat-1',
      'whatsapp',
    );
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
    await t.flow.reply(state('SETTINGS_CATEGORIES', reviewed), 'confirmar', 'chat-1', 'whatsapp');
    await t.flow.reply(
      state('SETTINGS_CATEGORIES', {
        ...reviewed,
        stage: 'payment_methods',
        paymentMethods: ['Visa'],
        paymentColumnMapped: true,
      }),
      'confirmar',
      'chat-1',
      'whatsapp',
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
    await t.flow.reply(state('SETTINGS_MAPPING', payload), 'cancelar', 'chat-1', 'whatsapp');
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
      await t.flow.reply(state('SETTINGS_FILE', filePayload), rawMessage, 'chat', 'whatsapp');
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
        rawMessage: 'monto=1',
        receivedAt: new Date().toISOString(),
        decision: { action: 'edit_settings_mapping', field: 'monto', columnReference: '1' },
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

  it('preserves existing categories when adding one to a sheet candidate', async () => {
    const p = await prepared();
    await p.select('2');
    await p.present();
    await p.select('sí');
    await p.present();
    await p.action('c');
    await p.present();
    expect(
      await p.f.run(() =>
        p.dispatch.execute({
          ...p.f.input(),
          rawMessage: 'categorías: viajes',
          receivedAt: new Date().toISOString(),
          decision: { action: 'edit_settings_draft', kind: 'categories' },
        }),
      ),
    ).toEqual({ status: 'advanced' });
    expect(p.f.state().statePayload?.categories).toEqual([
      { name: 'Food', subcategories: [] },
      { name: 'viajes', subcategories: [] },
    ]);
    expect(p.f.config.sheetName).toBe('Actual');
    expect(p.t.activate).not.toHaveBeenCalled();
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
    expect(await p.action('a')).toEqual({ status: 'activated' });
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

function fileFixture(detector?: DetectPaymentMethods) {
  const ports = setup();
  const f = settingsFixture({
    currentState: 'SETTINGS_MENU',
    statePayload: { flowId: 'root', settingsInteractionVersion: 1 },
    expiresAt: new Date(Date.now() + 60_000),
  });
  const authorize = vi.fn((input: { externalId: string; channel: string }) =>
    Promise.resolve(input.externalId === 'chat' && input.channel === 'telegram'),
  );
  const flow = new SettingsDestinationFlow({
    ...ports.deps,
    ...(detector ? { detectPaymentMethods: detector } : {}),
    transitionState: f.transition,
    configRepository: { ...ports.deps.configRepository, findByUserId: f.findConfig },
    snapshotValidator: new ValidateConversationSnapshot(f.repo, (id) =>
      f.transition.isExecutionCurrent(id),
    ),
    authorizeFileInteraction: authorize,
  });
  const presented = async () => f.run(() => f.controls.execute(f.input()));
  const start = async () => {
    await f.run(() => flow.startFile(f.state(), 'chat', 'telegram'));
    await presented();
  };
  const input = () => ({
    ...f.input(),
    presentationReference: currentSettingsPresentation(f.state())!.reference,
    receivedAt: new Date().toISOString(),
  });
  const choose = async (position: number) =>
    f.run(() => flow.selectDisplayedFile({ ...input(), position }));
  const find = async (kind: 'search' | 'link', rawMessage: string, userReference = rawMessage) =>
    f.run(() => flow.findFile({ ...input(), kind, rawMessage, userReference }));
  const action = async (action: 'c' | 'a' | 'b' | 'x') =>
    f.run(() =>
      flow.handleAction({
        ...f.input(),
        action,
        reference: currentSettingsPresentation(f.state())!.reference,
        receivedAt: new Date().toISOString(),
        sourceMessageId: 'click',
      }),
    );
  return { ...ports, f, flow, authorize, start, presented, input, choose, find, action };
}

describe('presented file destination v2', () => {
  it.each(['file', 'sheet'] as const)(
    'adds the missing payment column from the reported contextual request (%s)',
    async (origin) => {
      const t = fileFixture();
      t.validateSpreadsheetAccess.mockResolvedValue({
        kind: 'success',
        preview: {
          ...preview,
          rows: [
            { index: 1, values: ['Medio de pago', 'Amount', 'Category'] },
            { index: 2, values: ['Visa', 5, 'Food'] },
          ],
        },
      });
      t.infer.mockResolvedValue({
        mappings: [
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Amount', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Category',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });
      if (origin === 'file') {
        await t.start();
        await t.choose(2);
      } else {
        await t.f.run(() => t.flow.startSheet(t.f.state(), 'chat', 'telegram'));
      }
      await t.presented();
      await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 2 }));
      await t.presented();
      if (origin === 'sheet') {
        await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 2 }));
        await t.presented();
      }
      const active = structuredClone(t.f.config);
      const before = currentSettingsPresentation(t.f.state())!.reference;
      const projected = new ProjectSemanticRouterInput().execute({
        rawMessage: 'Medio de pago culumna 1',
        channel: 'telegram',
        conversationState: t.f.state(),
      });
      expect(projected.status).toBe('supported');
      if (projected.status !== 'supported') throw new Error('Expected mapping projection');
      expect(projected.input.allowedActions).toContain('edit_settings_mapping');
      expect(projected.input.allowedActions).not.toContain('edit_settings_draft');
      expect(projected.input.context.settingsMapping?.columns[0]).toEqual({
        position: 1,
        header: 'Medio de pago',
      });
      expect(JSON.stringify(projected.input.context)).not.toContain('Visa');
      const dispatch = new DispatchSettingsInteraction(t.f.controls, t.flow);
      expect(
        await t.f.run(() =>
          dispatch.execute({
            ...t.f.input(),
            rawMessage: 'Medio de pago culumna 1',
            receivedAt: new Date().toISOString(),
            decision: {
              action: 'edit_settings_mapping',
              field: 'medio_pago',
              columnReference: '1',
            },
          }),
        ),
      ).toEqual({ status: 'advanced' });
      expect(t.f.state().statePayload?.mappings).toEqual([
        { field: 'monto', columnIndex: 1, columnHeader: 'Amount' },
        { field: 'categoria', columnIndex: 2, columnHeader: 'Category' },
        { field: 'medio_pago', columnIndex: 0, columnHeader: 'Medio de pago' },
      ]);
      expect(currentSettingsPresentation(t.f.state())).toBeNull();
      await t.presented();
      expect(
        await t.f.run(() =>
          t.flow.handleAction({
            ...t.f.input(),
            action: 'c',
            reference: before,
            receivedAt: new Date().toISOString(),
            sourceMessageId: 'old',
          }),
        ),
      ).toEqual({ status: 'stale_context' });
      const edited = structuredClone(t.f.state());
      const edit = () =>
        dispatch.execute({
          ...t.f.input(),
          rawMessage: 'Medio de pago columna 1',
          receivedAt: new Date().toISOString(),
          decision: { action: 'edit_settings_mapping', field: 'medio_pago', columnReference: '1' },
        });
      t.f.config.id = 'replaced-source';
      expect(await t.f.run(edit)).toEqual({ status: 'stale_context' });
      expect(t.f.state()).toEqual(edited);
      t.f.config.id = active.id;
      t.f.loseLease();
      await expect(t.f.run(edit)).rejects.toThrow();
      expect(t.f.state()).toEqual(edited);
      expect(t.f.config).toEqual(active);
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  async function categoryReview(categories?: Array<{ name: string; subcategories: string[] }>) {
    const t = fileFixture();
    t.validateSpreadsheetAccess.mockResolvedValue({
      kind: 'success',
      preview: {
        ...preview,
        rows: [
          { index: 1, values: ['Amount', 'Category', 'Subcategory'] },
          { index: 2, values: [5, 'Servicios', 'Electricidad'] },
        ],
      },
    });
    t.infer.mockResolvedValue({
      mappings: [
        { gasttoField: 'monto', columnIndex: 0, columnHeader: 'Amount', confidence: 'alta' },
        { gasttoField: 'categoria', columnIndex: 1, columnHeader: 'Category', confidence: 'alta' },
        {
          gasttoField: 'subcategoria',
          columnIndex: 2,
          columnHeader: 'Subcategory',
          confidence: 'alta',
        },
      ],
      noHeaderFound: false,
      unmappedFields: [],
    });
    vi.spyOn(t.deps.categoryHierarchyReaderFactory, 'create').mockReturnValue({
      readHierarchy: vi.fn().mockResolvedValue({
        categories: ['Servicios', 'Vivienda'],
        pairs: [
          { category: 'Servicios', subcategory: 'Electricidad' },
          { category: 'Servicios', subcategory: 'Agua' },
          { category: 'Vivienda', subcategory: 'Alquiler' },
        ],
        orphanSubcategories: [],
      }),
    });
    await t.start();
    await t.choose(2);
    await t.presented();
    await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 2 }));
    await t.presented();
    await t.action('c');
    if (categories)
      t.f.setState({
        ...t.f.state(),
        statePayload: { ...t.f.state().statePayload, categories },
      });
    await t.presented();
    const dispatch = new DispatchSettingsInteraction(t.f.controls, t.flow);
    const edit = (rawMessage: string) =>
      t.f.run(() =>
        dispatch.execute({
          ...t.f.input(),
          rawMessage,
          receivedAt: new Date().toISOString(),
          decision: { action: 'edit_settings_draft', kind: 'categories' },
        }),
      );
    return { ...t, edit };
  }

  it('unions initially colliding parents and children while preserving the first names and observed state', async () => {
    const existing = [
      { name: 'Café', subcategories: ['Bar'] },
      { name: 'Cafe', subcategories: ['Grano', 'bar'] },
      { name: 'CAFÉ', subcategories: ['GRANO', 'Molino'] },
      { name: 'Vivienda', subcategories: ['Alquiler'] },
    ];
    const before = structuredClone(existing);
    const t = await categoryReview(existing);
    const observed = t.f.state();
    const active = structuredClone(t.f.config);
    expect(await t.edit('categorías: viajes')).toEqual({ status: 'advanced' });
    expect(t.f.state().statePayload?.categories).toEqual([
      { name: 'Café', subcategories: ['Bar', 'Grano', 'Molino'] },
      { name: 'Vivienda', subcategories: ['Alquiler'] },
      { name: 'viajes', subcategories: [] },
    ]);
    expect(observed.statePayload?.categories).toEqual(before);
    expect(currentSettingsPresentation(t.f.state())).toBeNull();
    expect((await t.presented()).status).toBe('presented');
    expect(t.f.config).toEqual(active);
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('adds a category without replacing the reviewed hierarchy or accepting old controls', async () => {
    const t = await categoryReview();
    const original = [
      { name: 'Servicios', subcategories: ['Electricidad', 'Agua'] },
      { name: 'Vivienda', subcategories: ['Alquiler'] },
    ];
    expect(t.f.state().statePayload?.categories).toEqual(original);
    const oldReference = currentSettingsPresentation(t.f.state())!.reference;
    const active = structuredClone(t.f.config);
    expect(await t.edit('categorías: viajes')).toEqual({ status: 'advanced' });
    expect(t.f.state().statePayload?.categories).toEqual([
      ...original,
      { name: 'viajes', subcategories: [] },
    ]);
    expect(currentSettingsPresentation(t.f.state())).toBeNull();
    expect((await t.presented()).status).toBe('presented');
    expect(t.f.presenter.present.mock.calls.at(-1)?.[0].text).toContain(
      'Servicios > Electricidad, Agua',
    );
    expect(
      await t.f.run(() =>
        t.flow.handleAction({
          ...t.f.input(),
          action: 'c',
          reference: oldReference,
          receivedAt: new Date().toISOString(),
          sourceMessageId: 'old-click',
        }),
      ),
    ).toEqual({ status: 'stale_context' });
    expect(t.f.config).toEqual(active);
    expect(t.activate).not.toHaveBeenCalled();
  });

  it.each(['categorías', 'categorias'])(
    'merges children and repeated edits without duplicating normalized names (%s)',
    async (prefix) => {
      const t = await categoryReview();
      const original = t.f.state();
      const command = `${prefix}: SERVICIOS > agua, Gas; Viajes > Tren; viajes > tren`;
      const expected = [
        { name: 'Servicios', subcategories: ['Electricidad', 'Agua', 'Gas'] },
        { name: 'Vivienda', subcategories: ['Alquiler'] },
        { name: 'Viajes', subcategories: ['Tren'] },
      ];
      expect(await t.edit(command)).toEqual({ status: 'advanced' });
      expect(t.f.state().statePayload?.categories).toEqual(expected);
      expect(original.statePayload?.categories).toEqual([
        { name: 'Servicios', subcategories: ['Electricidad', 'Agua'] },
        { name: 'Vivienda', subcategories: ['Alquiler'] },
      ]);
      expect((await t.presented()).status).toBe('presented');
      expect(await t.edit(command)).toEqual({ status: 'advanced' });
      expect(t.f.state().statePayload?.categories).toEqual(expected);
      await t.presented();
      await t.action('c');
      expect(t.f.state().statePayload?.stage).toBe('payment_methods');
      expect(t.f.state().statePayload?.categories).toEqual(expected);
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each([
    'categorías:',
    'categorias: Servicios > Gas > Otra',
    'categorias: Viajes > Vuelos >> Hoteles',
    'categorías: Viajes > Vuelos >',
    'categorías: Viajes > Vuelos >>> Hoteles',
    'categorías: viajes; Viajes > Vuelos >> Hoteles',
    'categorías: Servicios > Gas; Viajes > Vuelos >> Hoteles',
    'categorías: Servicios > Gas,',
    `categorías: ${'a'.repeat(201)}`,
  ])('preserves the complete draft and controls for an invalid edit (%s)', async (command) => {
    const t = await categoryReview();
    const before = structuredClone(t.f.state());
    expect(await t.edit(command)).toEqual({ status: 'unavailable' });
    expect(t.f.state()).toEqual(before);
    expect(currentSettingsPresentation(t.f.state())).not.toBeNull();
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('uses the displayed identity, preserves discovery and always infers a fresh mapping', async () => {
    const t = fileFixture();
    await t.start();
    expect(currentSettingsPresentation(t.f.state())).toMatchObject({
      version: 2,
      kind: 'file-change',
      screen: 'file',
    });
    expect(await t.choose(2)).toEqual({ status: 'advanced' });
    expect(t.validateFileAccess).toHaveBeenCalledWith('file-other', 'token', 'google');
    expect(t.f.state().statePayload).toMatchObject({
      fileId: 'file-other',
      settingsInteractionVersion: 2,
      files: filePayload.files,
    });
    await t.presented();
    expect(await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 2 }))).toEqual(
      { status: 'advanced' },
    );
    expect(t.f.state().statePayload).toMatchObject({ sheetName: 'New', step: 'review' });
    expect(t.infer).toHaveBeenCalledOnce();
    expect(t.findBySpreadsheetId).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
    expect(t.f.config.fileId).toBe('file');
    await t.presented();
    await t.action('c');
    await t.presented();
    await t.action('c');
    await t.presented();
    const text = t.f.presenter.present.mock.calls.at(-1)?.[0];
    expect(text?.text).toContain('https://docs.google.com/spreadsheets/d/file-other/edit');
    expect(text?.buttons.flat().map((button) => button.text)).toContain('Activar esta planilla');
  });
  it('searches through a presented input step and invalidates earlier choices', async () => {
    const t = fileFixture();
    await t.start();
    const old = t.input();
    expect(await t.find('search', 'buscar')).toEqual({ status: 'advanced' });
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())?.options).toEqual([]);
    expect(await t.find('search', 'Viaje')).toEqual({ status: 'advanced' });
    expect(t.searchSpreadsheets).toHaveBeenCalledWith('token', 'google', 'Viaje');
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())?.options).toEqual([
      { position: 1, label: 'Searched' },
    ]);
    const before = structuredClone(t.f.state());
    expect(await t.f.run(() => t.flow.selectDisplayedFile({ ...old, position: 1 }))).toEqual({
      status: 'stale_context',
    });
    expect(t.f.state()).toEqual(before);
  });

  it.each([
    ['buscar Viaje', 'Inventado'],
    ['no busques Viaje', 'Viaje'],
    ['buscar Viaje y confirmá', 'Viaje'],
    ['buscar A', 'A'],
    ['buscar ' + 'a'.repeat(201), 'a'.repeat(201)],
    ['buscar Viaje; activar', 'Viaje; activar'],
  ])('does not search or mutate for ungrounded/mixed input %s', async (raw, reference) => {
    const t = fileFixture();
    await t.start();
    const before = structuredClone(t.f.state());
    expect(await t.find('search', raw, reference)).toEqual({ status: 'clarification_required' });
    expect(t.searchSpreadsheets).not.toHaveBeenCalled();
    expect(t.f.state()).toEqual(before);
  });

  it.each([
    'https://docs.google.com/spreadsheets/d/link_7/edit',
    'https://drive.google.com/open?id=link_7',
  ])('validates a literal link and uses an honest label (%s)', async (url) => {
    const t = fileFixture();
    await t.start();
    expect(await t.find('link', url)).toEqual({ status: 'advanced' });
    expect(t.validateFileAccess).toHaveBeenCalledWith('link_7', 'token', 'google');
    expect(t.f.state().statePayload).toMatchObject({
      fileId: 'link_7',
      fileName: 'Planilla del enlace',
    });
  });

  it.each([
    'https://evil.example/spreadsheets/d/x',
    'http://docs.google.com/spreadsheets/d/x',
    'https://docs.google.com/spreadsheets/d/x https://drive.google.com/open?id=y',
    'https://user@docs.google.com/spreadsheets/d/x',
  ])('rejects unsupported/multiple URLs %s', async (url) => {
    const t = fileFixture();
    await t.start();
    const before = structuredClone(t.f.state());
    expect(await t.find('link', url)).toEqual({ status: 'clarification_required' });
    expect(t.validateFileAccess).not.toHaveBeenCalled();
    expect(t.f.state()).toEqual(before);
  });

  it.each(['unsupported-type', 'inaccessible', 'no-sheets', 'read-only'] as const)(
    'preserves the active target on %s',
    async (failure) => {
      const t = fileFixture();
      await t.start();
      if (failure === 'no-sheets') t.listSheets.mockResolvedValue([]);
      else if (failure !== 'read-only') t.validateFileAccess.mockResolvedValue({ kind: failure });
      if (failure === 'read-only') {
        await t.choose(1);
        await t.presented();
        t.validateSpreadsheetAccess.mockResolvedValue({ kind: 'permission-denied' });
        await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 1 }));
        expect(t.f.state().currentState).toBe('SETTINGS_SHEET');
        expect(t.infer).not.toHaveBeenCalled();
      } else {
        const before = structuredClone(t.f.state());
        expect((await t.choose(1)).status).toBe(
          failure === 'unsupported-type' ? 'unsupported_type' : 'not_found',
        );
        expect(t.f.state()).toEqual(before);
      }
      expect(t.f.config.fileId).toBe('file');
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each(['token', 'validation', 'sheets'] as const)(
    'rejects actual ownership loss during %s',
    async (boundary) => {
      const t = fileFixture();
      await t.start();
      const before = structuredClone(t.f.state());
      if (boundary === 'token')
        t.tokenService.getValidAccessToken.mockImplementationOnce(() => {
          t.f.loseLease();
          return Promise.resolve({ accessToken: 'token' });
        });
      if (boundary === 'validation')
        t.validateFileAccess.mockImplementationOnce(() => {
          t.f.loseLease();
          return Promise.resolve({ kind: 'accessible' });
        });
      if (boundary === 'sheets')
        t.listSheets.mockImplementationOnce(() => {
          t.f.loseLease();
          return Promise.resolve(sheets);
        });
      await t.choose(1).catch(() => undefined);
      expect(t.f.state()).toEqual(before);
      expect(t.activate).not.toHaveBeenCalled();
      if (boundary === 'token') expect(t.validateFileAccess).not.toHaveBeenCalled();
    },
  );

  it('goes back with discovery preserved and downstream approvals removed', async () => {
    const t = fileFixture();
    await t.start();
    await t.choose(1);
    await t.presented();
    await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 2 }));
    await t.presented();
    await t.action('c');
    await t.presented();
    await t.action('c');
    await t.presented();
    await t.action('b');
    expect(t.f.state().statePayload).not.toHaveProperty('paymentMethods');
    await t.presented();
    await t.action('b');
    expect(t.f.state().statePayload).not.toHaveProperty('categories');
    await t.presented();
    await t.action('b');
    expect(t.f.state().statePayload).not.toHaveProperty('mappings');
    await t.presented();
    await t.action('b');
    expect(t.f.state().currentState).toBe('SETTINGS_FILE');
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())?.options).toHaveLength(2);
    await t.action('b');
    expect(t.f.state().currentState).toBe('SETTINGS_MENU');
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())?.version).toBe(1);
  });

  it.each(['whatsapp', 'foreign', 'source', 'unseen'] as const)(
    'rejects direct %s interaction without downgrade',
    async (failure) => {
      const t = fileFixture();
      await t.start();
      const original = t.input();
      if (failure === 'source') t.f.config.sheetName = 'Changed';
      if (failure === 'unseen')
        t.f.setState({
          ...t.f.state(),
          statePayload: {
            ...t.f.state().statePayload,
            settingsPresentation: {
              ...currentSettingsPresentation(t.f.state())!,
              presentedAt: null,
            },
          },
        });
      const before = structuredClone(t.f.state());
      const input = {
        ...original,
        position: 1,
        ...(failure === 'whatsapp' ? { channel: 'whatsapp' as const } : {}),
        ...(failure === 'foreign' ? { externalId: 'foreign' } : {}),
      };
      expect(await t.f.run(() => t.flow.selectDisplayedFile(input))).toEqual({
        status: 'stale_context',
      });
      expect(t.f.state()).toEqual(before);
      expect(t.validateFileAccess).not.toHaveBeenCalled();
      await t.f
        .run(() => t.flow.reply(t.f.state(), 'confirmar', 'chat', 'whatsapp'))
        .catch(() => undefined);
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it('clarifies duplicate labels and lets controls select their exact positions', async () => {
    const t = fileFixture();
    t.listRecentSpreadsheets.mockResolvedValue([
      { id: 'first', name: 'Viaje' },
      { id: 'second', name: 'Viaje' },
    ]);
    await t.start();
    const dispatch = new DispatchSettingsInteraction(t.f.controls, t.flow);
    expect(
      await t.f.run(() =>
        dispatch.execute({
          ...t.f.input(),
          decision: { action: 'select_option', userReference: 'Viaje' },
          rawMessage: 'Viaje',
          receivedAt: new Date().toISOString(),
        }),
      ),
    ).toEqual({ status: 'clarification_required' });
    await t.choose(2);
    expect(t.validateFileAccess).toHaveBeenCalledWith('second', 'token', 'google');
  });

  it('recovers a validated old Telegram file list before accepting a new turn', async () => {
    const t = fileFixture();
    t.f.setState({
      ...t.f.state(),
      currentState: 'SETTINGS_FILE',
      statePayload: { ...filePayload, sourceConfigId: 'config' },
    });
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())).toMatchObject({
      version: 2,
      kind: 'file-change',
      screen: 'file',
    });
    await t.choose(1);
    expect(t.f.state().currentState).toBe('SETTINGS_SHEET');
  });

  it('recovers legacy file column reuse through fresh sheet selection without renewing expiry', async () => {
    const t = fileFixture();
    const expiresAt = t.f.state().expiresAt;
    t.f.setState({
      ...t.f.state(),
      currentState: 'SETTINGS_MAPPING',
      statePayload: {
        ...filePayload,
        sourceConfigId: 'config',
        fileId: 'file-new',
        fileName: 'New Expenses',
        sheetName: 'New',
        sheets,
        step: 'same-columns',
        proposalId: 'legacy-proposal',
        accessVerifiedAt: new Date().toISOString(),
        preview: preview.rows,
        headerRowIndex: 1,
        mappings: [{ field: 'categoria', columnIndex: 1, columnHeader: 'Category' }],
        categories: [{ name: 'Old', subcategories: [] }],
        paymentMethods: ['Old card'],
        paymentColumnMapped: true,
        stage: 'payment_methods',
      },
    });
    expect(await t.presented()).toEqual({ status: 'presented' });
    expect(t.f.state()).toMatchObject({
      currentState: 'SETTINGS_SHEET',
      expiresAt,
      statePayload: {
        flowId: filePayload.flowId,
        sourceConfigId: 'config',
        fileId: 'file-new',
        fileName: 'New Expenses',
        sheetName: 'New',
        files: filePayload.files,
        sheets,
        settingsInteractionVersion: 2,
      },
    });
    for (const key of [
      'step',
      'proposalId',
      'accessVerifiedAt',
      'preview',
      'headerRowIndex',
      'mappings',
      'categories',
      'paymentMethods',
      'paymentColumnMapped',
      'stage',
    ])
      expect(t.f.state().statePayload).not.toHaveProperty(key);
    expect(currentSettingsPresentation(t.f.state())).toMatchObject({ version: 2, screen: 'sheet' });
    expect(t.validateSpreadsheetAccess).not.toHaveBeenCalled();
    expect(t.infer).not.toHaveBeenCalled();
    expect(t.activate).not.toHaveBeenCalled();
    expect(t.f.config.fileId).toBe('file');

    expect(await t.f.run(() => t.flow.selectDisplayedSheet({ ...t.input(), position: 2 }))).toEqual(
      { status: 'advanced' },
    );
    expect(t.validateSpreadsheetAccess).toHaveBeenCalledWith('file-new', 'New');
    expect(t.infer).toHaveBeenCalledOnce();
    expect(t.findBySpreadsheetId).not.toHaveBeenCalled();
    expect(t.f.state().statePayload).toMatchObject({ step: 'review', sheetName: 'New' });
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())?.screen).toBe('mapping');
    expect(t.activate).not.toHaveBeenCalled();
  });

  it('does not migrate a marked malformed column-reuse draft', async () => {
    const t = fileFixture();
    t.f.setState({
      ...t.f.state(),
      currentState: 'SETTINGS_MAPPING',
      statePayload: {
        ...filePayload,
        sourceConfigId: 'config',
        step: 'same-columns',
        sheets,
        settingsInteractionVersion: 2,
      },
    });
    const before = structuredClone(t.f.state());
    expect(await t.presented()).toEqual({ status: 'stale_context' });
    expect(t.f.state()).toEqual(before);
    expect(t.f.presenter.present).not.toHaveBeenCalled();
  });

  it.each(['recent', 'search'] as const)(
    'presents long %s file names and selects the original file by its bounded label',
    async (discovery) => {
      const t = fileFixture();
      const longName = 'Viaje ' + 'A'.repeat(195);
      const files = [
        { id: 'long-file', name: longName },
        { id: 'short-file', name: 'Casa' },
      ];
      t.listRecentSpreadsheets.mockResolvedValue(files);
      t.searchSpreadsheets.mockResolvedValue(files);
      await t.start();
      if (discovery === 'search') {
        expect(await t.find('search', 'buscar Viaje', 'Viaje')).toEqual({ status: 'advanced' });
        expect(await t.presented()).toEqual({ status: 'presented' });
      }
      const shown = currentSettingsPresentation(t.f.state())!;
      expect(shown.options).toHaveLength(2);
      const label = shown.options[0]!.label;
      expect(label).toHaveLength(200);
      expect(label).toBe(longName.slice(0, 199) + '…');
      expect(t.f.state().statePayload?.files).toEqual(files);
      const dispatch = new DispatchSettingsInteraction(t.f.controls, t.flow);
      expect(
        await t.f.run(() =>
          dispatch.execute({
            ...t.f.input(),
            rawMessage: label,
            receivedAt: new Date().toISOString(),
            decision: { action: 'select_option', userReference: label },
          }),
        ),
      ).toEqual({ status: 'advanced' });
      expect(t.validateFileAccess).toHaveBeenCalledWith('long-file', 'token', 'google');
      expect(t.f.state().statePayload).toMatchObject({ fileId: 'long-file', fileName: longName });
      expect(await t.presented()).toEqual({ status: 'presented' });
      expect(currentSettingsPresentation(t.f.state())?.screen).toBe('sheet');
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it('keeps colliding abbreviated labels ambiguous and resolves their buttons by position', async () => {
    const t = fileFixture();
    const prefix = 'A'.repeat(198) + '😀';
    const files = [
      { id: 'first', name: prefix + '1' },
      { id: 'second', name: prefix + '2' },
    ];
    t.listRecentSpreadsheets.mockResolvedValue(files);
    await t.start();
    const options = currentSettingsPresentation(t.f.state())!.options;
    expect(options[0]!.label).toBe('A'.repeat(198) + '…');
    expect(options[1]!.label).toBe(options[0]!.label);
    const dispatch = new DispatchSettingsInteraction(t.f.controls, t.flow);
    expect(
      await t.f.run(() =>
        dispatch.execute({
          ...t.f.input(),
          rawMessage: options[0]!.label,
          receivedAt: new Date().toISOString(),
          decision: { action: 'select_option', userReference: options[0]!.label },
        }),
      ),
    ).toEqual({ status: 'clarification_required' });
    expect(t.validateFileAccess).not.toHaveBeenCalled();
    expect(await t.choose(2)).toEqual({ status: 'advanced' });
    expect(t.validateFileAccess).toHaveBeenCalledWith('second', 'token', 'google');
    expect(t.f.state().statePayload).toMatchObject({ fileId: 'second', fileName: files[1]!.name });
  });
});

describe('file discovery races and presentation recovery', () => {
  it.each(['source', 'revision', 'lease'] as const)(
    'rejects a search result after %s changes',
    async (kind) => {
      const t = fileFixture();
      await t.start();
      const before = structuredClone(t.f.state());
      t.searchSpreadsheets.mockImplementationOnce(() => {
        if (kind === 'source') t.f.config.sheetName = 'Changed outside';
        if (kind === 'revision')
          t.f.setState({ ...t.f.state(), revision: String(Number(t.f.state().revision) + 1) });
        if (kind === 'lease') t.f.loseLease();
        return Promise.resolve([{ id: 'late', name: 'Late result' }]);
      });
      const result = await t
        .find('search', 'buscar Viaje', 'Viaje')
        .catch(() => ({ status: 'stale_context' }));
      expect(result.status).toBe('stale_context');
      expect(t.f.state().statePayload).toEqual(before.statePayload);
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each(['delivery', 'mark'] as const)(
    'does not authorize file controls after failed %s',
    async (kind) => {
      const t = fileFixture();
      if (kind === 'delivery') t.f.presenter.present.mockRejectedValueOnce(new Error('delivery'));
      if (kind === 'mark') t.f.failMark();
      await t.start().catch(() => undefined);
      expect(currentSettingsPresentation(t.f.state())).toBeNull();
      expect(t.validateFileAccess).not.toHaveBeenCalled();
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['no elijas Viaje', 'Viaje'],
    ['Viaje y activá', 'Viaje'],
    ['Casa', 'Viaje'],
    ['esa', 'Viaje'],
  ])(
    'does not resolve a model-selected file absent single-purpose text %s',
    async (rawMessage, userReference) => {
      const t = fileFixture();
      await t.start();
      const before = structuredClone(t.f.state());
      const dispatch = new DispatchSettingsInteraction(t.f.controls, t.flow);
      expect(
        await t.f.run(() =>
          dispatch.execute({
            ...t.f.input(),
            decision: { action: 'select_option', userReference },
            rawMessage,
            receivedAt: new Date().toISOString(),
          }),
        ),
      ).toEqual({ status: 'clarification_required' });
      expect(t.f.state()).toEqual(before);
      expect(t.validateFileAccess).not.toHaveBeenCalled();
    },
  );

  it('preserves empty search results with usable navigation and no hidden option authority', async () => {
    const t = fileFixture();
    await t.start();
    t.searchSpreadsheets.mockResolvedValue([]);
    expect(await t.find('search', 'buscar Vacaciones', 'Vacaciones')).toEqual({
      status: 'advanced',
    });
    await t.presented();
    expect(currentSettingsPresentation(t.f.state())).toMatchObject({
      options: [],
      actions: ['b', 'x'],
    });
    expect((await t.choose(1)).status).toBe('stale_context');
  });

  it('never repairs partial or unknown file metadata into authority', async () => {
    const t = fileFixture();
    await t.start();
    const payload = { ...t.f.state().statePayload };
    delete payload.settingsFileChange;
    t.f.setState({ ...t.f.state(), statePayload: payload });
    expect(await t.presented()).toEqual({ status: 'stale_context' });
    expect(currentSettingsPresentation(t.f.state())).toBeNull();
  });
});

describe('trusted file entry handoff', () => {
  it.each(['missing-channel', 'downgrade', 'foreign'] as const)(
    'rejects %s before provider discovery',
    async (kind) => {
      const t = fileFixture();
      const channel =
        kind === 'missing-channel' ? undefined : kind === 'downgrade' ? 'whatsapp' : 'telegram';
      await expect(
        t.f.run(() =>
          t.flow.startFile(t.f.state(), kind === 'foreign' ? 'foreign' : 'chat', channel),
        ),
      ).rejects.toThrow();
      expect(t.listRecentSpreadsheets).not.toHaveBeenCalled();
      expect(t.f.state().currentState).toBe('SETTINGS_MENU');
    },
  );
});

async function paymentReviewFixture(
  origin: 'file' | 'sheet',
  mapped: boolean,
  values: string[] = [],
) {
  const getUniqueValues = vi.fn(() => Promise.resolve(values));
  const ports = setup();
  const detector = new DetectPaymentMethods({
    tokenService: ports.deps.tokenService,
    spreadsheetPortFactory: {
      create: () => ({ getUniqueValues }),
    } as unknown as SettingsDestinationFlowDeps['spreadsheetPortFactory'],
  });
  const t = fileFixture(detector);
  t.f.setState({
    ...t.f.state(),
    currentState: 'SETTINGS_CATEGORIES',
    statePayload: {
      flowId: 'flow',
      sourceConfigId: 'config',
      origin,
      fileId: origin === 'file' ? 'candidate-file' : 'file',
      fileName: 'Gastos',
      sheetName: 'Nueva',
      proposalId: 'proposal',
      headerRowIndex: 1,
      accessVerifiedAt: new Date().toISOString(),
      preview: [{ index: 1, values: ['Pago', 'Amount', 'Category'] }],
      mappings: [
        { field: 'monto', columnIndex: 1, columnHeader: 'Amount' },
        { field: 'categoria', columnIndex: 2, columnHeader: 'Category' },
        ...(mapped ? [{ field: 'medio_pago', columnIndex: 0, columnHeader: 'Pago' }] : []),
      ],
      categories: [{ name: 'Food', subcategories: [] }],
    },
  });
  await t.presented();
  return { ...t, getUniqueValues };
}

describe('destination payment readiness and delivery', () => {
  it.each([
    { origin: 'file' as const, mapped: false, values: [] },
    { origin: 'sheet' as const, mapped: false, values: [] },
    { origin: 'file' as const, mapped: true, values: [] },
    { origin: 'sheet' as const, mapped: true, values: [] },
    { origin: 'file' as const, mapped: true, values: ['Visa'] },
    { origin: 'sheet' as const, mapped: true, values: ['Visa'] },
  ])(
    'presents one payment review with actual column readiness ($origin, $mapped, $values)',
    async ({ origin, mapped, values }) => {
      const t = await paymentReviewFixture(origin, mapped, values);
      const before = structuredClone(t.f.state().statePayload);
      t.sendMessage.mockClear();
      expect(await t.action('c')).toEqual({ status: 'advanced' });
      expect(t.sendMessage).not.toHaveBeenCalled();
      expect(t.f.state().statePayload).toMatchObject({
        stage: 'payment_methods',
        paymentColumnMapped: mapped,
        paymentMethods: values,
        mappings: before?.mappings,
      });
      if (mapped)
        expect(t.getUniqueValues).toHaveBeenCalledWith(
          origin === 'file' ? 'candidate-file' : 'file',
          0,
          'Nueva',
          2,
        );
      else expect(t.getUniqueValues).not.toHaveBeenCalled();
      await t.presented();
      const text = t.f.presenter.present.mock.calls.at(-1)![0].text;
      if (!mapped) {
        expect(text).toContain('solo en Gastto');
        expect(text).toContain('Volver otra vez');
        expect(text).toContain('revisar nuevamente');
      } else {
        expect(text).toContain('columna 1 (Pago)');
        expect(text).not.toContain('solo en Gastto');
        expect(text).toContain(values.length ? 'Visa' : 'No se encontraron medios de pago');
      }
      expect(text).toContain(origin === 'file' ? 'Activar esta planilla' : 'Activar esta hoja');
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each(['file', 'sheet'] as const)(
    'returns one typed read failure with unchanged candidate and live controls (%s)',
    async (origin) => {
      const t = await paymentReviewFixture(origin, true);
      const before = structuredClone(t.f.state());
      t.getUniqueValues.mockRejectedValueOnce(new Error('private provider details'));
      t.sendMessage.mockClear();
      const result = await t.action('c');
      expect(result.status).toBe('payment_read_failed');
      if (result.status !== 'payment_read_failed') throw new Error('Expected payment read failure');
      expect(result.text).toContain('Continuar revisión');
      expect(JSON.stringify(result)).not.toContain('private provider details');
      expect(JSON.stringify(result)).not.toContain('Escribí confirmar');
      expect(t.f.state()).toEqual(before);
      expect(t.sendMessage).not.toHaveBeenCalled();
      expect(t.activate).not.toHaveBeenCalled();
      expect(await t.action('c')).toEqual({ status: 'advanced' });
    },
  );
});

describe('destination payment recovery and catalog edits', () => {
  const editPayment = (t: Awaited<ReturnType<typeof paymentReviewFixture>>, rawMessage: string) =>
    t.f.run(() =>
      new DispatchSettingsInteraction(t.f.controls, t.flow).execute({
        ...t.f.input(),
        rawMessage,
        receivedAt: new Date().toISOString(),
        decision: { action: 'edit_settings_draft', kind: 'payment_methods' },
      }),
    );

  it.each(['file', 'sheet'] as const)(
    'edits only the catalog, with one delivered review and unchanged mappings (%s)',
    async (origin) => {
      const t = await paymentReviewFixture(origin, true, ['Visa']);
      await t.action('c');
      await t.presented();
      const mappings = structuredClone(t.f.state().statePayload?.mappings);
      t.sendMessage.mockClear();
      for (const [command, expected] of [
        ['agregar Efectivo', ['Visa', 'Efectivo']],
        ['renombrar Visa a Tarjeta', ['Tarjeta', 'Efectivo']],
        ['quitar Efectivo', ['Tarjeta']],
      ] as const) {
        const old = currentSettingsPresentation(t.f.state())!.reference;
        expect(await editPayment(t, command)).toEqual({ status: 'advanced' });
        expect(t.f.state().statePayload?.paymentMethods).toEqual(expected);
        expect(t.f.state().statePayload?.mappings).toEqual(mappings);
        expect(currentSettingsPresentation(t.f.state())).toBeNull();
        expect(
          await t.f.run(() =>
            t.flow.handleAction({
              ...t.f.input(),
              action: 'a',
              reference: old,
              receivedAt: new Date().toISOString(),
              sourceMessageId: 'old',
            }),
          ),
        ).toEqual({ status: 'stale_context' });
        const calls = t.f.presenter.present.mock.calls.length;
        await t.presented();
        expect(t.f.presenter.present.mock.calls.length).toBe(calls + 1);
      }
      const before = structuredClone(t.f.state());
      for (const command of ['quitar Inexistente', 'sin comando']) {
        expect(await editPayment(t, command)).toMatchObject({ status: 'edit_rejected' });
        expect(t.f.state()).toEqual(before);
      }
      expect(t.sendMessage).not.toHaveBeenCalled();
      expect(t.getUniqueValues).toHaveBeenCalledOnce();
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each([
    { mapped: true, metadata: undefined },
    { mapped: true, metadata: false },
    { mapped: false, metadata: undefined },
    { mapped: false, metadata: true },
  ])(
    'derives readiness from mappings for old or contradictory metadata ($mapped, $metadata)',
    async ({ mapped, metadata }) => {
      const t = await paymentReviewFixture('sheet', mapped);
      await t.action('c');
      const payload = { ...t.f.state().statePayload };
      if (metadata === undefined) delete payload.paymentColumnMapped;
      else payload.paymentColumnMapped = metadata;
      t.f.setState({ ...t.f.state(), statePayload: payload });
      const deadline = t.f.state().expiresAt;
      await t.presented();
      const text = t.f.presenter.present.mock.calls.at(-1)![0].text;
      expect(text.includes('columna 1 (Pago)')).toBe(mapped);
      expect(text.includes('solo en Gastto')).toBe(!mapped);
      expect(t.f.state().expiresAt).toEqual(deadline);
      expect(t.f.state().statePayload?.mappings).toEqual(payload.mappings);
    },
  );

  it.each(['file', 'sheet'] as const)(
    'requires downstream reviews after returning to add a payment column (%s)',
    async (origin) => {
      const t = await paymentReviewFixture(origin, false);
      await t.action('c');
      await t.presented();
      const final = currentSettingsPresentation(t.f.state())!.reference;
      await t.action('b');
      await t.presented();
      expect(currentSettingsPresentation(t.f.state())?.screen).toBe('categories');
      await t.action('b');
      await t.presented();
      expect(currentSettingsPresentation(t.f.state())?.screen).toBe('mapping');
      expect(t.f.state().statePayload).not.toHaveProperty('paymentMethods');
      const result = await t.f.run(() =>
        new DispatchSettingsInteraction(t.f.controls, t.flow).execute({
          ...t.f.input(),
          rawMessage: 'medio de pago columna 1',
          receivedAt: new Date().toISOString(),
          decision: { action: 'edit_settings_mapping', field: 'medio_pago', columnReference: '1' },
        }),
      );
      expect(result).toEqual({ status: 'advanced' });
      for (const key of ['categories', 'stage', 'paymentMethods', 'paymentColumnMapped'])
        expect(t.f.state().statePayload).not.toHaveProperty(key);
      await t.presented();
      expect(
        await t.f.run(() =>
          t.flow.handleAction({
            ...t.f.input(),
            action: 'a',
            reference: final,
            receivedAt: new Date().toISOString(),
            sourceMessageId: 'old-final',
          }),
        ),
      ).toEqual({ status: 'stale_context' });
      await t.action('c');
      await t.presented();
      expect(currentSettingsPresentation(t.f.state())?.screen).toBe('categories');
      expect(t.getUniqueValues).not.toHaveBeenCalled();
      await t.action('c');
      await t.presented();
      expect(currentSettingsPresentation(t.f.state())?.screen).toBe('payment');
      expect(t.getUniqueValues).toHaveBeenCalledWith(
        origin === 'file' ? 'candidate-file' : 'file',
        0,
        'Nueva',
        2,
      );
      expect(t.activate).not.toHaveBeenCalled();
    },
  );

  it.each(['detection', 'catalog'] as const)(
    'recovers after failed send/mark following %s without replay or renewed expiry',
    async (operation) => {
      for (const failure of ['send', 'mark'] as const) {
        const t = await paymentReviewFixture('file', true, ['Visa']);
        await t.action('c');
        if (operation === 'catalog') {
          await t.presented();
          await editPayment(t, 'agregar Efectivo');
        }
        const before = structuredClone(t.f.state());
        if (failure === 'send')
          t.f.presenter.present.mockResolvedValueOnce({
            status: 'failure',
            errorCode: 'test_failure',
          });
        else t.f.failMark();
        if (failure === 'send') expect(await t.presented()).toEqual({ status: 'delivery_failed' });
        else await expect(t.presented()).rejects.toThrow();
        expect(currentSettingsPresentation(t.f.state())).toBeNull();
        expect(t.f.state().statePayload?.mappings).toEqual(before.statePayload?.mappings);
        expect(t.f.state().statePayload?.paymentMethods).toEqual(
          before.statePayload?.paymentMethods,
        );
        t.f.failMark(false);
        expect(await t.presented()).toEqual({ status: 'presented' });
        expect(currentSettingsPresentation(t.f.state())?.actions).toEqual(['a', 'b', 'x']);
        expect(t.f.state().expiresAt).toEqual(before.expiresAt);
        expect(t.f.state().statePayload?.paymentMethods).toEqual(
          operation === 'catalog' ? ['Visa', 'Efectivo'] : ['Visa'],
        );
        expect(t.getUniqueValues).toHaveBeenCalledOnce();
        expect(t.activate).not.toHaveBeenCalled();
      }
    },
  );

  it.each(['lease', 'source'] as const)(
    'rejects payment-read completion after losing %s ownership',
    async (failure) => {
      const t = await paymentReviewFixture('file', true);
      const before = structuredClone(t.f.state());
      t.getUniqueValues.mockImplementationOnce(() => {
        if (failure === 'lease') t.f.loseLease();
        else t.f.config.sheetName = 'Changed';
        return Promise.resolve(['Visa']);
      });
      await expect(t.action('c')).rejects.toThrow();
      expect(t.f.state()).toEqual(before);
      expect(t.activate).not.toHaveBeenCalled();
      expect(t.sendMessage).not.toHaveBeenCalled();
    },
  );
});
