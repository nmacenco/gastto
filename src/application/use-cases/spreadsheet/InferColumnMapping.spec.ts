// LAYER: Application / Tests
// Unit tests for InferColumnMapping use case.
// Mocks all ports: OAuthAccessTokenProvider, ISpreadsheetConfigRepository,
// IColumnMappingRepository, ColumnInferencePort,
// MessagingOutputPort, TransitionConversationState.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  InferColumnMapping,
  type InferColumnMappingDeps,
  type InferColumnMappingInput,
} from './InferColumnMapping';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import { onboardingCopies } from '../../copies/onboarding.copies';
import { SpreadsheetError } from '../../../domain/errors/SpreadsheetError';

const mockTransitionExecute = vi.fn();
const mockSendMessage = vi.fn().mockResolvedValue({ status: 'success' });
const mockGetValidAccessToken = vi.fn();
const mockForceRefreshAccessToken = vi.fn();
const mockFindByUserId = vi.fn();
const mockUpsertMany = vi.fn();
const mockReplaceBySpreadsheetId = vi.fn();
const mockClearCorrectionState = vi.fn();
const mockInfer = vi.fn();
const mockLLMInfer = vi.fn();
const mockDetectHeaderRow = vi.fn();
const mockLLMDetectHeaderRow = vi.fn();

function buildMockDeps(overrides: Partial<InferColumnMappingDeps> = {}): InferColumnMappingDeps {
  return {
    oauthAccessTokenService: {
      getValidAccessToken: mockGetValidAccessToken,
      forceRefreshAccessToken: mockForceRefreshAccessToken,
    },
    spreadsheetConfigRepository: {
      findByUserId: mockFindByUserId,
    } as unknown as InferColumnMappingDeps['spreadsheetConfigRepository'],
    columnMappingRepository: {
      upsertMany: mockUpsertMany,
      replaceBySpreadsheetId: mockReplaceBySpreadsheetId,
    } as unknown as InferColumnMappingDeps['columnMappingRepository'],
    correctionStateRepository: {
      clear: mockClearCorrectionState,
    } as unknown as InferColumnMappingDeps['correctionStateRepository'],
    columnInferencePort: {
      infer: mockInfer,
    },
    llmColumnInferencePort: {
      infer: mockLLMInfer,
    },
    headerDetectionPort: {
      detectHeaderRow: mockDetectHeaderRow,
    },
    llmHeaderDetectionPort: {
      detectHeaderRow: mockLLMDetectHeaderRow,
    },
    messagingPort: { sendMessage: mockSendMessage },
    transitionState: {
      execute: mockTransitionExecute,
    } as unknown as TransitionConversationState,
    ...overrides,
  };
}

const baseInput: InferColumnMappingInput = {
  userId: 'user-123',
  externalId: '987654321',
  channel: 'telegram',
  statePayload: null,
};

const mockConfig = {
  id: 'config-1',
  userId: 'user-123',
  provider: 'google' as const,
  fileId: 'file-123',
  fileName: 'Mi Planilla',
  sheetName: 'Gastos',
  accessVerifiedAt: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
};

const mockPreview = {
  provider: 'google',
  fileId: 'file-123',
  sheetName: 'Gastos',
  rows: [
    { index: 1, values: ['Fecha', 'Monto', 'Categoria'] },
    { index: 2, values: ['01/01/2026', '100.50', 'Comida'] },
    { index: 3, values: ['02/01/2026', '200.75', 'Transporte'] },
  ],
};

const mockStatePayload = {
  selectedFileId: 'file-123',
  selectedFileName: 'Mi Planilla',
  selectedSheetName: 'Gastos',
  provider: 'google',
  preview: mockPreview,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockReplaceBySpreadsheetId.mockResolvedValue(undefined);
  mockClearCorrectionState.mockResolvedValue(undefined);
  mockGetValidAccessToken.mockResolvedValue({
    accessToken: 'decrypted-access-token',
    expiresAt: new Date(Date.now() + 3600_000),
    refreshed: false,
  });
  mockForceRefreshAccessToken.mockResolvedValue({
    accessToken: 'refreshed-access-token',
    expiresAt: new Date(Date.now() + 3600_000),
    refreshed: true,
  });
  mockFindByUserId.mockResolvedValue(mockConfig);
  mockUpsertMany.mockResolvedValue(undefined);
  mockDetectHeaderRow.mockResolvedValue(1);
  mockLLMDetectHeaderRow.mockResolvedValue(null);
  mockLLMInfer.mockResolvedValue({ mappings: [], noHeaderFound: false, unmappedFields: [] });
});

describe('InferColumnMapping', () => {
  describe('Scenario 1: High-confidence mapping', () => {
    it('sends proposal with emoji indicators and persists mappings', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockInfer).toHaveBeenCalledWith(
        ['Fecha', 'Monto', 'Categoria'],
        [
          ['01/01/2026', '100.50', 'Comida'],
          ['02/01/2026', '200.75', 'Transporte'],
        ],
      );
      expect(mockReplaceBySpreadsheetId).toHaveBeenCalledWith('config-1', [
        {
          GasttoField: 'fecha',
          columnIndex: 0,
          columnHeader: 'Fecha',
          inferred: true,
          confirmedAt: null,
        },
        {
          GasttoField: 'monto',
          columnIndex: 1,
          columnHeader: 'Monto',
          inferred: true,
          confirmedAt: null,
        },
        {
          GasttoField: 'categoria',
          columnIndex: 2,
          columnHeader: 'Categoria',
          inferred: true,
          confirmedAt: null,
        },
      ]);
      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.mappingProposalHighConfidence(
          [
            { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
            { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
            {
              gasttoField: 'categoria',
              columnIndex: 2,
              columnHeader: 'Categoria',
              confidence: 'alta',
            },
          ],
          [],
        ),
      );
      expect(mockTransitionExecute).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-123',
          targetState: 'ONBOARDING_MAPPING',
          payload: expect.objectContaining({
            proposalId: expect.any(String) as string,
            spreadsheetId: 'config-1',
            fileId: 'file-123',
            sheetName: 'Gastos',
            headerRowIndex: 1,
          }) as Record<string, unknown>,
        }),
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });
  });

  describe('bound onboarding controls', () => {
    it('persists the proposal before presenting its mapping buttons', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });
      const order: string[] = [];
      mockTransitionExecute.mockImplementationOnce(() => {
        order.push('persist');
        return Promise.resolve(undefined);
      });
      const present = vi.fn(() => {
        order.push('present');
        return Promise.resolve('presented' as const);
      });
      const useCase = new InferColumnMapping(buildMockDeps({ onboardingControls: { present } }));

      await useCase.execute({
        ...baseInput,
        statePayload: {
          ...mockStatePayload,
          onboardingPresentation: { version: 1, reference: 'abcdefghijklmnopqrstuv' },
        },
      });

      expect(order).toEqual(['persist', 'present']);
      expect(present).toHaveBeenCalledWith(expect.objectContaining({ screen: 'mapping' }));
      const transition = mockTransitionExecute.mock.calls[0]![0] as {
        payload: Record<string, unknown>;
      };
      expect(transition.payload).not.toHaveProperty('onboardingPresentation');
      expect(mockSendMessage).not.toHaveBeenCalled();
    });
  });

  describe('Scenario 2: Low-confidence mapping', () => {
    it('sends proposal with uncertainty indicator', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fcha', confidence: 'baja' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Mnto', confidence: 'baja' },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.mappingProposalLowConfidence(
          [
            { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fcha', confidence: 'baja' },
            { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Mnto', confidence: 'baja' },
          ],
          ['moneda', 'categoria', 'concepto', 'medio_pago', 'subcategoria'],
        ),
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });
  });

  describe('Scenario 3: No headers detected', () => {
    it('self-transitions with step no-header and sends no-header prompt', async () => {
      mockInfer.mockResolvedValue({
        mappings: [],
        noHeaderFound: true,
        unmappedFields: ['fecha', 'monto', 'categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith('987654321', onboardingCopies.noHeaderPrompt());
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_MAPPING',
        payload: {
          selectedFileId: 'file-123',
          selectedFileName: 'Mi Planilla',
          selectedSheetName: 'Gastos',
          provider: 'google',
          preview: mockPreview,
          step: 'no-header',
        },
      });
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });
  });

  describe('Scenario 4: Unmapped fields', () => {
    it('includes unmapped fields note in proposal message', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: ['categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.mappingProposalHighConfidence(
          [
            { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
            { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          ],
          ['moneda', 'categoria', 'concepto', 'medio_pago', 'subcategoria'],
        ),
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });
  });

  describe('Scenario 5: Multi-language headers', () => {
    it('recognizes English headers correctly', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Date', confidence: 'alta' },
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

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: {
          ...mockStatePayload,
          preview: {
            ...mockPreview,
            rows: [{ index: 1, values: ['Date', 'Amount', 'Category'] }],
          },
        },
      });

      expect(mockInfer).toHaveBeenCalledWith(['Date', 'Amount', 'Category'], []);
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });
  });

  describe('Hybrid rule-based + LLM inference', () => {
    it('does not call LLM inference when rule-based result is complete and high-confidence', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockLLMInfer).not.toHaveBeenCalled();
    });

    it('does not call LLM or block a category-only proposal when only subcategory is unmapped', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: ['subcategoria'],
      });

      const result = await new InferColumnMapping(buildMockDeps()).execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockLLMInfer).not.toHaveBeenCalled();
      expect(result.payload).toEqual(expect.objectContaining({ unmappedFields: ['subcategoria'] }));
      expect(result.message).toContain('Es opcional');
      expect(result.message).not.toContain('No estoy seguro');
      expect(result.payload).not.toEqual(expect.objectContaining({ step: 'no-header' }));
    });

    it('retains a mapped subcategory when merging required fields from the LLM', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          {
            gasttoField: 'subcategoria',
            columnIndex: 2,
            columnHeader: 'Subcategoría',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: ['monto', 'moneda', 'categoria', 'fecha', 'concepto', 'medio_pago'],
      });
      mockLLMInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: ['moneda', 'categoria', 'concepto', 'medio_pago'],
      });

      await new InferColumnMapping(buildMockDeps()).execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockReplaceBySpreadsheetId).toHaveBeenCalledWith(
        'config-1',
        expect.arrayContaining([
          expect.objectContaining({ GasttoField: 'subcategoria', columnIndex: 2 }),
        ]),
      );
    });

    it('falls back to LLM inference when rule-based result has unmapped fields', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: ['categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      mockLLMInfer.mockResolvedValue({
        mappings: [
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
          {
            gasttoField: 'concepto',
            columnIndex: 3,
            columnHeader: 'Descripción',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: ['medio_pago', 'moneda'],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockLLMInfer).toHaveBeenCalledWith(
        ['Fecha', 'Monto', 'Categoria'],
        [
          ['01/01/2026', '100.50', 'Comida'],
          ['02/01/2026', '200.75', 'Transporte'],
        ],
      );
      expect(mockReplaceBySpreadsheetId).toHaveBeenCalledWith(
        'config-1',
        expect.arrayContaining([
          expect.objectContaining({ GasttoField: 'fecha', columnIndex: 0 }),
          expect.objectContaining({ GasttoField: 'monto', columnIndex: 1 }),
          expect.objectContaining({ GasttoField: 'categoria', columnIndex: 2 }),
          expect.objectContaining({ GasttoField: 'concepto', columnIndex: 3 }),
        ]),
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('falls back to LLM inference when rule-based result has low-confidence mappings', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fcha', confidence: 'baja' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Mnto', confidence: 'baja' },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      mockLLMInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fcha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Mnto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockLLMInfer).toHaveBeenCalled();
      expect(mockReplaceBySpreadsheetId).toHaveBeenCalledWith('config-1', [
        expect.objectContaining({ GasttoField: 'fecha', columnIndex: 0 }),
        expect.objectContaining({ GasttoField: 'monto', columnIndex: 1 }),
      ]);
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('keeps high-confidence rule-based mappings when LLM disagrees', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: ['categoria'],
      });

      mockLLMInfer.mockResolvedValue({
        mappings: [
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
          {
            gasttoField: 'fecha',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      const replacement = mockReplaceBySpreadsheetId.mock.calls[0]![1] as Array<{
        GasttoField: string;
        columnIndex: number;
      }>;
      expect(replacement).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ GasttoField: 'fecha', columnIndex: 0 }),
          expect.objectContaining({ GasttoField: 'monto', columnIndex: 1 }),
          expect.objectContaining({ GasttoField: 'categoria', columnIndex: 2 }),
        ]),
      );
      expect(replacement).toHaveLength(3);
    });

    it('falls back to LLM inference when rule-based detects no header', async () => {
      mockInfer.mockResolvedValue({
        mappings: [],
        noHeaderFound: true,
        unmappedFields: ['fecha', 'monto', 'categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      mockLLMInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: ['categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockLLMInfer).toHaveBeenCalled();
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('sends no-header prompt when both rule-based and LLM detect no header', async () => {
      mockInfer.mockResolvedValue({
        mappings: [],
        noHeaderFound: true,
        unmappedFields: ['fecha', 'monto', 'categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      mockLLMInfer.mockResolvedValue({
        mappings: [],
        noHeaderFound: true,
        unmappedFields: ['fecha', 'monto', 'categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith('987654321', onboardingCopies.noHeaderPrompt());
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });
  });

  describe('Header row detection', () => {
    it('uses the header row returned by HeaderDetectionPort and passes later rows as samples', async () => {
      mockDetectHeaderRow.mockResolvedValue(5);
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const preview = {
        ...mockPreview,
        rows: [
          { index: 1, values: ['', '', ''] },
          { index: 2, values: ['', '', ''] },
          { index: 3, values: ['', '', ''] },
          { index: 4, values: ['', '', ''] },
          { index: 5, values: ['Fecha', 'Monto', 'Categoria'] },
          { index: 6, values: ['01/01/2026', '100.50', 'Comida'] },
          { index: 7, values: ['02/01/2026', '200.75', 'Transporte'] },
        ],
      };

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: { ...mockStatePayload, preview },
      });

      expect(mockDetectHeaderRow).toHaveBeenCalledWith(preview.rows);
      expect(mockInfer).toHaveBeenCalledWith(
        ['Fecha', 'Monto', 'Categoria'],
        [
          ['01/01/2026', '100.50', 'Comida'],
          ['02/01/2026', '200.75', 'Transporte'],
        ],
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('falls back to LLM header detection when rule-based detection cannot locate headers', async () => {
      mockDetectHeaderRow.mockResolvedValue(null);
      mockLLMDetectHeaderRow.mockResolvedValue(5);
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const preview = {
        ...mockPreview,
        rows: [
          { index: 1, values: ['', '', ''] },
          { index: 2, values: ['', '', ''] },
          { index: 3, values: ['', '', ''] },
          { index: 4, values: ['', '', ''] },
          { index: 5, values: ['Fecha', 'Monto', 'Categoria'] },
          { index: 6, values: ['01/01/2026', '100.50', 'Comida'] },
        ],
      };

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: { ...mockStatePayload, preview },
      });

      expect(mockDetectHeaderRow).toHaveBeenCalledWith(preview.rows);
      expect(mockLLMDetectHeaderRow).toHaveBeenCalledWith(preview.rows);
      expect(mockInfer).toHaveBeenCalledWith(
        ['Fecha', 'Monto', 'Categoria'],
        [['01/01/2026', '100.50', 'Comida']],
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('sends no-header prompt when both rule-based and LLM detection cannot locate headers', async () => {
      mockDetectHeaderRow.mockResolvedValue(null);
      mockLLMDetectHeaderRow.mockResolvedValue(null);

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockInfer).not.toHaveBeenCalled();
      expect(mockSendMessage).toHaveBeenCalledWith('987654321', onboardingCopies.noHeaderPrompt());
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_MAPPING',
        payload: {
          selectedFileId: 'file-123',
          selectedFileName: 'Mi Planilla',
          selectedSheetName: 'Gastos',
          provider: 'google',
          preview: mockPreview,
          step: 'no-header',
        },
      });
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('asks for the header row when row 1 produces a partial mapping', async () => {
      mockDetectHeaderRow.mockResolvedValue(1);
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: ['monto', 'categoria', 'concepto', 'medio_pago', 'moneda'],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith('987654321', onboardingCopies.noHeaderPrompt());
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_MAPPING',
        payload: {
          selectedFileId: 'file-123',
          selectedFileName: 'Mi Planilla',
          selectedSheetName: 'Gastos',
          provider: 'google',
          preview: mockPreview,
          step: 'no-header',
        },
      });
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('uses headerRowIndex from state payload and skips detection', async () => {
      mockDetectHeaderRow.mockResolvedValue(1);
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const preview = {
        ...mockPreview,
        rows: [
          { index: 1, values: ['', '', ''] },
          { index: 2, values: ['', '', ''] },
          { index: 3, values: ['', '', ''] },
          { index: 4, values: ['Fecha', 'Monto', 'Categoria'] },
          { index: 5, values: ['01/01/2026', '100.50', 'Comida'] },
          { index: 6, values: ['02/01/2026', '200.75', 'Transporte'] },
        ],
      };

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: { ...mockStatePayload, preview, headerRowIndex: 4 },
      });

      expect(mockDetectHeaderRow).not.toHaveBeenCalled();
      expect(mockLLMDetectHeaderRow).not.toHaveBeenCalled();
      expect(mockInfer).toHaveBeenCalledWith(
        ['Fecha', 'Monto', 'Categoria'],
        [
          ['01/01/2026', '100.50', 'Comida'],
          ['02/01/2026', '200.75', 'Transporte'],
        ],
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
    });

    it('falls back to detection when headerRowIndex in payload is not a number', async () => {
      mockDetectHeaderRow.mockResolvedValue(1);
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      await useCase.execute({
        ...baseInput,
        statePayload: { ...mockStatePayload, headerRowIndex: '4' },
      });

      expect(mockDetectHeaderRow).toHaveBeenCalled();
    });
  });

  describe('No-header step cleanup', () => {
    it('clears step no-header from payload when proposing mappings', async () => {
      mockInfer.mockResolvedValue({
        mappings: [
          { gasttoField: 'fecha', columnIndex: 0, columnHeader: 'Fecha', confidence: 'alta' },
          { gasttoField: 'monto', columnIndex: 1, columnHeader: 'Monto', confidence: 'alta' },
          {
            gasttoField: 'categoria',
            columnIndex: 2,
            columnHeader: 'Categoria',
            confidence: 'alta',
          },
        ],
        noHeaderFound: false,
        unmappedFields: [],
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: { ...mockStatePayload, step: 'no-header' },
      });

      expect(result.nextState).toBe('ONBOARDING_MAPPING');
      expect(result.payload).not.toHaveProperty('step');
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_MAPPING',
        payload: expect.not.objectContaining({ step: 'no-header' }) as Record<string, unknown>,
      });
    });
  });

  describe('Token errors', () => {
    it('sends reconnect message and transitions to ONBOARDING_START when token is missing', async () => {
      mockGetValidAccessToken.mockRejectedValue(
        new SpreadsheetError('No active token', { code: 'AUTH_ERROR' }),
      );

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
      expect(mockTransitionExecute).toHaveBeenCalledWith({
        userId: 'user-123',
        targetState: 'ONBOARDING_START',
        payload: { promptShown: true },
      });
      expect(result.nextState).toBe('ONBOARDING_START');
      expect(mockInfer).not.toHaveBeenCalled();
    });

    it('continues mapping when an expired token refreshes', async () => {
      mockGetValidAccessToken.mockResolvedValue({
        accessToken: 'refreshed-access-token',
        expiresAt: new Date(Date.now() + 3600_000),
        refreshed: true,
      });

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).not.toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
      expect(mockInfer).toHaveBeenCalledOnce();
    });

    it('sends reconnect message and transitions to ONBOARDING_START when token is revoked', async () => {
      mockGetValidAccessToken.mockRejectedValue(
        new SpreadsheetError('Revoked token', { code: 'AUTH_ERROR' }),
      );

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
      expect(result.nextState).toBe('ONBOARDING_START');
    });

    it('sends reconnect message and transitions to ONBOARDING_START when decryption fails', async () => {
      mockGetValidAccessToken.mockRejectedValue(
        new SpreadsheetError('Stored token cannot be decrypted', { code: 'AUTH_ERROR' }),
      );

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
      expect(result.nextState).toBe('ONBOARDING_START');
    });
  });

  describe('Missing spreadsheet config', () => {
    it('sends reconnect message and transitions to ONBOARDING_START when config is missing', async () => {
      mockFindByUserId.mockResolvedValue(null);

      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: mockStatePayload,
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
      expect(result.nextState).toBe('ONBOARDING_START');
    });
  });

  describe('Missing preview in payload', () => {
    it('sends reconnect message and transitions to ONBOARDING_START when preview is missing', async () => {
      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: {
          selectedFileId: 'file-123',
          selectedSheetName: 'Gastos',
          provider: 'google',
        },
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.reconnectAccount(),
      );
      expect(result.nextState).toBe('ONBOARDING_START');
      expect(mockInfer).not.toHaveBeenCalled();
    });

    it('returns a zero-row preview to sheet choice without header inference', async () => {
      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: {
          ...mockStatePayload,
          preview: { provider: 'google', fileId: 'file-123', sheetName: 'Gastos', rows: [] },
        },
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.emptySheetConfirm('Gastos'),
      );
      expect(result.nextState).toBe('ONBOARDING_SHEET');
      expect(mockDetectHeaderRow).not.toHaveBeenCalled();
      expect(mockInfer).not.toHaveBeenCalled();
    });

    it('returns blank row objects to sheet choice without header inference', async () => {
      const result = await new InferColumnMapping(buildMockDeps()).execute({
        ...baseInput,
        statePayload: {
          ...mockStatePayload,
          preview: { ...mockPreview, rows: [{ index: 1, values: ['', null, ' '] }] },
        },
      });
      expect(result.nextState).toBe('ONBOARDING_SHEET');
      expect(mockDetectHeaderRow).not.toHaveBeenCalled();
      expect(mockLLMDetectHeaderRow).not.toHaveBeenCalled();
      expect(mockReplaceBySpreadsheetId).not.toHaveBeenCalled();
    });
  });

  it.each([
    { name: 'title-only rows', rows: [{ index: 1, values: ['Resumen mensual'] }] },
    { name: 'data without headers', rows: [{ index: 1, values: ['2026-10-31', 12, 'Comida'] }] },
  ])('asks about a possible header only for nonempty $name', async ({ rows }) => {
    mockDetectHeaderRow.mockResolvedValue(null);
    mockLLMDetectHeaderRow.mockResolvedValue(null);
    const result = await new InferColumnMapping(buildMockDeps()).execute({
      ...baseInput,
      statePayload: { ...mockStatePayload, preview: { ...mockPreview, rows } },
    });
    expect(result.nextState).toBe('ONBOARDING_MAPPING');
    expect(mockSendMessage).toHaveBeenCalledWith('987654321', onboardingCopies.noHeaderPrompt());
    expect(mockDetectHeaderRow).toHaveBeenCalledOnce();
  });

  describe('Microsoft provider', () => {
    it('sends coming soon message and stays in ONBOARDING_MAPPING', async () => {
      const deps = buildMockDeps();
      const useCase = new InferColumnMapping(deps);
      const result = await useCase.execute({
        ...baseInput,
        statePayload: { provider: 'microsoft' },
      });

      expect(mockSendMessage).toHaveBeenCalledWith(
        '987654321',
        onboardingCopies.comingSoon('OneDrive'),
      );
      expect(result.nextState).toBe('ONBOARDING_MAPPING');
      expect(mockInfer).not.toHaveBeenCalled();
    });
  });
});
