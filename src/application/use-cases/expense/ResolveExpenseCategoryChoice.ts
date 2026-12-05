import { randomUUID } from 'node:crypto';
import type {
  ConversationState,
  ConversationStatePrecondition,
} from '../../../domain/entities/ConversationState';
import type { ISpreadsheetConfigRepository } from '../../../domain/ports/repositories';
import { getFinancialExecutionClaim } from '../../../domain/entities/ConversationState';
import { isDeepStrictEqual } from 'node:util';
import { expenseChoiceConfigVersion } from '../../services/expense-choice-controls';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { StaleConversationStateError } from '../../../domain/errors/StaleConversationStateError';
import type { ExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { advanceExpenseReviewBinding } from '../../../domain/value-objects/expense-review-binding';
import type { ExpenseCategoryChoiceCommit } from '../../ports/ExpenseCategoryChoiceCommit';
import type { TransitionConversationState } from '../conversation/TransitionConversationState';
import type { CorrectExpenseOutcome } from './CorrectExpenseUseCase';
import {
  parseExpenseCategoryChoice,
  type ExpenseCategoryChoiceState,
} from './ExpenseCategoryChoiceState';

export type ExpenseCategoryChoiceOutcome =
  | { status: 'choose'; choice: ExpenseCategoryChoiceState }
  | { status: 'confirm'; choice: ExpenseCategoryChoiceState }
  | { status: 'review'; payload: ExpenseReviewPayload }
  | { status: 'stale' | 'invalid' | 'conflict' | 'unavailable' };

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('es');
}

export class ResolveExpenseCategoryChoice {
  constructor(
    private readonly deps: {
      transitionState: TransitionConversationState;
      commit: ExpenseCategoryChoiceCommit;
      configs?: Pick<ISpreadsheetConfigRepository, 'findByUserId'>;
      snapshotValidator?: Pick<ValidateConversationSnapshot, 'execute'>;
    },
  ) {}

  async start(input: {
    userId: string;
    original: ExpenseReviewPayload;
    correction: Extract<
      CorrectExpenseOutcome,
      { status: 'unresolved_category' | 'unresolved_subcategory' }
    >;
  }): Promise<ExpenseCategoryChoiceOutcome> {
    const observed = this.deps.transitionState.currentState(input.userId);
    if (
      !observed ||
      !['EXPENSE_REVIEW', 'EXPENSE_CORRECTING'].includes(observed.currentState) ||
      !observed.expiresAt ||
      observed.expiresAt.getTime() <= Date.now() ||
      !input.correction.attemptedName.trim() ||
      input.correction.attemptedName.length > 120
    )
      return { status: 'stale' };
    const config = await this.deps.configs?.findByUserId(input.userId);
    if (
      this.deps.configs &&
      (!config ||
        !config.isActive ||
        config.userId !== input.userId ||
        config.id !== input.correction.sourceConfigId)
    )
      return { status: 'stale' };
    const baseline = await this.deps.commit.load(input.correction.sourceConfigId);
    const choice: ExpenseCategoryChoiceState = {
      _type: 'ExpenseCategoryChoice',
      ...(config ? { sourceConfigVersion: expenseChoiceConfigVersion(config) } : {}),
      kind: input.correction.status === 'unresolved_subcategory' ? 'subcategory' : 'category',
      choiceId: randomUUID(),
      stage: 'choose',
      attemptedName: input.correction.attemptedName,
      suggestedName: input.correction.suggestedName,
      parentCategoryId:
        input.correction.status === 'unresolved_subcategory'
          ? input.correction.parentCategoryId
          : null,
      parentCategoryName:
        input.correction.status === 'unresolved_subcategory'
          ? input.correction.parentCategoryName
          : null,
      subcategoryColumnMapped:
        input.correction.status === 'unresolved_subcategory'
          ? input.correction.subcategoryColumnMapped
          : false,
      sourceConfigId: input.correction.sourceConfigId,
      baseline,
      original: input.original,
      proposed: input.correction.payload,
      correctionCycles: input.correction.correctionCycles,
    };
    await this.deps.transitionState.execute({
      userId: input.userId,
      targetState: 'EXPENSE_CORRECTING',
      payload: choice as unknown as Record<string, unknown>,
      expiresAt: observed.expiresAt,
      expected: this.deps.transitionState.precondition(observed, 'unexpired'),
    });
    return { status: 'choose', choice };
  }

  async reply(input: {
    userId: string;
    rawMessage: string;
    receivedAt: string;
    channel?: 'telegram' | 'whatsapp';
  }): Promise<ExpenseCategoryChoiceOutcome> {
    const observed = this.deps.transitionState.currentState(input.userId);
    const choice = parseExpenseCategoryChoice(observed?.statePayload);
    if (
      !observed ||
      observed.currentState !== 'EXPENSE_CORRECTING' ||
      !choice ||
      !observed.expiresAt ||
      observed.expiresAt.getTime() <= Date.now()
    )
      return { status: 'stale' };
    const receivedAt = Date.parse(input.receivedAt);
    if (!Number.isFinite(receivedAt) || receivedAt < observed.updatedAt.getTime())
      return { status: 'stale' };
    if (choice.kind === 'category' && choice.stage === 'choose' && input.channel !== 'whatsapp')
      return { status: 'invalid' };
    await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
    const command = input.rawMessage.trim();
    if (/^volver$/iu.test(command)) {
      const review = {
        ...choice.original,
        ...(choice.kind === 'category' && choice.sourceConfigVersion
          ? { correctionCycles: choice.correctionCycles }
          : {}),
        reviewBinding: advanceExpenseReviewBinding(choice.original.reviewBinding),
      };
      await this.deps.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_REVIEW',
        payload: review,
        expiresAt: observed.expiresAt,
        expected: this.deps.transitionState.precondition(observed, 'unexpired'),
      });
      return { status: 'review', payload: review };
    }
    if (choice.stage === 'choose' && /^agregar$/iu.test(command)) {
      const updated: ExpenseCategoryChoiceState = { ...choice, stage: 'confirm' };
      await this.deps.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_CORRECTING',
        payload: updated as unknown as Record<string, unknown>,
        expiresAt: observed.expiresAt,
        expected: this.deps.transitionState.precondition(observed, 'unexpired'),
      });
      return { status: 'confirm', choice: updated };
    }
    if (choice.stage === 'confirm' && /^no$/iu.test(command)) {
      const { presentation: _presentation, ...base } = choice;
      const updated: ExpenseCategoryChoiceState = { ...base, stage: 'choose' };
      await this.deps.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_CORRECTING',
        payload: updated as unknown as Record<string, unknown>,
        expiresAt: observed.expiresAt,
        expected: this.deps.transitionState.precondition(observed, 'unexpired'),
      });
      return { status: 'choose', choice: updated };
    }
    let selected: { id: string; name: string; add: boolean } | null = null;
    const options =
      choice.kind === 'subcategory'
        ? choice.baseline.subcategories.filter((row) => row.categoryId === choice.parentCategoryId)
        : choice.baseline.categories;
    if (choice.stage === 'confirm' && /^confirmar agregar$/iu.test(command)) {
      const existing = options.find(
        (row) => row.normalizedName === normalizeName(choice.attemptedName),
      );
      if (existing?.isActive) return { status: 'invalid' };
      selected = {
        id: existing?.id ?? randomUUID(),
        name: existing?.name ?? choice.attemptedName,
        add: true,
      };
    } else if (choice.stage === 'choose') {
      const match = command.match(/^elegir\s+(.+)$/iu);
      const named = match?.[1] ?? (/^s[ií]$/iu.test(command) ? choice.suggestedName : null);
      const existing =
        named && options.find((row) => row.isActive && row.normalizedName === normalizeName(named));
      if (existing) selected = { id: existing.id, name: existing.name, add: false };
    }
    if (!selected) return { status: 'invalid' };
    return this.commitSelected(
      input.userId,
      observed,
      choice,
      selected,
      input.channel ?? 'telegram',
    );
  }

  async selectDisplayedOption(
    input: SelectDisplayedExpenseChoiceInput,
  ): Promise<DisplayedExpenseChoiceResult> {
    try {
      const context = await this.validateDisplayed(input);
      if (!context) return { status: 'stale' };
      const selected = context.choice.presentation?.options.find(
        (option) => option.position === input.position,
      );
      if (!selected) return { status: 'clarification_required', reason: 'not_found' };
      return await this.commitSelected(
        input.userId,
        context.observed,
        context.choice,
        { id: selected.id, name: selected.label, add: false },
        'telegram',
        true,
      );
    } catch (error) {
      return { status: error instanceof StaleConversationStateError ? 'stale' : 'unavailable' };
    }
  }

  async actDisplayedControl(
    input: Omit<SelectDisplayedExpenseChoiceInput, 'position'> & { action: 'b' | 'a' },
  ): Promise<ExpenseCategoryChoiceOutcome> {
    const context = await this.validateDisplayed(input);
    if (!context) return { status: 'stale' };
    const { observed, choice } = context;
    if (input.action === 'b') {
      const review = {
        ...choice.original,
        ...(choice.kind === 'category' && choice.sourceConfigVersion
          ? { correctionCycles: choice.correctionCycles }
          : {}),
        reviewBinding: advanceExpenseReviewBinding(choice.original.reviewBinding),
      };
      await this.deps.transitionState.execute({
        userId: input.userId,
        targetState: 'EXPENSE_REVIEW',
        payload: review,
        expiresAt: observed.expiresAt,
        expected: input.expected,
      });
      return { status: 'review', payload: review };
    }
    const { presentation: _presentation, ...base } = choice;
    const updated: ExpenseCategoryChoiceState = { ...base, stage: 'confirm' };
    await this.deps.transitionState.execute({
      userId: input.userId,
      targetState: 'EXPENSE_CORRECTING',
      payload: { ...updated },
      expiresAt: observed.expiresAt,
      expected: input.expected,
    });
    return { status: 'confirm', choice: updated };
  }

  private async validateDisplayed(input: Omit<SelectDisplayedExpenseChoiceInput, 'position'>) {
    const checked = await this.deps.snapshotValidator?.execute(input);
    if (checked?.status !== 'current') return null;
    const observed = checked.state;
    const choice = parseExpenseCategoryChoice(observed.statePayload);
    const presentation = choice?.presentation;
    const receipt = Date.parse(input.receivedAt);
    if (
      observed.currentState !== 'EXPENSE_CORRECTING' ||
      !choice ||
      choice.kind !== 'category' ||
      choice.stage !== 'choose' ||
      !presentation?.presentedAt ||
      presentation.presentationId !== input.presentationId ||
      !Number.isFinite(receipt) ||
      receipt <= Date.parse(presentation.presentedAt) ||
      !observed.expiresAt ||
      receipt >= observed.expiresAt.getTime() ||
      getFinancialExecutionClaim(observed.statePayload) ||
      (observed.statePayload?.executionClaim !== null &&
        observed.statePayload?.executionClaim !== undefined)
    )
      return null;
    const config = await this.deps.configs?.findByUserId(input.userId);
    if (
      !config ||
      !config.isActive ||
      config.userId !== input.userId ||
      config.id !== choice.sourceConfigId ||
      expenseChoiceConfigVersion(config) !== choice.sourceConfigVersion
    )
      return null;
    const current = await this.deps.commit.load(config.id);
    if (!isDeepStrictEqual(current, choice.baseline)) return null;
    await this.deps.transitionState.assertExecutionIsCurrent(input.userId);
    const final = await this.deps.snapshotValidator?.execute(input);
    return final?.status === 'current' ? { observed, choice } : null;
  }

  private async commitSelected(
    userId: string,
    observed: ConversationState,
    choice: ExpenseCategoryChoiceState,
    selected: { id: string; name: string; add: boolean },
    channel: 'telegram' | 'whatsapp',
  ): Promise<ExpenseCategoryChoiceOutcome>;
  private async commitSelected(
    userId: string,
    observed: ConversationState,
    choice: ExpenseCategoryChoiceState,
    selected: { id: string; name: string; add: boolean },
    channel: 'telegram' | 'whatsapp',
    displayed: true,
  ): Promise<DisplayedExpenseChoiceResult>;
  private async commitSelected(
    userId: string,
    observed: ConversationState,
    choice: ExpenseCategoryChoiceState,
    selected: { id: string; name: string; add: boolean },
    channel: 'telegram' | 'whatsapp',
    displayed = false,
  ): Promise<ExpenseCategoryChoiceOutcome | DisplayedExpenseChoiceResult> {
    const keepChild =
      selected.id === choice.original.resolvedCategoryId &&
      choice.baseline.subcategories.some(
        (child) =>
          child.id === choice.original.resolvedSubcategoryId &&
          child.categoryId === selected.id &&
          child.isActive,
      );
    const nextCategory: ExpenseReviewPayload = {
      ...choice.proposed,
      ...(choice.kind === 'category' && choice.sourceConfigVersion
        ? { correctionCycles: choice.correctionCycles }
        : {}),
      extracted: {
        ...choice.proposed.extracted,
        categoriaRaw: selected.name,
        subcategoriaRaw: keepChild ? choice.proposed.extracted.subcategoriaRaw : null,
        confianzaCategoria: 'alta',
        confianzaSubcategoria: keepChild ? choice.proposed.extracted.confianzaSubcategoria : 'nula',
      },
      resolvedCategory: selected.name,
      resolvedCategoryId: selected.id,
      categoryStatus: 'confirmed',
      resolvedSubcategory: keepChild ? (choice.proposed.resolvedSubcategory ?? null) : null,
      resolvedSubcategoryId: keepChild ? (choice.proposed.resolvedSubcategoryId ?? null) : null,
      subcategoryStatus: keepChild ? (choice.proposed.subcategoryStatus ?? 'none') : 'none',
      reviewBinding: advanceExpenseReviewBinding(choice.original.reviewBinding),
    };
    const next: ExpenseReviewPayload =
      choice.kind === 'subcategory'
        ? {
            ...choice.proposed,
            extracted: {
              ...choice.proposed.extracted,
              subcategoriaRaw: selected.name,
              confianzaSubcategoria: 'alta',
            },
            resolvedSubcategory: selected.name,
            resolvedSubcategoryId: selected.id,
            subcategoryStatus: 'confirmed',
            subcategoryEnabled: true,
            reviewBinding: advanceExpenseReviewBinding(choice.original.reviewBinding),
          }
        : nextCategory;
    await this.deps.transitionState.assertExecutionIsCurrent(userId);
    const result = await this.deps.commit.execute({
      userId: userId,
      channel,
      expected: this.deps.transitionState.precondition(observed, 'unexpired'),
      choice,
      selected,
      next,
      assertExecutionCurrent: () => this.deps.transitionState.assertExecutionIsCurrent(userId),
    });
    if (result.status === 'updated') {
      this.deps.transitionState.adoptCommittedState(result.state);
      return { status: 'review', payload: next };
    }
    if (displayed) return { status: result.status };
    if (result.status === 'conflict') {
      const baseline = await this.deps.commit.load(choice.sourceConfigId);
      const refreshed: ExpenseCategoryChoiceState = { ...choice, stage: 'choose', baseline };
      await this.deps.transitionState.execute({
        userId: userId,
        targetState: 'EXPENSE_CORRECTING',
        payload: refreshed as unknown as Record<string, unknown>,
        expiresAt: observed.expiresAt,
        expected: this.deps.transitionState.precondition(observed, 'unexpired'),
      });
      return { status: 'choose', choice: refreshed };
    }
    return { status: 'stale' };
  }
}

export interface SelectDisplayedExpenseChoiceInput {
  readonly userId: string;
  readonly expected: ConversationStatePrecondition;
  readonly presentationId: string;
  readonly position: number;
  readonly receivedAt: string;
}
export type DisplayedExpenseChoiceResult =
  | { readonly status: 'review'; readonly payload: ExpenseReviewPayload }
  | {
      readonly status: 'clarification_required';
      readonly reason: 'ambiguous_reference' | 'not_found';
    }
  | { readonly status: 'stale' | 'conflict' | 'unavailable' };
