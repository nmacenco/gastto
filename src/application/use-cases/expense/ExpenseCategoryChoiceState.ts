import { isDeepStrictEqual } from 'node:util';
import {
  normalizeExpenseReviewPayload,
  type ExpenseReviewPayload,
} from '../../../domain/value-objects/expense-review-payload';
import type { VocabularySnapshot } from '../../ports/SettingsVocabularyCommit';
import { z } from 'zod';

const vocabularySnapshotSchema = z
  .object({
    categories: z.array(
      z
        .object({
          id: z.string().min(1),
          name: z.string().min(1),
          normalizedName: z.string().min(1),
          isActive: z.boolean(),
        })
        .strict(),
    ),
    subcategories: z.array(
      z
        .object({
          id: z.string().min(1),
          categoryId: z.string().min(1),
          name: z.string().min(1),
          normalizedName: z.string().min(1),
          isActive: z.boolean(),
        })
        .strict(),
    ),
  })
  .strict();
export const catalogPresentationSchema = z
  .object({
    version: z.literal(1),
    presentationId: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    revision: z.number().int().positive().safe(),
    choiceId: z.string().min(1),
    stage: z.literal('confirm'),
    kind: z.enum(['category', 'subcategory']),
    attemptedName: z.string().trim().min(1).max(120),
    parentCategoryId: z.string().min(1).nullable(),
    parentCategoryName: z.string().min(1).nullable(),
    sourceConfigVersion: z.string().regex(/^[a-f0-9]{64}$/),
    baseline: vocabularySnapshotSchema,
    presentedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export type ExpenseCatalogPresentation = z.infer<typeof catalogPresentationSchema>;

export const pendingExpenseHierarchySchema = z
  .object({
    version: z.literal(1),
    requestedSubcategory: z.string().trim().min(1).max(120),
  })
  .strict();
export type PendingExpenseHierarchy = z.infer<typeof pendingExpenseHierarchySchema>;

export const expenseChoicePresentationSchema = z
  .object({
    version: z.literal(1),
    presentationId: z
      .string()
      .length(22)
      .regex(/^[A-Za-z0-9_-]{22}$/),
    revision: z.number().int().positive().safe(),
    kind: z.enum(['category', 'subcategory']),
    parentCategoryId: z.string().min(1).nullable(),
    page: z.number().int().nonnegative().safe(),
    pageCount: z.number().int().positive().safe(),
    options: z
      .array(
        z
          .object({
            position: z.number().int().min(1).max(20),
            id: z.string().min(1),
            label: z.string().min(1).max(200),
          })
          .strict(),
      )
      .max(20),
    presentedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export type ExpenseChoicePresentation = z.infer<typeof expenseChoicePresentationSchema>;

/** A child list is meaningful only beneath the exact active, reviewed parent. */
export function hasCurrentExpenseChoiceParent(
  choice: Pick<
    ExpenseCategoryChoiceState,
    'kind' | 'parentCategoryId' | 'parentCategoryName' | 'proposed'
  >,
  baseline: VocabularySnapshot,
): boolean {
  if (choice.kind === 'category') return true;
  const parents = baseline.categories.filter((row) => row.id === choice.parentCategoryId);
  return (
    parents.length === 1 &&
    parents[0]?.isActive === true &&
    parents[0].name === choice.parentCategoryName &&
    choice.proposed.resolvedCategoryId === choice.parentCategoryId &&
    choice.proposed.resolvedCategory === choice.parentCategoryName
  );
}

export function orderedExpenseChoiceOptions(
  choice: Pick<ExpenseCategoryChoiceState, 'baseline' | 'kind' | 'parentCategoryId'>,
) {
  const rows =
    choice.kind === 'category'
      ? choice.baseline.categories
      : choice.baseline.subcategories.filter((row) => row.categoryId === choice.parentCategoryId);
  // A total ordering, independent of DB result order and locale changes.
  return rows
    .filter((row) => row.isActive)
    .slice()
    .sort((a, b) =>
      a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
}

export interface ExpenseCategoryChoiceState {
  _type: 'ExpenseCategoryChoice';
  kind: 'category' | 'subcategory';
  choiceId: string;
  stage: 'choose' | 'confirm';
  attemptedName: string;
  suggestedName: string | null;
  parentCategoryId: string | null;
  parentCategoryName: string | null;
  subcategoryColumnMapped: boolean;
  sourceConfigId: string;
  baseline: VocabularySnapshot;
  original: ExpenseReviewPayload;
  proposed: ExpenseReviewPayload;
  correctionCycles: number;
  pendingHierarchy?: PendingExpenseHierarchy;
  catalogPresentation?: ExpenseCatalogPresentation;
  presentation?: ExpenseChoicePresentation;
  sourceConfigVersion?: string;
}

export function parseExpenseCategoryChoice(value: unknown): ExpenseCategoryChoiceState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (data._type !== 'ExpenseCategoryChoice') return null;
  const kind = data.kind === undefined ? 'category' : data.kind;
  if (kind !== 'category' && kind !== 'subcategory') return null;
  if (
    typeof data.choiceId !== 'string' ||
    !data.choiceId ||
    (data.stage !== 'choose' && data.stage !== 'confirm') ||
    typeof data.attemptedName !== 'string' ||
    !data.attemptedName.trim() ||
    (data.suggestedName !== null && typeof data.suggestedName !== 'string') ||
    typeof data.sourceConfigId !== 'string' ||
    !data.sourceConfigId ||
    typeof data.correctionCycles !== 'number' ||
    !Number.isInteger(data.correctionCycles) ||
    data.correctionCycles < 0
  )
    return null;
  if (
    (kind === 'subcategory' &&
      (typeof data.parentCategoryId !== 'string' ||
        !data.parentCategoryId ||
        typeof data.parentCategoryName !== 'string' ||
        !data.parentCategoryName ||
        typeof data.subcategoryColumnMapped !== 'boolean')) ||
    (kind === 'category' &&
      ((data.parentCategoryId !== undefined && data.parentCategoryId !== null) ||
        (data.parentCategoryName !== undefined && data.parentCategoryName !== null)))
  )
    return null;
  const pending = pendingExpenseHierarchySchema.safeParse(data.pendingHierarchy);
  if (Object.hasOwn(data, 'pendingHierarchy') && (!pending.success || kind !== 'category'))
    return null;
  const baseline = data.baseline as VocabularySnapshot;
  if (!baseline || !Array.isArray(baseline.categories) || !Array.isArray(baseline.subcategories))
    return null;
  if (
    !baseline.categories.every(
      (row) =>
        row &&
        typeof row.id === 'string' &&
        typeof row.name === 'string' &&
        typeof row.normalizedName === 'string' &&
        typeof row.isActive === 'boolean',
    )
  )
    return null;
  if (
    !baseline.subcategories.every(
      (row) =>
        row &&
        typeof row.id === 'string' &&
        typeof row.categoryId === 'string' &&
        typeof row.name === 'string' &&
        typeof row.normalizedName === 'string' &&
        typeof row.isActive === 'boolean',
    )
  )
    return null;
  try {
    const parsedPresentation = expenseChoicePresentationSchema.safeParse(data.presentation);
    let presentation: ExpenseChoicePresentation | undefined;
    if (parsedPresentation.success) {
      const candidate = parsedPresentation.data;
      const rows = orderedExpenseChoiceOptions({
        baseline,
        kind,
        parentCategoryId: typeof data.parentCategoryId === 'string' ? data.parentCategoryId : null,
      });
      const pageRows = rows.slice(candidate.page * 20, (candidate.page + 1) * 20);
      if (
        candidate.kind === kind &&
        candidate.parentCategoryId === (data.parentCategoryId ?? null) &&
        candidate.page < candidate.pageCount &&
        candidate.pageCount === Math.max(1, Math.ceil(rows.length / 20)) &&
        candidate.options.length === pageRows.length &&
        new Set(rows.map((row) => row.id)).size === rows.length &&
        candidate.options.every(
          (option, index) =>
            option.position === index + 1 &&
            option.id === pageRows[index]?.id &&
            option.label === pageRows[index]?.name,
        )
      )
        presentation = candidate;
    }
    const catalog = catalogPresentationSchema.safeParse(data.catalogPresentation);
    const catalogPresentation =
      catalog.success &&
      data.stage === 'confirm' &&
      catalog.data.choiceId === data.choiceId &&
      catalog.data.kind === kind &&
      catalog.data.attemptedName === data.attemptedName &&
      catalog.data.parentCategoryId === (data.parentCategoryId ?? null) &&
      catalog.data.parentCategoryName === (data.parentCategoryName ?? null) &&
      catalog.data.sourceConfigVersion === data.sourceConfigVersion &&
      isDeepStrictEqual(catalog.data.baseline, baseline)
        ? catalog.data
        : undefined;
    return {
      _type: 'ExpenseCategoryChoice',
      kind,
      choiceId: data.choiceId,
      stage: data.stage,
      attemptedName: data.attemptedName,
      suggestedName: data.suggestedName,
      parentCategoryId: kind === 'subcategory' ? (data.parentCategoryId as string) : null,
      parentCategoryName: kind === 'subcategory' ? (data.parentCategoryName as string) : null,
      subcategoryColumnMapped:
        typeof data.subcategoryColumnMapped === 'boolean' ? data.subcategoryColumnMapped : false,
      sourceConfigId: data.sourceConfigId,
      baseline,
      original: normalizeExpenseReviewPayload(data.original),
      proposed: normalizeExpenseReviewPayload(data.proposed),
      correctionCycles: data.correctionCycles,
      ...(pending.success ? { pendingHierarchy: pending.data } : {}),
      ...(presentation ? { presentation } : {}),
      ...(catalogPresentation ? { catalogPresentation } : {}),
      ...(typeof data.sourceConfigVersion === 'string' &&
      /^[a-f0-9]{64}$/.test(data.sourceConfigVersion)
        ? { sourceConfigVersion: data.sourceConfigVersion }
        : {}),
    };
  } catch {
    return null;
  }
}

/** Only root-back/cancel recovery may inspect a draft with malformed continuation intent. */
export function parseExpenseChoiceRecovery(value: unknown): ExpenseCategoryChoiceState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { pendingHierarchy: _pending, ...base } = value as Record<string, unknown>;
  return parseExpenseCategoryChoice(base);
}
