// LAYER: Application / Tests
// Unit tests for CorrectExpenseUseCase.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import assert from 'node:assert/strict';
import { CorrectExpenseUseCase } from './CorrectExpenseUseCase';
import { ExpenseCorrectionState } from '../../../domain/value-objects/expense-correction-state';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import type { LLMPort } from '../../../domain/ports/services';
import type { CorrectExpenseOutcome } from './CorrectExpenseUseCase';
import type {
  ICategoryVocabularyRepository,
  IColumnMappingRepository,
  IExpenseRecordRepository,
  ISpreadsheetConfigRepository,
} from '../../../domain/ports/repositories';
import type { ICategoryClassifier } from '../../ports/in/categoryClassifier.port';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { ExtractedExpense } from '../../../domain/entities/ExpenseRecord';
import {
  ClassificationSelection,
  HierarchicalClassificationResult,
  SubcategoryClassificationSelection,
} from '../../../domain/value-objects/ClassificationResult';
import { CategoryVocabulary } from '../../../domain/entities/CategoryVocabulary';
import { ClassifyExpenseCategory } from './ClassifyExpenseCategory';
import { CategoryKeywordVocabulary } from '../../../domain/value-objects/CategoryKeywordVocabulary';
import { PaymentMethodCatalog } from '../../../domain/entities/PaymentMethodCatalog';

function buildExtractedExpense(overrides: Partial<ExtractedExpense> = {}): ExtractedExpense {
  return {
    monto: 12,
    moneda: 'EUR',
    categoriaRaw: 'Comida',
    subcategoriaRaw: null,
    fechaRaw: '2026-07-25',
    medioPago: null,
    confianzaCategoria: 'alta',
    confianzaSubcategoria: 'nula',
    ...overrides,
  };
}

function buildReviewPayload(overrides: Partial<ExpenseReviewPayload> = {}): ExpenseReviewPayload {
  return {
    extracted: buildExtractedExpense(),
    rawMessage: 'Cafe 12 EUR',
    resolvedDate: '2026-07-25',
    resolvedCategory: 'Comida',
    resolvedCategoryId: null,
    categoryStatus: 'confirmed',
    ...overrides,
  };
}

function buildCorrectionState(
  payload: ExpenseReviewPayload = buildReviewPayload(),
  cycles = 0,
): ExpenseCorrectionState {
  return ExpenseCorrectionState.create(payload, cycles);
}

function getPayload(outcome: CorrectExpenseOutcome): ExpenseReviewPayload {
  assert('payload' in outcome, `unexpected outcome status: ${outcome.status}`);
  return outcome.payload;
}

function buildDeps(
  overrides: {
    realClassifier?: ICategoryClassifier;
    interpretCorrection?: ReturnType<typeof vi.fn<LLMPort['interpretCorrection']>>;
    classifier?: ReturnType<typeof vi.fn<ICategoryClassifier['execute']>>;
    findAverageAmountByUserId?: ReturnType<
      typeof vi.fn<IExpenseRecordRepository['findAverageAmountByUserId']>
    >;
    findByUserId?: ReturnType<typeof vi.fn<ISpreadsheetConfigRepository['findByUserId']>>;
    findCategoryVocabulary?: ReturnType<
      typeof vi.fn<ICategoryVocabularyRepository['findBySpreadsheetId']>
    >;
    transition?: ReturnType<typeof vi.fn<TransitionConversationState['execute']>>;
    paymentCatalog?: PaymentMethodCatalog | null;
    columnMappings?: Awaited<ReturnType<IColumnMappingRepository['findBySpreadsheetId']>>;
  } = {},
) {
  const interpretCorrectionMock: ReturnType<typeof vi.fn<LLMPort['interpretCorrection']>> =
    overrides.interpretCorrection ??
    vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['monto'],
      monto: 15,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: null,
      fechaRaw: null,
    });

  const classifierMock: ReturnType<typeof vi.fn<ICategoryClassifier['execute']>> =
    overrides.classifier ??
    vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(HierarchicalClassificationResult.none());

  const findAverageAmountByUserIdMock: ReturnType<
    typeof vi.fn<IExpenseRecordRepository['findAverageAmountByUserId']>
  > =
    overrides.findAverageAmountByUserId ??
    vi.fn<IExpenseRecordRepository['findAverageAmountByUserId']>().mockResolvedValue(null);

  const findByUserIdMock: ReturnType<typeof vi.fn<ISpreadsheetConfigRepository['findByUserId']>> =
    overrides.findByUserId ??
    vi.fn<ISpreadsheetConfigRepository['findByUserId']>().mockResolvedValue({
      id: 'sheet-1',
      userId: 'user-123',
      provider: 'google',
      fileId: 'file-1',
      fileName: 'Gastos.xlsx',
      sheetName: 'Gastos',
      isActive: true,
      headerRowIndex: null,
      accessVerifiedAt: new Date(),
      categoriesConfirmedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

  const findCategoryVocabularyMock: ReturnType<
    typeof vi.fn<ICategoryVocabularyRepository['findBySpreadsheetId']>
  > =
    overrides.findCategoryVocabulary ??
    vi.fn<ICategoryVocabularyRepository['findBySpreadsheetId']>().mockResolvedValue(
      new CategoryVocabulary(
        'sheet-1',
        [
          { id: 'cat-1', name: 'Comida', normalizedName: 'comida' },
          { id: 'cat-2', name: 'Transporte', normalizedName: 'transporte' },
        ],
        [
          {
            id: 'sub-1',
            categoryId: 'cat-1',
            name: 'Restaurante',
            normalizedName: 'restaurante',
          },
          {
            id: 'sub-2',
            categoryId: 'cat-1',
            name: 'Supermercado',
            normalizedName: 'supermercado',
          },
          {
            id: 'sub-3',
            categoryId: 'cat-2',
            name: 'Peajes',
            normalizedName: 'peajes',
          },
        ],
      ),
    );

  const transitionMock: ReturnType<typeof vi.fn<TransitionConversationState['execute']>> =
    overrides.transition ??
    vi.fn<TransitionConversationState['execute']>().mockResolvedValue({
      status: 'updated',
      state: {
        userId: 'user-123',
        revision: '1',
        currentState: 'EXPENSE_REVIEW',
        statePayload: null,
        expiresAt: null,
        enteredAt: new Date(),
        updatedAt: new Date(),
      },
    });

  const llm = {
    extractExpense: vi.fn(),
    generateResponse: vi.fn(),
    interpretCorrection: interpretCorrectionMock,
  } as unknown as LLMPort;
  const classifier = { execute: classifierMock } as unknown as ICategoryClassifier;
  const expenseRepo = {
    findAverageAmountByUserId: findAverageAmountByUserIdMock,
  } as unknown as IExpenseRecordRepository;
  const spreadsheetConfigRepo = {
    findByUserId: findByUserIdMock,
  } as unknown as ISpreadsheetConfigRepository;
  const categoryVocabularyRepo = {
    findBySpreadsheetId: findCategoryVocabularyMock,
  } as unknown as ICategoryVocabularyRepository;
  const transitionState = { execute: transitionMock } as unknown as TransitionConversationState;

  return {
    useCase: new CorrectExpenseUseCase(
      {
        llm,
        classifier: overrides.realClassifier ?? classifier,
        expenseRepo,
        spreadsheetConfigRepo,
        categoryVocabularyRepo,
        columnMappingRepo: {
          findBySpreadsheetId: vi.fn().mockResolvedValue(overrides.columnMappings ?? []),
        } as unknown as IColumnMappingRepository,
        paymentCatalogRepo: {
          findBySpreadsheetId: vi.fn().mockResolvedValue(overrides.paymentCatalog ?? null),
        },
        transitionState,
      },
      10,
    ),
    interpretCorrectionMock,
    classifierMock,
    findAverageAmountByUserIdMock,
    findByUserIdMock,
    findCategoryVocabularyMock,
    transitionMock,
  };
}

describe('CorrectExpenseUseCase', () => {
  it.each([4, 5])(
    'counts unresolved hierarchy at the five-cycle boundary (%s prior)',
    async (cycles) => {
      const { useCase, transitionMock } = buildDeps({
        interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
          intent: 'correction',
          changedFields: ['categoria', 'subcategoria'],
          monto: null,
          moneda: null,
          categoriaRaw: 'Mascotas',
          subcategoriaRaw: 'Supermercado',
          fechaRaw: null,
        }),
      });
      const state = buildCorrectionState(buildReviewPayload(), cycles);
      const result = await useCase.execute({
        userId: 'user-123',
        channel: 'telegram',
        intentMode: 'validated_correction',
        state,
        rawMessage: 'categoría Mascotas y subcategoría Supermercado',
      });
      if (cycles === 4)
        expect(result).toMatchObject({
          status: 'unresolved_category',
          correctionCycles: 5,
          payload: { correctionCycles: 5 },
        });
      else expect(result).toEqual({ status: 'cycle_limit', payload: state.payload });
      expect(state.correctionCycles).toBe(cycles);
      expect(transitionMock).not.toHaveBeenCalled();
    },
  );

  it('persists explicit child intent and counts the originating multi-field correction once', async () => {
    const { useCase, interpretCorrectionMock, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['monto', 'moneda', 'categoria', 'subcategoria', 'fecha', 'medio_pago'],
        monto: 35,
        moneda: 'USD',
        categoriaRaw: 'AlimentosNuevos',
        subcategoriaRaw: ' Supermercado ',
        fechaRaw: '2026-12-03',
        medioPago: 'tarjeta',
      }),
    });
    expect(
      await useCase.execute({
        userId: 'user-123',
        channel: 'telegram',
        intentMode: 'validated_correction',
        rawMessage:
          'eran 35 USD el 2026-12-03 con tarjeta, categoría AlimentosNuevos y subcategoría Supermercado',
        state: buildCorrectionState(),
      }),
    ).toMatchObject({
      status: 'unresolved_category',
      pendingHierarchy: { version: 1, requestedSubcategory: 'Supermercado' },
      correctionCycles: 1,
      payload: {
        extracted: { monto: 35, moneda: 'USD', medioPago: 'tarjeta' },
        resolvedDate: '2026-12-03',
      },
    });
    expect(interpretCorrectionMock).toHaveBeenCalledTimes(1);
    expect(transitionMock).not.toHaveBeenCalled();
  });

  it('offers a named missing category without mutating the review, preserving other corrections', async () => {
    const { useCase, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['monto', 'categoria'],
        monto: 25,
        moneda: null,
        categoriaRaw: 'Mascotas',
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    });
    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: '25 EUR, categoría: Mascotas',
      state: buildCorrectionState(),
      channel: 'telegram',
      intentMode: 'infer',
    });
    expect(result).toMatchObject({
      status: 'unresolved_category',
      attemptedName: 'Mascotas',
      sourceConfigId: 'sheet-1',
      payload: { extracted: { monto: 25 } },
    });
    expect(transitionMock).not.toHaveBeenCalled();
  });

  it('surfaces a suggested existing category separately from the requested new name', async () => {
    const { useCase } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['categoria'],
        monto: null,
        moneda: null,
        categoriaRaw: 'Mascotas',
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
      classifier: vi
        .fn<ICategoryClassifier['execute']>()
        .mockResolvedValue(
          HierarchicalClassificationResult.create(
            ClassificationSelection.fallback('cat-1', 'Comida'),
          ),
        ),
    });
    expect(
      await useCase.execute({
        userId: 'user-123',
        rawMessage: 'categoría: Mascotas',
        state: buildCorrectionState(),
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).toMatchObject({
      status: 'unresolved_category',
      attemptedName: 'Mascotas',
      suggestedName: 'Comida',
    });
  });

  it('does not offer creation from a category name supplied only by the model', async () => {
    const { useCase } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['categoria'],
        monto: null,
        moneda: null,
        categoriaRaw: 'Mascotas',
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    });
    expect(
      await useCase.execute({
        userId: 'user-123',
        rawMessage: 'cambiá la categoría',
        state: buildCorrectionState(),
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).toEqual({ status: 'not_interpretable' });
  });

  it('applies an amount and unknown payment correction in one unsavable review', async () => {
    const catalog = new PaymentMethodCatalog('sheet-1', [
      { id: 'visa-id', name: 'Visa', normalizedName: 'visa', isActive: true },
    ]);
    const suggestion = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['monto', 'medio_pago'],
      monto: 15,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: null,
      fechaRaw: null,
      medioPago: 'Mastercard',
    });
    const { useCase, transitionMock } = buildDeps({
      paymentCatalog: catalog,
      interpretCorrection: suggestion,
    });
    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'fueron 15 con Mastercard',
      state: buildCorrectionState(),
      channel: 'telegram',
      intentMode: 'infer',
    });
    expect(getPayload(result)).toMatchObject({
      extracted: { monto: 15, medioPago: 'Mastercard' },
      paymentMethodSelection: {
        status: 'unresolved',
        unresolvedRaw: 'Mastercard',
        sourceConfigId: 'sheet-1',
      },
    });
    expect(transitionMock).toHaveBeenCalledOnce();
  });

  it('clears a payment explicitly while preserving other reviewed fields', async () => {
    const suggestion = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['medio_pago'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: null,
      fechaRaw: null,
      medioPago: null,
    });
    const { useCase } = buildDeps({
      paymentCatalog: new PaymentMethodCatalog('sheet-1'),
      interpretCorrection: suggestion,
    });
    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'sin medio de pago',
      state: buildCorrectionState(),
      channel: 'telegram',
      intentMode: 'infer',
    });
    expect(getPayload(result)).toMatchObject({
      extracted: { monto: 12, medioPago: null },
      paymentMethodSelection: { status: 'none', canonicalName: null },
    });
  });
  it.each([
    ['corregir categoria: gastos diarios', 'corrected'],
    ['corregir categoria: no es gastos diarios', 'not_interpretable'],
    ['corregir categoria: gastos diarios o gastos', 'not_interpretable'],
  ])(
    'resolves missing provider targets with the real classifier: %s',
    async (rawMessage, status) => {
      const categories = [
        { id: 'general', name: 'Gastos', normalizedName: 'gastos' },
        { id: 'daily', name: 'Gastos diarios', normalizedName: 'gastos diarios' },
      ];
      const vocabulary = new CategoryVocabulary('sheet-1', categories);
      const findCategoryVocabulary = vi
        .fn<ICategoryVocabularyRepository['findBySpreadsheetId']>()
        .mockResolvedValue(vocabulary);
      const fallback = vi.fn().mockResolvedValue(null);
      const classifier = new ClassifyExpenseCategory(
        {
          findByUserId: () =>
            Promise.resolve(
              CategoryKeywordVocabulary.createBase().withUserCategories(
                categories.map((category) => category.name),
              ),
            ),
        },
        { findBySpreadsheetId: findCategoryVocabulary, save: vi.fn() },
        { findClosest: fallback },
        { findClosest: () => null },
        0.6,
      );
      const { useCase, transitionMock } = buildDeps({
        realClassifier: classifier,
        findCategoryVocabulary,
        interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
          intent: 'correction',
          changedFields: ['categoria'],
          categoriaRaw: null,
          subcategoriaRaw: null,
          monto: null,
          moneda: null,
          fechaRaw: null,
        }),
      });
      const state = buildCorrectionState();
      const before = structuredClone(state.toPayload());
      const result = await useCase.execute({
        userId: 'user-123',
        rawMessage,
        state,
        channel: 'telegram',
        intentMode: 'infer',
      });

      expect(result.status).toBe(status);
      expect(state.toPayload()).toEqual(before);
      expect(fallback).not.toHaveBeenCalled();
      if (status === 'corrected') {
        expect(getPayload(result)).toMatchObject({
          resolvedCategoryId: 'daily',
          resolvedCategory: 'Gastos diarios',
          extracted: { categoriaRaw: 'Gastos diarios' },
        });
        expect(transitionMock).toHaveBeenCalledOnce();
      } else {
        expect(transitionMock).not.toHaveBeenCalled();
      }
    },
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('updates amount when the user corrects it', async () => {
    const { useCase, transitionMock } = buildDeps();
    const state = buildCorrectionState();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    const payload = getPayload(result);
    expect(payload.extracted.monto).toBe(15);
    expect(payload.extracted.moneda).toBe('EUR');
    expect(transitionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        targetState: 'EXPENSE_REVIEW',
      }),
    );
  });

  it('updates currency while preserving the original expense context', async () => {
    const { useCase, interpretCorrectionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['moneda'],
        monto: null,
        moneda: 'USD',
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    });
    const state = buildCorrectionState(
      buildReviewPayload({
        rawMessage: 'Almuerzo 12 EUR',
        resolvedDate: '2026-07-25',
      }),
    );

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'en realidad fueron dólares',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    const payload = getPayload(result);
    expect(payload.extracted.moneda).toBe('USD');
    expect(payload.rawMessage).toBe('Almuerzo 12 EUR');
    expect(payload.resolvedDate).toBe('2026-07-25');
    expect(interpretCorrectionMock).toHaveBeenCalledWith(
      'en realidad fueron dólares',
      state.payload.extracted,
      expect.any(Object),
    );
  });

  it('preserves queued-batch progress across a successful correction', async () => {
    const { useCase } = buildDeps();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state: buildCorrectionState(buildReviewPayload({ queueRegisteredCount: 2 })),
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    expect(getPayload(result).queueRegisteredCount).toBe(2);
  });

  it('updates category through the classifier', async () => {
    const { useCase, classifierMock, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['categoria'],
        monto: null,
        moneda: null,
        categoriaRaw: 'transporte',
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
      classifier: vi
        .fn<ICategoryClassifier['execute']>()
        .mockResolvedValue(
          HierarchicalClassificationResult.create(
            ClassificationSelection.confirmed('cat-2', 'Transporte'),
          ),
        ),
    });
    const state = buildCorrectionState();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'ponlo en transporte',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    const payload = getPayload(result);
    expect(payload.resolvedCategory).toBe('Transporte');
    expect(payload.categoryStatus).toBe('confirmed');
    expect(classifierMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        rawMessage: 'ponlo en transporte',
        llmCategory: 'transporte',
        llmConfidence: 'alta',
        llmSubcategory: null,
        llmSubcategoryConfidence: 'nula',
      }),
    );
    expect(transitionMock).toHaveBeenCalledWith(
      expect.objectContaining({ targetState: 'EXPENSE_REVIEW' }),
    );
  });

  it('does not present an unresolved category correction as successful', async () => {
    const { useCase, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['categoria'],
        monto: null,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
      classifier: vi
        .fn<ICategoryClassifier['execute']>()
        .mockResolvedValue(HierarchicalClassificationResult.none()),
    });

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'corregir categoria: desconocida',
      state: buildCorrectionState(),
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result).toEqual({ status: 'not_interpretable' });
    expect(transitionMock).not.toHaveBeenCalled();
  });

  it.each(['2026-11-31', 'unsupported'])(
    'preserves the existing review on invalid correction %s',
    async (fechaRaw) => {
      const { useCase, transitionMock } = buildDeps({
        interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
          intent: 'correction',
          changedFields: ['fecha'],
          monto: null,
          moneda: null,
          categoriaRaw: null,
          subcategoriaRaw: null,
          fechaRaw,
        }),
      });
      const state = buildCorrectionState();
      await expect(
        useCase.execute({
          userId: 'user-123',
          rawMessage: 'cambiar fecha',
          state,
          channel: 'telegram',
          intentMode: 'infer',
        }),
      ).rejects.toMatchObject({ code: 'EXPENSE_DATE_INVALID' });
      expect(transitionMock).not.toHaveBeenCalled();
      expect(state.payload.resolvedDate).toBe('2026-07-25');
    },
  );

  it('updates date to previous day when the user says "ayer"', async () => {
    const { useCase, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['fecha'],
        monto: null,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: 'ayer',
      }),
    });
    const state = buildCorrectionState();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'fue ayer',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    const expectedYesterday = new Date();
    expectedYesterday.setDate(expectedYesterday.getDate() - 1);
    expect(getPayload(result).resolvedDate).toBe(
      [
        expectedYesterday.getFullYear(),
        String(expectedYesterday.getMonth() + 1).padStart(2, '0'),
        String(expectedYesterday.getDate()).padStart(2, '0'),
      ].join('-'),
    );
    expect(transitionMock).toHaveBeenCalledWith(
      expect.objectContaining({ targetState: 'EXPENSE_REVIEW' }),
    );
  });

  it('updates multiple fields in a single execution', async () => {
    const { useCase, classifierMock, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['monto', 'categoria'],
        monto: 15,
        moneda: null,
        categoriaRaw: 'transporte',
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
      classifier: vi
        .fn<ICategoryClassifier['execute']>()
        .mockResolvedValue(
          HierarchicalClassificationResult.create(
            ClassificationSelection.confirmed('cat-2', 'Transporte'),
          ),
        ),
    });
    const state = buildCorrectionState();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15 y es transporte',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    const payload = getPayload(result);
    expect(payload.extracted.monto).toBe(15);
    expect(payload.resolvedCategory).toBe('Transporte');
    expect(classifierMock).toHaveBeenCalledTimes(1);
    expect(transitionMock).toHaveBeenCalledTimes(1);
  });

  it('returns not_interpretable for unrelated messages and does not transition', async () => {
    const { useCase, transitionMock, interpretCorrectionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'unrelated',
        changedFields: [],
        monto: null,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    });
    const state = buildCorrectionState();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'uh-huh',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('not_interpretable');
    expect(transitionMock).not.toHaveBeenCalled();
    expect(interpretCorrectionMock).toHaveBeenCalledWith(
      'uh-huh',
      state.payload.extracted,
      expect.any(Object),
    );
  });

  it('returns new_expense without changing the correction state', async () => {
    const { useCase, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'new_expense',
        changedFields: [],
        monto: null,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    });
    const state = buildCorrectionState();

    await expect(
      useCase.execute({
        userId: 'user-123',
        rawMessage: 'Taxi 12 EUR',
        state,
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).resolves.toEqual({ status: 'new_expense' });

    expect(transitionMock).not.toHaveBeenCalled();
  });

  it('does not redirect a validated correction when field extraction says new expense', async () => {
    const { useCase, transitionMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'new_expense',
        changedFields: [],
        monto: null,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
    });

    await expect(
      useCase.execute({
        userId: 'user-123',
        rawMessage: 'sí, pero cambia el importe a 25',
        state: buildCorrectionState(),
        channel: 'telegram',
        intentMode: 'validated_correction',
      }),
    ).resolves.toEqual({ status: 'not_interpretable' });
    expect(transitionMock).not.toHaveBeenCalled();
  });

  it('applies a parent and child correction atomically with one classifier call', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['categoria', 'subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: 'Transporte',
      subcategoriaRaw: 'Peajes',
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-2', 'Transporte'),
          SubcategoryClassificationSelection.confirmed('sub-3', 'Peajes', 'cat-2'),
        ),
      );
    const { useCase, classifierMock, transitionMock } = buildDeps({
      interpretCorrection,
      classifier,
    });
    const state = buildCorrectionState(
      buildReviewPayload({
        resolvedCategory: 'Comida',
        resolvedCategoryId: 'cat-1',
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'sub-1',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
      }),
    );

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'es Transporte, subcategoría Peajes',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    expect(getPayload(result)).toEqual(
      expect.objectContaining({
        resolvedCategory: 'Transporte',
        resolvedCategoryId: 'cat-2',
        resolvedSubcategory: 'Peajes',
        resolvedSubcategoryId: 'sub-3',
        subcategoryStatus: 'confirmed',
      }),
    );
    expect(getPayload(result).extracted).toEqual(
      expect.objectContaining({
        categoriaRaw: 'Transporte',
        subcategoriaRaw: 'Peajes',
        confianzaSubcategoria: 'alta',
      }),
    );
    expect(classifierMock).toHaveBeenCalledOnce();
    expect(classifierMock).toHaveBeenCalledWith(
      expect.objectContaining({
        llmCategory: 'Transporte',
        llmSubcategory: 'Peajes',
        llmSubcategoryConfidence: 'alta',
      }),
    );
    expect(transitionMock).toHaveBeenCalledOnce();
  });

  it('rejects an invalid combined child atomically and preserves the complete state', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['monto', 'categoria', 'subcategoria'],
      monto: 99,
      moneda: null,
      categoriaRaw: 'Transporte',
      subcategoriaRaw: 'Restaurante',
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-2', 'Transporte'),
        ),
      );
    const { useCase, transitionMock, findAverageAmountByUserIdMock } = buildDeps({
      interpretCorrection,
      classifier,
    });
    const payload = buildReviewPayload({
      resolvedCategoryId: 'cat-1',
      resolvedSubcategory: 'Restaurante',
      resolvedSubcategoryId: 'sub-1',
      subcategoryStatus: 'confirmed',
      subcategoryEnabled: true,
      pendingHighAmountConfirmation: true,
      queueRegisteredCount: 2,
      immediateUndoExpenseId: 'expense-previous',
    });
    const state = buildCorrectionState(payload, 4);
    const snapshot = state.toPayload();

    await expect(
      useCase.execute({
        userId: 'user-123',
        rawMessage: 'fueron 99, Transporte, Restaurante',
        state,
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).resolves.toMatchObject({
      status: 'unresolved_subcategory',
      parentCategoryId: 'cat-2',
      parentCategoryName: 'Transporte',
      attemptedName: 'Restaurante',
      candidates: ['Peajes'],
      payload: {
        extracted: { monto: 99, subcategoriaRaw: null, confianzaSubcategoria: 'nula' },
        resolvedCategoryId: 'cat-2',
        resolvedSubcategoryId: null,
      },
    });

    expect(state.toPayload()).toEqual(snapshot);
    expect(transitionMock).not.toHaveBeenCalled();
    expect(findAverageAmountByUserIdMock).toHaveBeenCalledOnce();
  });

  it('resolves a child-only correction under the current active parent', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: 'Restaurante',
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-1', 'Comida'),
          SubcategoryClassificationSelection.confirmed('sub-1', 'Restaurante', 'cat-1'),
        ),
      );
    const { useCase, classifierMock } = buildDeps({ interpretCorrection, classifier });
    const state = buildCorrectionState(
      buildReviewPayload({
        resolvedCategoryId: 'cat-1',
        subcategoryEnabled: true,
      }),
    );

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'la subcategoría es Restaurante',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('corrected');
    expect(getPayload(result).resolvedSubcategoryId).toBe('sub-1');
    expect(classifierMock).toHaveBeenCalledWith(
      expect.objectContaining({ llmCategory: 'Comida', llmSubcategory: 'Restaurante' }),
    );
  });

  it('rejects a child-only correction when the stored parent is stale', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: 'Restaurante',
      fechaRaw: null,
    });
    const { useCase, classifierMock, transitionMock } = buildDeps({ interpretCorrection });
    const state = buildCorrectionState(
      buildReviewPayload({
        resolvedCategory: 'Archivada',
        resolvedCategoryId: 'cat-stale',
        subcategoryEnabled: true,
      }),
      3,
    );

    await expect(
      useCase.execute({
        userId: 'user-123',
        rawMessage: 'la subcategoría es Restaurante',
        state,
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).resolves.toEqual({
      status: 'invalid_subcategory',
      parentCategory: 'Archivada',
      attemptedSubcategory: 'Restaurante',
      allowedSubcategories: [],
    });
    expect(classifierMock).not.toHaveBeenCalled();
    expect(transitionMock).not.toHaveBeenCalled();
    expect(state.correctionCycles).toBe(3);
  });

  it('rejects an equal-named child resolved under a different parent', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: 'Común',
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-1', 'Comida'),
          SubcategoryClassificationSelection.confirmed('sub-other', 'Común', 'cat-2'),
        ),
      );
    const { useCase, transitionMock } = buildDeps({ interpretCorrection, classifier });
    const state = buildCorrectionState(
      buildReviewPayload({ resolvedCategoryId: 'cat-1', subcategoryEnabled: true }),
    );

    await expect(
      useCase.execute({
        userId: 'user-123',
        rawMessage: 'la subcategoría es Común',
        state,
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).resolves.toMatchObject({
      status: 'unresolved_subcategory',
      parentCategoryId: 'cat-1',
      parentCategoryName: 'Comida',
      attemptedName: 'Común',
      candidates: ['Restaurante', 'Supermercado'],
    });
    expect(transitionMock).not.toHaveBeenCalled();
  });

  it('returns an empty allowed-child list for an active parent without children', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['categoria', 'subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: 'Otros',
      subcategoriaRaw: 'Varios',
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-other', 'Otros'),
        ),
      );
    const vocabulary = new CategoryVocabulary('sheet-1', [
      { id: 'cat-other', name: 'Otros', normalizedName: 'otros' },
    ]);
    const { useCase } = buildDeps({
      interpretCorrection,
      classifier,
      findCategoryVocabulary: vi
        .fn<ICategoryVocabularyRepository['findBySpreadsheetId']>()
        .mockResolvedValue(vocabulary),
    });
    const state = buildCorrectionState(
      buildReviewPayload({ resolvedCategoryId: 'cat-1', subcategoryEnabled: true }),
    );

    await expect(
      useCase.execute({
        userId: 'user-123',
        rawMessage: 'Otros, Varios',
        state,
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).resolves.toMatchObject({
      status: 'unresolved_subcategory',
      parentCategoryId: 'cat-other',
      parentCategoryName: 'Otros',
      attemptedName: 'Varios',
      candidates: [],
    });
  });

  it('reports whether the child column is confirmed when offering an unknown child', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: 'Delivery',
      fechaRaw: null,
    });
    const { useCase } = buildDeps({
      interpretCorrection,
      classifier: vi
        .fn<ICategoryClassifier['execute']>()
        .mockResolvedValue(
          HierarchicalClassificationResult.create(
            ClassificationSelection.confirmed('cat-1', 'Comida'),
          ),
        ),
      columnMappings: [
        {
          id: 'mapping-1',
          spreadsheetId: 'sheet-1',
          GasttoField: 'subcategoria',
          columnIndex: 5,
          columnHeader: 'Subcategoría',
          inferred: false,
          confirmedAt: new Date(),
        },
      ],
    });
    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'subcategoría Delivery',
      state: buildCorrectionState(buildReviewPayload({ resolvedCategoryId: 'cat-1' })),
      channel: 'telegram',
      intentMode: 'infer',
    });
    expect(result).toMatchObject({
      status: 'unresolved_subcategory',
      parentCategoryId: 'cat-1',
      subcategoryColumnMapped: true,
    });
  });

  it('does not offer child creation beneath a classifier-inferred different parent', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['subcategoria'],
      monto: null,
      moneda: null,
      categoriaRaw: null,
      subcategoriaRaw: 'Delivery',
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-2', 'Transporte'),
        ),
      );
    const { useCase } = buildDeps({ interpretCorrection, classifier });
    expect(
      await useCase.execute({
        userId: 'user-123',
        rawMessage: 'subcategoría Delivery',
        state: buildCorrectionState(buildReviewPayload({ resolvedCategoryId: 'cat-1' })),
        channel: 'telegram',
        intentMode: 'infer',
      }),
    ).toEqual({
      status: 'invalid_subcategory',
      parentCategory: 'Comida',
      attemptedSubcategory: 'Delivery',
      allowedSubcategories: ['Restaurante', 'Supermercado'],
    });
  });

  it('preserves a child on category-only correction only when its stable ID belongs to the parent', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['categoria'],
      monto: null,
      moneda: null,
      categoriaRaw: 'Comida',
      subcategoriaRaw: null,
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-1', 'Comida'),
        ),
      );
    const { useCase } = buildDeps({ interpretCorrection, classifier });
    const state = buildCorrectionState(
      buildReviewPayload({
        resolvedCategoryId: 'cat-1',
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'sub-1',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
        extracted: buildExtractedExpense({
          subcategoriaRaw: 'Restaurante',
          confianzaSubcategoria: 'alta',
        }),
      }),
    );

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'la categoría es Comida',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(getPayload(result)).toEqual(
      expect.objectContaining({
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'sub-1',
        subcategoryStatus: 'confirmed',
      }),
    );
    expect(getPayload(result).extracted.confianzaSubcategoria).toBe('alta');
  });

  it('clears a child to canonical no-child values when changing to another parent', async () => {
    const interpretCorrection = vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
      intent: 'correction',
      changedFields: ['categoria'],
      monto: null,
      moneda: null,
      categoriaRaw: 'Transporte',
      subcategoriaRaw: null,
      fechaRaw: null,
    });
    const classifier = vi
      .fn<ICategoryClassifier['execute']>()
      .mockResolvedValue(
        HierarchicalClassificationResult.create(
          ClassificationSelection.confirmed('cat-2', 'Transporte'),
        ),
      );
    const { useCase } = buildDeps({ interpretCorrection, classifier });
    const state = buildCorrectionState(
      buildReviewPayload({
        resolvedCategoryId: 'cat-1',
        resolvedSubcategory: 'Restaurante',
        resolvedSubcategoryId: 'sub-1',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
        extracted: buildExtractedExpense({
          subcategoriaRaw: 'Restaurante',
          confianzaSubcategoria: 'alta',
        }),
      }),
    );

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'la categoría es Transporte',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(getPayload(result)).toEqual(
      expect.objectContaining({
        resolvedSubcategory: null,
        resolvedSubcategoryId: null,
        subcategoryStatus: 'none',
      }),
    );
    expect(getPayload(result).extracted).toEqual(
      expect.objectContaining({ subcategoriaRaw: null, confianzaSubcategoria: 'nula' }),
    );
  });

  it('requests explicit confirmation for unusually high corrected amounts', async () => {
    const { useCase, transitionMock, findAverageAmountByUserIdMock } = buildDeps({
      interpretCorrection: vi.fn<LLMPort['interpretCorrection']>().mockResolvedValue({
        intent: 'correction',
        changedFields: ['monto'],
        monto: 1_000_000,
        moneda: null,
        categoriaRaw: null,
        subcategoriaRaw: null,
        fechaRaw: null,
      }),
      findAverageAmountByUserId: vi
        .fn<IExpenseRecordRepository['findAverageAmountByUserId']>()
        .mockResolvedValue(100),
    });
    const state = buildCorrectionState();

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'fueron un millón',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('high_amount_confirmation');
    expect(getPayload(result).pendingHighAmountConfirmation).toBe(true);
    expect(findAverageAmountByUserIdMock).toHaveBeenCalledWith('user-123');
    expect(transitionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        targetState: 'EXPENSE_REVIEW',
      }),
    );
    const transitionCall = transitionMock.mock.calls[0];
    expect((transitionCall?.[0] as { payload: Record<string, unknown> }).payload).toEqual(
      expect.objectContaining({ pendingHighAmountConfirmation: true }),
    );
  });

  it('returns cycle_limit when the correction exceeds the maximum cycles', async () => {
    const { useCase, transitionMock } = buildDeps();
    const state = buildCorrectionState(buildReviewPayload(), 5);

    const result = await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(result.status).toBe('cycle_limit');
    expect(transitionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-123',
        targetState: 'EXPENSE_CORRECTING',
      }),
    );
    const transitionCall = transitionMock.mock.calls[0];
    expect((transitionCall?.[0] as { payload: Record<string, unknown> }).payload).toEqual(
      expect.objectContaining({
        correctionCycles: 6,
      }),
    );
  });

  it('builds ordered hierarchy context and preserves the enabled capability', async () => {
    const { useCase, interpretCorrectionMock, findCategoryVocabularyMock } = buildDeps();
    const state = buildCorrectionState(buildReviewPayload({ subcategoryEnabled: true }));

    await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(interpretCorrectionMock).toHaveBeenCalledWith(
      'no, fueron 15',
      state.payload.extracted,
      expect.objectContaining({
        defaultCurrency: 'EUR',
        categories: ['Comida', 'Transporte'],
        categoryHierarchy: [
          { name: 'Comida', subcategories: ['Restaurante', 'Supermercado'] },
          { name: 'Transporte', subcategories: ['Peajes'] },
        ],
        subcategoryEnabled: true,
        channel: 'telegram',
      }),
    );
    expect(findCategoryVocabularyMock).toHaveBeenCalledWith('sheet-1');
  });

  it('treats a legacy review payload as hierarchy-disabled while retaining context', async () => {
    const { useCase, interpretCorrectionMock } = buildDeps();
    const state = buildCorrectionState();

    await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(interpretCorrectionMock).toHaveBeenCalledWith(
      expect.any(String),
      state.payload.extracted,
      expect.objectContaining({
        categoryHierarchy: [
          { name: 'Comida', subcategories: ['Restaurante', 'Supermercado'] },
          { name: 'Transporte', subcategories: ['Peajes'] },
        ],
        subcategoryEnabled: false,
      }),
    );
  });

  it('sets default currency to null when the current expense has none', async () => {
    const { useCase, interpretCorrectionMock } = buildDeps();
    const state = buildCorrectionState(
      buildReviewPayload({ extracted: buildExtractedExpense({ moneda: null }) }),
    );

    await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(interpretCorrectionMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({ defaultCurrency: null }),
    );
  });

  it('uses an empty category list when the user has no spreadsheet config', async () => {
    const { useCase, interpretCorrectionMock, findCategoryVocabularyMock } = buildDeps({
      findByUserId: vi.fn<ISpreadsheetConfigRepository['findByUserId']>().mockResolvedValue(null),
    });
    const state = buildCorrectionState();

    await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    expect(interpretCorrectionMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      expect.objectContaining({
        categories: [],
        categoryHierarchy: [],
        subcategoryEnabled: false,
      }),
    );
    expect(findCategoryVocabularyMock).not.toHaveBeenCalled();
  });

  it('resets the review TTL on successful correction', async () => {
    const { useCase, transitionMock } = buildDeps();
    const state = buildCorrectionState();

    await useCase.execute({
      userId: 'user-123',
      rawMessage: 'no, fueron 15',
      state,
      channel: 'telegram',
      intentMode: 'infer',
    });

    const transitionCall = transitionMock.mock.calls[0];
    const expiresAt = (transitionCall?.[0] as { expiresAt: Date }).expiresAt;
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 10 * 60 * 1000 + 1000);
  });
});
