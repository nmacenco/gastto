import type { DispatchOptionSelectionInput } from '../spreadsheet/DispatchOptionSelection';
import type { IUserRepository } from '../../../domain/ports/repositories';
import {
  projectOptionSelectionSnapshot,
  type ResolveOptionReference,
} from '../../services/semantic-router/ResolveOptionReference';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import type {
  ResolveExpenseCategoryChoice,
  DisplayedExpenseChoiceResult,
} from './ResolveExpenseCategoryChoice';

export class DispatchExpenseChoiceSelection {
  constructor(
    private readonly deps: {
      users: Pick<IUserRepository, 'findByMessagingIdentity'>;
      snapshotValidator: Pick<ValidateConversationSnapshot, 'execute'>;
      resolver: Pick<ResolveOptionReference, 'execute'>;
      resolveChoice: Pick<ResolveExpenseCategoryChoice, 'selectDisplayedOption'>;
    },
  ) {}

  async execute(
    input: DispatchOptionSelectionInput & { readonly receivedAt: string },
  ): Promise<DisplayedExpenseChoiceResult> {
    if (input.channel !== 'telegram' || input.snapshot.state !== 'EXPENSE_CORRECTING')
      return { status: 'stale' };
    const identity = await this.deps.users.findByMessagingIdentity(input.channel, input.externalId);
    if (identity?.userId !== input.userId) return { status: 'stale' };
    const checked = await this.deps.snapshotValidator.execute(input);
    if (checked.status !== 'current') return { status: 'stale' };
    const current = projectOptionSelectionSnapshot(checked.state);
    if (current?.state !== 'EXPENSE_CORRECTING') return { status: 'stale' };
    const result = this.deps.resolver.execute({
      userReference: input.decision.userReference,
      expected: input.snapshot,
      current,
    });
    if (result.status === 'stale') return { status: 'stale' };
    if (result.status !== 'resolved')
      return {
        status: 'clarification_required',
        reason: result.status === 'ambiguous' ? 'ambiguous_reference' : 'not_found',
      };
    return this.deps.resolveChoice.selectDisplayedOption({
      userId: input.userId,
      expected: input.expected,
      presentationId: current.presentationId,
      position: result.position,
      receivedAt: input.receivedAt,
    });
  }
}
