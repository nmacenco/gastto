import { hasPresentedCatalogConsent } from '../../../application/services/expense-catalog-consent';
import { prepareExpenseChoiceSuccessor } from '../../../application/services/prepareExpenseChoiceSuccessor';
import { expenseChoiceConfigVersion } from '../../../application/services/expense-choice-controls';
import { isDeepStrictEqual } from 'node:util';
import { and, eq, gt, inArray, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../schema';
import {
  conversationStates,
  spreadsheetConfigs,
  userCategories,
  userSubcategories,
} from '../schema';
import type { ExpenseCategoryChoiceCommit } from '../../../application/ports/ExpenseCategoryChoiceCommit';
import { parseExpenseCategoryChoice } from '../../../application/use-cases/expense/ExpenseCategoryChoiceState';
import { normalizeExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import { FSM_STATES, type ConversationState } from '../../../domain/entities/ConversationState';
import {
  loadVocabularySnapshot,
  persistVocabularySnapshot,
  VocabularyIdentityConflict,
} from './categoryVocabularyPersistence';
import { sameSnapshot } from './DrizzleSettingsVocabularyCommit';

class StaleChoice extends Error {}
class ConflictingChoice extends Error {}

export class DrizzleExpenseCategoryChoiceCommit implements ExpenseCategoryChoiceCommit {
  constructor(private readonly db: PostgresJsDatabase<typeof schema>) {}

  load(spreadsheetId: string) {
    return loadVocabularySnapshot(this.db, spreadsheetId);
  }

  async execute(
    input: Parameters<ExpenseCategoryChoiceCommit['execute']>[0],
  ): ReturnType<ExpenseCategoryChoiceCommit['execute']> {
    if (
      input.expected.currentState !== 'EXPENSE_CORRECTING' ||
      input.expected.expiry !== 'unexpired'
    )
      return { status: 'stale' };
    try {
      const committed = await this.db.transaction(async (tx): Promise<ConversationState> => {
        const [state] = await tx
          .select()
          .from(conversationStates)
          .where(eq(conversationStates.userId, input.userId))
          .for('update');
        if (
          !state ||
          state.currentState !== 'EXPENSE_CORRECTING' ||
          state.revision.toString() !== input.expected.revision ||
          !state.expiresAt ||
          state.expiresAt.getTime() <= Date.now()
        )
          throw new StaleChoice();
        const stored = parseExpenseCategoryChoice(state.statePayload);
        if (
          !stored ||
          stored.choiceId !== input.choice.choiceId ||
          stored.stage !== input.choice.stage ||
          !isDeepStrictEqual(stored, parseExpenseCategoryChoice(input.choice)) ||
          (state.statePayload as Record<string, unknown> | null)?.executionClaim !== undefined
        )
          throw new StaleChoice();
        if (
          input.selected.add &&
          (stored.stage !== 'confirm' ||
            (input.channel !== 'whatsapp' &&
              (!input.catalogEvidence ||
                input.catalogEvidence.kind !== 'presented_catalog' ||
                !hasPresentedCatalogConsent(stored, input.catalogEvidence, state.expiresAt))))
        )
          throw new StaleChoice();
        if (!input.selected.add && stored.stage !== 'choose') throw new StaleChoice();
        const [config] = await tx
          .select()
          .from(spreadsheetConfigs)
          .where(
            and(eq(spreadsheetConfigs.userId, input.userId), eq(spreadsheetConfigs.isActive, true)),
          )
          .for('update');
        if (!config || config.id !== stored.sourceConfigId) throw new StaleChoice();
        if (
          stored.sourceConfigVersion &&
          expenseChoiceConfigVersion(config) !== stored.sourceConfigVersion
        )
          throw new ConflictingChoice();
        if (
          !input.selected.add &&
          input.channel !== 'whatsapp' &&
          (!stored.presentation?.presentedAt ||
            !stored.presentation.options.some(
              (option) => option.id === input.selected.id && option.label === input.selected.name,
            ))
        )
          throw new StaleChoice();
        // Configuration writers take the same config lock. Lock existing catalog rows as well,
        // so a selected parent/child cannot be renamed, moved or deactivated during this commit.
        const lockedParents = await tx
          .select({ id: userCategories.id })
          .from(userCategories)
          .where(eq(userCategories.spreadsheetId, config.id))
          .for('update');
        if (lockedParents.length)
          await tx
            .select({ id: userSubcategories.id })
            .from(userSubcategories)
            .where(
              inArray(
                userSubcategories.categoryId,
                lockedParents.map((row) => row.id),
              ),
            )
            .for('update');
        const current = await loadVocabularySnapshot(tx, config.id);
        if (!sameSnapshot(current, stored.baseline)) throw new ConflictingChoice();
        const normalized = input.selected.name.trim().toLowerCase();
        const parent =
          stored.kind === 'subcategory'
            ? current.categories.find(
                (row) =>
                  row.id === stored.parentCategoryId &&
                  row.isActive &&
                  row.name === stored.parentCategoryName,
              )
            : null;
        if (stored.kind === 'subcategory' && !parent) throw new ConflictingChoice();
        const existing =
          stored.kind === 'subcategory'
            ? current.subcategories.find(
                (row) => row.categoryId === parent!.id && row.normalizedName === normalized,
              )
            : current.categories.find((row) => row.normalizedName === normalized);
        let successorBaseline = current;
        if (input.selected.add) {
          if (
            normalized !== stored.attemptedName.trim().toLowerCase() ||
            existing?.isActive ||
            (existing && existing.id !== input.selected.id)
          )
            throw new ConflictingChoice();
          const draft =
            stored.kind === 'subcategory'
              ? {
                  categories: current.categories,
                  subcategories: existing
                    ? current.subcategories.map((row) =>
                        row.id === existing.id ? { ...row, isActive: true } : row,
                      )
                    : [
                        ...current.subcategories,
                        {
                          id: input.selected.id,
                          categoryId: parent!.id,
                          name: input.selected.name.trim(),
                          normalizedName: normalized,
                          isActive: true,
                        },
                      ],
                }
              : {
                  categories: existing
                    ? current.categories.map((row) =>
                        row.id === existing.id ? { ...row, isActive: true } : row,
                      )
                    : [
                        ...current.categories,
                        {
                          id: input.selected.id,
                          name: input.selected.name.trim(),
                          normalizedName: normalized,
                          isActive: true,
                        },
                      ],
                  subcategories: current.subcategories,
                };
          await input.assertExecutionCurrent?.();
          await persistVocabularySnapshot(tx, config.id, current, draft);
          successorBaseline = draft;
        } else if (!existing?.isActive || existing.id !== input.selected.id)
          throw new ConflictingChoice();
        const next =
          input.next.kind === 'review'
            ? normalizeExpenseReviewPayload(input.next.payload)
            : parseExpenseCategoryChoice(input.next.payload);
        if (!next) throw new ConflictingChoice();
        const candidateBinding =
          input.next.kind === 'review'
            ? normalizeExpenseReviewPayload(input.next.payload).reviewBinding
            : undefined;
        const expected = prepareExpenseChoiceSuccessor(
          stored,
          input.selected,
          successorBaseline,
          input.next.kind === 'choice' ? input.next.payload.choiceId : stored.choiceId,
          candidateBinding ?? undefined,
        );
        const normalizedExpected =
          expected.kind === 'review'
            ? { kind: 'review', payload: normalizeExpenseReviewPayload(expected.payload) }
            : { kind: 'choice', payload: parseExpenseCategoryChoice(expected.payload) };
        if (!isDeepStrictEqual(normalizedExpected, { kind: input.next.kind, payload: next }))
          throw new ConflictingChoice();
        if (
          input.next.kind === 'choice' &&
          (input.next.payload.choiceId === stored.choiceId || input.next.payload.presentation)
        )
          throw new ConflictingChoice();
        const priorBinding = stored.original.reviewBinding;
        if (
          input.next.kind === 'review' &&
          (candidateBinding?.presentedAt !== null ||
            candidateBinding?.revision !==
              (priorBinding && priorBinding.revision !== Number.MAX_SAFE_INTEGER
                ? priorBinding.revision + 1
                : 1) ||
            (priorBinding &&
              priorBinding.revision !== Number.MAX_SAFE_INTEGER &&
              candidateBinding?.operationId !== priorBinding.operationId))
        )
          throw new ConflictingChoice();
        await input.assertExecutionCurrent?.();
        const [updated] = await tx
          .update(conversationStates)
          .set({
            currentState: input.next.kind === 'choice' ? 'EXPENSE_CORRECTING' : 'EXPENSE_REVIEW',
            statePayload: { ...next },
            revision: sql`${conversationStates.revision} + 1`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(conversationStates.userId, input.userId),
              eq(conversationStates.revision, BigInt(input.expected.revision)),
              eq(conversationStates.currentState, 'EXPENSE_CORRECTING'),
              gt(conversationStates.expiresAt, sql`now()`),
            ),
          )
          .returning();
        if (!updated) throw new StaleChoice();
        return {
          userId: updated.userId,
          revision: updated.revision.toString(),
          currentState:
            FSM_STATES.find((value) => value === updated.currentState) ?? 'EXPENSE_REVIEW',
          statePayload: updated.statePayload as Record<string, unknown> | null,
          enteredAt: updated.enteredAt,
          expiresAt: updated.expiresAt,
          updatedAt: updated.updatedAt,
        };
      });
      return { status: 'updated', state: committed };
    } catch (error) {
      if (error instanceof StaleChoice) return { status: 'stale' };
      if (error instanceof ConflictingChoice || error instanceof VocabularyIdentityConflict)
        return { status: 'conflict' };
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505')
        return { status: 'conflict' };
      throw error;
    }
  }
}
