import type {
  ConversationState,
  ConversationStatePrecondition,
} from '../../domain/entities/ConversationState';
import type { ExpenseReviewPayload } from '../../domain/value-objects/expense-review-payload';
import type { ExpenseCategoryChoiceState } from '../use-cases/expense/ExpenseCategoryChoiceState';
import type { VocabularySnapshot } from './SettingsVocabularyCommit';

export type ExpenseChoiceSuccessor =
  | { readonly kind: 'review'; readonly payload: ExpenseReviewPayload }
  | { readonly kind: 'choice'; readonly payload: ExpenseCategoryChoiceState };

export interface ExpenseCategoryChoiceCommit {
  load(spreadsheetId: string): Promise<VocabularySnapshot>;
  execute(input: {
    userId: string;
    /** Trusted transport context; omitted legacy callers fail closed as Telegram. */
    channel?: 'telegram' | 'whatsapp';
    expected: ConversationStatePrecondition;
    choice: ExpenseCategoryChoiceState;
    selected: { id: string; name: string; add: boolean };
    next: ExpenseChoiceSuccessor;
    catalogEvidence?: {
      readonly kind: 'presented_catalog';
      readonly presentationId: string;
      readonly receivedAt: string;
    };
    assertExecutionCurrent?: () => Promise<void>;
  }): Promise<{ status: 'updated'; state: ConversationState } | { status: 'stale' | 'conflict' }>;
}
