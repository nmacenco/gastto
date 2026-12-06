import type { PendingExpenseHierarchy } from './ExpenseCategoryChoiceState';
import { resolveExpenseCalendarDate } from '../../services/resolveExpenseCalendarDate';
import { ExpenseDateInvalidError } from '../../services/ExpenseDateInvalidError';
// LAYER: Application
// Use case: correct one or more fields of an expense in review.
// Orchestrates: LLM interpretation → category resolution → high-amount guard
// → state transition back to EXPENSE_REVIEW (or cycle limit).
// Executed by the message worker, NOT by the Fastify handler.

import type { LLMPort, UserContext, CorrectionField } from '../../../domain/ports/services';
import type {
  IExpenseRecordRepository,
  ISpreadsheetConfigRepository,
  ICategoryVocabularyRepository,
  IColumnMappingRepository,
} from '../../../domain/ports/repositories';
import type { ICategoryClassifier } from '../../ports/in/categoryClassifier.port';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { MAX_CORRECTION_CYCLES } from '../../../domain/value-objects/expense-correction-state';
import type { ExpenseCorrectionState } from '../../../domain/value-objects/expense-correction-state';
import type { ExtractedExpense } from '../../../domain/entities/ExpenseRecord';
import type { Currency } from '../../../domain/entities/User';
import type { CategoryVocabulary } from '../../../domain/entities/CategoryVocabulary';
import { advanceExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';
import type { IPaymentMethodCatalogRepository } from '../../../domain/ports/PaymentMethodCatalogRepository';
import type { PaymentMethodCatalog } from '../../../domain/entities/PaymentMethodCatalog';
import { ResolvePaymentMethod } from './ResolvePaymentMethod';

export interface CorrectExpenseInput {
  userId: string;
  rawMessage: string;
  state: ExpenseCorrectionState;
  channel: 'telegram' | 'whatsapp';
  intentMode: 'infer' | 'validated_correction';
}

export type CorrectExpenseOutcome =
  | { status: 'not_interpretable' }
  | { status: 'new_expense' }
  | {
      status: 'unresolved_category';
      pendingHierarchy?: PendingExpenseHierarchy;
      subcategoryColumnMapped?: boolean;
      attemptedName: string;
      suggestedName: string | null;
      candidates: string[];
      sourceConfigId: string;
      payload: ExpenseReviewPayload;
      correctionCycles: number;
    }
  | {
      status: 'unresolved_subcategory';
      attemptedName: string;
      suggestedName: string | null;
      candidates: string[];
      parentCategoryId: string;
      parentCategoryName: string;
      subcategoryColumnMapped: boolean;
      sourceConfigId: string;
      payload: ExpenseReviewPayload;
      correctionCycles: number;
    }
  | {
      status: 'invalid_subcategory';
      parentCategory: string;
      attemptedSubcategory: string;
      allowedSubcategories: string[];
    }
  | { status: 'cycle_limit'; payload: ExpenseReviewPayload }
  | { status: 'high_amount_confirmation'; payload: ExpenseReviewPayload }
  | { status: 'corrected'; payload: ExpenseReviewPayload };

export interface CorrectExpenseUseCaseDeps {
  llm: LLMPort;
  classifier: ICategoryClassifier;
  expenseRepo: IExpenseRecordRepository;
  spreadsheetConfigRepo: ISpreadsheetConfigRepository;
  categoryVocabularyRepo: ICategoryVocabularyRepository;
  columnMappingRepo?: IColumnMappingRepository;
  paymentCatalogRepo?: IPaymentMethodCatalogRepository;
  transitionState: TransitionConversationState;
}

interface CorrectionSuggestionValues {
  changedFields: CorrectionField[];
  monto: number | null;
  moneda: Currency | null;
  categoriaRaw: string | null;
  subcategoriaRaw: string | null;
  fechaRaw: string | null;
  medioPago?: string | null;
}

interface CorrectionHierarchyContext {
  spreadsheetId: string | null;
  vocabulary: CategoryVocabulary | null;
  paymentCatalog: PaymentMethodCatalog | null;
  subcategoryColumnMapped: boolean;
}

function normalizeCategoryTarget(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es')
    .trim();
}

type ApplySuggestionOutcome =
  | { status: 'applied'; payload: ExpenseReviewPayload }
  | Extract<CorrectExpenseOutcome, { status: 'not_interpretable' }>
  | Extract<CorrectExpenseOutcome, { status: 'unresolved_category' }>
  | Extract<CorrectExpenseOutcome, { status: 'unresolved_subcategory' }>
  | Extract<CorrectExpenseOutcome, { status: 'invalid_subcategory' }>;

export class CorrectExpenseUseCase {
  private readonly reviewTimeoutMinutes: number;

  constructor(
    private readonly deps: CorrectExpenseUseCaseDeps,
    reviewTimeoutMinutes: number = 10,
  ) {
    this.reviewTimeoutMinutes = reviewTimeoutMinutes;
  }

  async execute(input: CorrectExpenseInput): Promise<CorrectExpenseOutcome> {
    const { userId, rawMessage, state } = input;

    const hierarchy = await this.loadHierarchy(userId);
    const suggestion = await this.deps.llm.interpretCorrection(
      rawMessage,
      state.payload.extracted,
      this.buildUserContext(input, hierarchy),
    );

    if (suggestion.intent === 'new_expense' && input.intentMode !== 'validated_correction') {
      return { status: 'new_expense' };
    }

    if (suggestion.intent !== 'correction' || suggestion.changedFields.length === 0) {
      return { status: 'not_interpretable' };
    }

    if (suggestion.changedFields.includes('subcategoria') && suggestion.subcategoriaRaw === null) {
      return { status: 'not_interpretable' };
    }

    if (
      suggestion.changedFields.includes('subcategoria') &&
      (!suggestion.subcategoriaRaw?.trim() || suggestion.subcategoriaRaw.trim().length > 120)
    )
      return { status: 'not_interpretable' };

    const applied = await this.applySuggestion(input, state.payload, suggestion, hierarchy);
    if (applied.status === 'unresolved_category' || applied.status === 'unresolved_subcategory') {
      if (state.correctionCycles + 1 > MAX_CORRECTION_CYCLES)
        return { status: 'cycle_limit', payload: state.payload };
      return {
        ...applied,
        correctionCycles: state.correctionCycles + 1,
        payload: {
          ...applied.payload,
          correctionCycles: state.correctionCycles + 1,
          pendingHighAmountConfirmation: await this.isHighAmount(userId, applied.payload),
        },
      };
    }
    if (applied.status !== 'applied') return applied;
    const updatedPayload = applied.payload;

    const nextState = state.next(updatedPayload);

    if (nextState.correctionCycles > MAX_CORRECTION_CYCLES) {
      await this.deps.transitionState.execute({
        userId,
        targetState: 'EXPENSE_CORRECTING',
        payload: nextState.toPayload(),
        expiresAt: this.reviewExpiration(),
      });

      return { status: 'cycle_limit', payload: updatedPayload };
    }

    const isHighAmount = await this.isHighAmount(userId, updatedPayload);
    const payloadForReview: ExpenseReviewPayload = {
      ...updatedPayload,
      ...(updatedPayload.correctionCycles === undefined
        ? {}
        : { correctionCycles: nextState.correctionCycles }),
      pendingHighAmountConfirmation: isHighAmount,
      reviewBinding: advanceExpenseReviewBinding(updatedPayload.reviewBinding),
    };

    await this.deps.transitionState.execute({
      userId,
      targetState: 'EXPENSE_REVIEW',
      payload: payloadForReview as unknown as Record<string, unknown>,
      expiresAt: this.reviewExpiration(),
    });

    return isHighAmount
      ? { status: 'high_amount_confirmation', payload: payloadForReview }
      : { status: 'corrected', payload: payloadForReview };
  }

  private async loadHierarchy(userId: string): Promise<CorrectionHierarchyContext> {
    const config = await this.deps.spreadsheetConfigRepo.findByUserId(userId);
    const mappings =
      config && this.deps.columnMappingRepo
        ? await this.deps.columnMappingRepo.findBySpreadsheetId(config.id)
        : [];
    return {
      spreadsheetId: config?.id ?? null,
      vocabulary: config
        ? await this.deps.categoryVocabularyRepo.findBySpreadsheetId(config.id)
        : null,
      paymentCatalog:
        config && this.deps.paymentCatalogRepo
          ? await this.deps.paymentCatalogRepo.findBySpreadsheetId(config.id)
          : null,
      subcategoryColumnMapped: mappings.some(
        (mapping) => mapping.GasttoField === 'subcategoria' && mapping.confirmedAt !== null,
      ),
    };
  }

  private buildUserContext(
    input: CorrectExpenseInput,
    hierarchy: CorrectionHierarchyContext,
  ): UserContext {
    const vocabulary = hierarchy.vocabulary;
    const categories = vocabulary?.getCategories() ?? [];

    return {
      defaultCurrency: input.state.payload.extracted.moneda,
      categories: categories.map((category) => category.name),
      categoryHierarchy: categories.map((category) => ({
        name: category.name,
        subcategories: vocabulary
          ? vocabulary.getSubcategories(category.id).map((subcategory) => subcategory.name)
          : [],
      })),
      subcategoryEnabled: input.state.payload.subcategoryEnabled === true,
      paymentCatalogConfigured: hierarchy.paymentCatalog !== null,
      paymentMethods: hierarchy.paymentCatalog?.getActive().map((method) => method.name) ?? [],
      channel: input.channel,
    };
  }

  private async applySuggestion(
    input: CorrectExpenseInput,
    current: ExpenseReviewPayload,
    suggestion: CorrectionSuggestionValues,
    hierarchy: CorrectionHierarchyContext,
  ): Promise<ApplySuggestionOutcome> {
    let extracted: ExtractedExpense = { ...current.extracted };
    let resolvedCategory = current.resolvedCategory;
    let resolvedCategoryId = current.resolvedCategoryId;
    let categoryStatus = current.categoryStatus;
    let resolvedSubcategory = current.resolvedSubcategory;
    let resolvedSubcategoryId = current.resolvedSubcategoryId;
    let subcategoryStatus = current.subcategoryStatus;
    const dateWasCorrected = suggestion.changedFields.includes('fecha');
    const categoryWasCorrected = suggestion.changedFields.includes('categoria');
    const subcategoryWasCorrected = suggestion.changedFields.includes('subcategoria');
    const paymentWasCorrected = suggestion.changedFields.includes('medio_pago');
    if (paymentWasCorrected && suggestion.medioPago === undefined)
      return { status: 'not_interpretable' };
    if (
      paymentWasCorrected &&
      (!hierarchy.spreadsheetId ||
        (current.paymentMethodSelection?.sourceConfigId &&
          current.paymentMethodSelection.sourceConfigId !== hierarchy.spreadsheetId))
    )
      return { status: 'not_interpretable' };
    const paymentSelection = paymentWasCorrected
      ? new ResolvePaymentMethod().execute({
          catalog: hierarchy.paymentCatalog,
          rawValue: suggestion.medioPago ?? null,
          sourceConfigId: hierarchy.spreadsheetId!,
        })
      : current.paymentMethodSelection;

    if (categoryWasCorrected || subcategoryWasCorrected) {
      const attemptedSubcategory = suggestion.subcategoriaRaw;
      const currentParent = hierarchy.vocabulary
        ?.getCategories()
        .find((category) => category.id === current.resolvedCategoryId);

      if (subcategoryWasCorrected && !categoryWasCorrected && !currentParent) {
        return this.invalidSubcategory(
          current.resolvedCategory ?? 'Sin categoría',
          attemptedSubcategory!,
          [],
        );
      }

      const classification = await this.deps.classifier.execute({
        userId: input.userId,
        spreadsheetId: hierarchy.spreadsheetId,
        rawMessage: input.rawMessage,
        llmCategory: categoryWasCorrected ? suggestion.categoriaRaw : currentParent!.name,
        llmConfidence: 'alta',
        llmSubcategory: subcategoryWasCorrected ? attemptedSubcategory : null,
        llmSubcategoryConfidence: subcategoryWasCorrected ? 'alta' : 'nula',
        categoryCorrection: categoryWasCorrected,
      });

      const selectedParentId = classification.category.id;
      const selectedParentName = classification.category.name;
      if (
        subcategoryWasCorrected &&
        !categoryWasCorrected &&
        selectedParentId !== currentParent?.id
      )
        return this.invalidSubcategory(
          currentParent!.name,
          attemptedSubcategory!,
          hierarchy.vocabulary?.getSubcategories(currentParent!.id).map((child) => child.name) ??
            [],
        );
      const allowedSubcategories =
        selectedParentId === null || hierarchy.vocabulary === null
          ? []
          : hierarchy.vocabulary
              .getSubcategories(selectedParentId)
              .map((subcategory) => subcategory.name);

      if (categoryWasCorrected && suggestion.categoriaRaw?.trim()) {
        const attemptedName = suggestion.categoriaRaw.trim();
        const exact = hierarchy.vocabulary
          ?.getCategories()
          .find(
            (category) =>
              normalizeCategoryTarget(category.name) === normalizeCategoryTarget(attemptedName),
          );
        const explicitlyNamed = normalizeCategoryTarget(input.rawMessage).includes(
          normalizeCategoryTarget(attemptedName),
        );
        if (!exact && explicitlyNamed && hierarchy.spreadsheetId) {
          if (
            subcategoryWasCorrected &&
            attemptedSubcategory &&
            !normalizeCategoryTarget(input.rawMessage).includes(
              normalizeCategoryTarget(attemptedSubcategory),
            )
          )
            return { status: 'not_interpretable' };
          const proposed = this.applyOtherFields(current, suggestion, paymentSelection);
          return {
            status: 'unresolved_category',
            ...(subcategoryWasCorrected &&
            attemptedSubcategory?.trim() &&
            attemptedSubcategory.trim().length <= 120 &&
            normalizeCategoryTarget(input.rawMessage).includes(
              normalizeCategoryTarget(attemptedSubcategory),
            )
              ? {
                  pendingHierarchy: {
                    version: 1 as const,
                    requestedSubcategory: attemptedSubcategory.trim(),
                  },
                  subcategoryColumnMapped: hierarchy.subcategoryColumnMapped,
                }
              : {}),
            attemptedName,
            suggestedName: selectedParentName,
            candidates:
              hierarchy.vocabulary?.getCategories().map((category) => category.name) ?? [],
            sourceConfigId: hierarchy.spreadsheetId,
            payload: proposed,
            correctionCycles: input.state.correctionCycles,
          };
        }
        if (exact && selectedParentId !== exact.id) return { status: 'not_interpretable' };
      }
      if (categoryWasCorrected && (selectedParentId === null || selectedParentName === null)) {
        return { status: 'not_interpretable' };
      }

      if (
        subcategoryWasCorrected &&
        (selectedParentId === null ||
          selectedParentName === null ||
          classification.subcategory.id === null ||
          classification.subcategory.name === null ||
          classification.subcategory.categoryId !== selectedParentId)
      ) {
        const parent = hierarchy.vocabulary
          ?.getCategories()
          .find((category) => category.id === selectedParentId);
        const childName = attemptedSubcategory?.trim() ?? '';
        const explicitlyNamed =
          childName &&
          normalizeCategoryTarget(input.rawMessage).includes(normalizeCategoryTarget(childName));
        if (parent && explicitlyNamed && hierarchy.spreadsheetId) {
          const proposed = this.applyOtherFields(current, suggestion, paymentSelection);
          return {
            status: 'unresolved_subcategory',
            attemptedName: childName,
            suggestedName:
              classification.subcategory.categoryId === parent.id
                ? classification.subcategory.name
                : null,
            candidates:
              hierarchy.vocabulary?.getSubcategories(parent.id).map((child) => child.name) ?? [],
            parentCategoryId: parent.id,
            parentCategoryName: parent.name,
            subcategoryColumnMapped: hierarchy.subcategoryColumnMapped,
            sourceConfigId: hierarchy.spreadsheetId,
            payload: categoryWasCorrected
              ? {
                  ...proposed,
                  extracted: {
                    ...proposed.extracted,
                    categoriaRaw: parent.name,
                    subcategoriaRaw: null,
                    confianzaCategoria: 'alta',
                    confianzaSubcategoria: 'nula',
                  },
                  resolvedCategory: parent.name,
                  resolvedCategoryId: parent.id,
                  categoryStatus: 'confirmed',
                  resolvedSubcategory: null,
                  resolvedSubcategoryId: null,
                  subcategoryStatus: 'none',
                }
              : proposed,
            correctionCycles: input.state.correctionCycles,
          };
        }
        return this.invalidSubcategory(
          selectedParentName ??
            suggestion.categoriaRaw ??
            current.resolvedCategory ??
            'Sin categoría',
          attemptedSubcategory!,
          allowedSubcategories,
        );
      }

      resolvedCategory = selectedParentName;
      resolvedCategoryId = selectedParentId;
      categoryStatus = classification.category.status;
      if (categoryWasCorrected) {
        extracted = { ...extracted, categoriaRaw: selectedParentName };
      }

      if (subcategoryWasCorrected) {
        resolvedSubcategory = classification.subcategory.name;
        resolvedSubcategoryId = classification.subcategory.id;
        subcategoryStatus = classification.subcategory.status;
        extracted = {
          ...extracted,
          subcategoriaRaw: attemptedSubcategory,
          confianzaSubcategoria: classification.subcategory.confidence,
        };
      } else if (categoryWasCorrected) {
        const preservedChild =
          selectedParentId === null
            ? undefined
            : hierarchy.vocabulary
                ?.getSubcategories(selectedParentId)
                .find((subcategory) => subcategory.id === current.resolvedSubcategoryId);
        if (!preservedChild || preservedChild.categoryId !== selectedParentId) {
          resolvedSubcategory = null;
          resolvedSubcategoryId = null;
          subcategoryStatus = 'none';
          extracted = {
            ...extracted,
            subcategoriaRaw: null,
            confianzaSubcategoria: 'nula',
          };
        }
      }
    }

    for (const field of suggestion.changedFields) {
      switch (field) {
        case 'monto':
          if (suggestion.monto !== null) {
            extracted = { ...extracted, monto: suggestion.monto };
          }
          break;
        case 'moneda':
          if (suggestion.moneda !== null) {
            extracted = { ...extracted, moneda: suggestion.moneda };
          }
          break;
        case 'categoria':
        case 'subcategoria':
          break;
        case 'fecha':
          if (suggestion.fechaRaw !== null) {
            extracted = { ...extracted, fechaRaw: suggestion.fechaRaw };
          }
          break;
        case 'medio_pago':
          extracted = { ...extracted, medioPago: suggestion.medioPago?.trim() || null };
          break;
      }
    }

    const resolvedDate = dateWasCorrected
      ? this.resolveDate(extracted.fechaRaw)
      : current.resolvedDate;

    return {
      status: 'applied',
      payload: {
        ...current,
        extracted,
        ...(paymentSelection === undefined ? {} : { paymentMethodSelection: paymentSelection }),
        resolvedDate,
        resolvedCategory,
        resolvedCategoryId,
        categoryStatus,
        ...(resolvedSubcategory === undefined ? {} : { resolvedSubcategory }),
        ...(resolvedSubcategoryId === undefined ? {} : { resolvedSubcategoryId }),
        ...(subcategoryStatus === undefined ? {} : { subcategoryStatus }),
        ...(subcategoryWasCorrected ? { subcategoryEnabled: true } : {}),
      },
    };
  }

  private invalidSubcategory(
    parentCategory: string,
    attemptedSubcategory: string,
    allowedSubcategories: string[],
  ): Extract<CorrectExpenseOutcome, { status: 'invalid_subcategory' }> {
    return {
      status: 'invalid_subcategory',
      parentCategory,
      attemptedSubcategory,
      allowedSubcategories,
    };
  }

  private applyOtherFields(
    current: ExpenseReviewPayload,
    suggestion: CorrectionSuggestionValues,
    paymentSelection: ExpenseReviewPayload['paymentMethodSelection'],
  ): ExpenseReviewPayload {
    const extracted = { ...current.extracted };
    if (suggestion.changedFields.includes('monto') && suggestion.monto !== null)
      extracted.monto = suggestion.monto;
    if (suggestion.changedFields.includes('moneda') && suggestion.moneda !== null)
      extracted.moneda = suggestion.moneda;
    if (suggestion.changedFields.includes('fecha') && suggestion.fechaRaw !== null)
      extracted.fechaRaw = suggestion.fechaRaw;
    if (suggestion.changedFields.includes('medio_pago'))
      extracted.medioPago = suggestion.medioPago?.trim() || null;
    return {
      ...current,
      extracted,
      resolvedDate: suggestion.changedFields.includes('fecha')
        ? this.resolveDate(extracted.fechaRaw)
        : current.resolvedDate,
      ...(paymentSelection === undefined ? {} : { paymentMethodSelection: paymentSelection }),
    };
  }

  private resolveDate(fechaRaw: string | null): string {
    const result = resolveExpenseCalendarDate(fechaRaw, new Date());
    if (result.kind === 'invalid') throw new ExpenseDateInvalidError(result.reason);
    return result.date;
  }

  private async isHighAmount(userId: string, payload: ExpenseReviewPayload): Promise<boolean> {
    const amount = payload.extracted.monto ?? 0;
    const average = await this.deps.expenseRepo.findAverageAmountByUserId(userId);
    if (average === null) return false;
    return amount > average * 10;
  }

  private reviewExpiration(): Date {
    return new Date(Date.now() + this.reviewTimeoutMinutes * 60 * 1000);
  }
}
