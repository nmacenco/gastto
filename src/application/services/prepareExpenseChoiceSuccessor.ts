import type { ExpenseChoiceSuccessor } from '../ports/ExpenseCategoryChoiceCommit';
import type { VocabularySnapshot } from '../ports/SettingsVocabularyCommit';
import type { ExpenseCategoryChoiceState } from '../use-cases/expense/ExpenseCategoryChoiceState';
import { advanceExpenseReviewBinding } from '../../domain/value-objects/expense-review-binding';
import type { ExpenseReviewBinding } from '../../domain/value-objects/expense-review-binding';

export const normalizeExpenseChoiceName = (name: string): string =>
  name.trim().toLocaleLowerCase('es');

/** Prepare one atomic successor; identities are supplied so persistence can verify it. */
export function prepareExpenseChoiceSuccessor(
  choice: ExpenseCategoryChoiceState,
  selected: { id: string; name: string },
  baseline: VocabularySnapshot,
  childChoiceId: string,
  binding: ExpenseReviewBinding = advanceExpenseReviewBinding(choice.original.reviewBinding),
): ExpenseChoiceSuccessor {
  const parents = baseline.categories.filter(
    (row) => row.id === (choice.kind === 'category' ? selected.id : choice.parentCategoryId),
  );
  if (
    parents.length !== 1 ||
    !parents[0]?.isActive ||
    parents[0].name !== (choice.kind === 'category' ? selected.name : choice.parentCategoryName) ||
    baseline.categories.some(
      (row) => row.normalizedName !== normalizeExpenseChoiceName(row.name),
    ) ||
    baseline.subcategories.some(
      (row) => row.normalizedName !== normalizeExpenseChoiceName(row.name),
    ) ||
    new Set(baseline.categories.map((row) => row.id)).size !== baseline.categories.length ||
    new Set(baseline.subcategories.map((row) => row.id)).size !== baseline.subcategories.length
  )
    throw new Error('Invalid expense hierarchy');
  const keepChild = baseline.subcategories.some(
    (child) =>
      child.id === choice.proposed.resolvedSubcategoryId &&
      child.categoryId === selected.id &&
      child.isActive,
  );
  const proposed = {
    ...choice.proposed,
    ...(choice.sourceConfigVersion ? { correctionCycles: choice.correctionCycles } : {}),
  };
  if (choice.kind === 'subcategory')
    return {
      kind: 'review',
      payload: {
        ...proposed,
        extracted: {
          ...proposed.extracted,
          subcategoriaRaw: selected.name,
          confianzaSubcategoria: 'alta',
        },
        resolvedSubcategory: selected.name,
        resolvedSubcategoryId: selected.id,
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
        reviewBinding: binding,
      },
    };
  const parentReview = {
    ...proposed,
    extracted: {
      ...proposed.extracted,
      categoriaRaw: selected.name,
      subcategoriaRaw: keepChild ? proposed.extracted.subcategoriaRaw : null,
      confianzaCategoria: 'alta' as const,
      confianzaSubcategoria: keepChild
        ? proposed.extracted.confianzaSubcategoria
        : ('nula' as const),
    },
    resolvedCategory: selected.name,
    resolvedCategoryId: selected.id,
    categoryStatus: 'confirmed' as const,
    resolvedSubcategory: keepChild ? (proposed.resolvedSubcategory ?? null) : null,
    resolvedSubcategoryId: keepChild ? (proposed.resolvedSubcategoryId ?? null) : null,
    subcategoryStatus: keepChild ? (proposed.subcategoryStatus ?? 'none') : ('none' as const),
  };
  if (!choice.pendingHierarchy)
    return { kind: 'review', payload: { ...parentReview, reviewBinding: binding } };
  const requested = choice.pendingHierarchy.requestedSubcategory;
  const children = baseline.subcategories.filter(
    (row) => row.categoryId === selected.id && row.isActive,
  );
  const matches = children.filter(
    (row) => normalizeExpenseChoiceName(row.name) === normalizeExpenseChoiceName(requested),
  );
  if (matches.length > 1 || new Set(children.map((row) => row.id)).size !== children.length)
    throw new Error('Ambiguous expense hierarchy');
  const child = matches[0];
  if (child)
    return {
      kind: 'review',
      payload: {
        ...parentReview,
        extracted: {
          ...parentReview.extracted,
          subcategoriaRaw: child.name,
          confianzaSubcategoria: 'alta',
        },
        resolvedSubcategory: child.name,
        resolvedSubcategoryId: child.id,
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
        reviewBinding: binding,
      },
    };
  const {
    pendingHierarchy: _pending,
    catalogPresentation: _catalog,
    presentation: _presentation,
    ...base
  } = choice;
  return {
    kind: 'choice',
    payload: {
      ...base,
      choiceId: childChoiceId,
      kind: 'subcategory',
      stage: 'choose',
      attemptedName: requested,
      suggestedName: null,
      parentCategoryId: selected.id,
      parentCategoryName: selected.name,
      baseline,
      proposed: {
        ...parentReview,
        extracted: {
          ...parentReview.extracted,
          subcategoriaRaw: null,
          confianzaSubcategoria: 'nula',
        },
        resolvedSubcategory: null,
        resolvedSubcategoryId: null,
        subcategoryStatus: 'none',
        subcategoryEnabled: true,
      },
    },
  };
}
