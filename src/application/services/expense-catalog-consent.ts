import type { ExpenseCategoryChoiceState } from '../use-cases/expense/ExpenseCategoryChoiceState';

/** Evidence is useful only with an already parsed, matching persisted envelope. */
export function hasPresentedCatalogConsent(
  choice: ExpenseCategoryChoiceState,
  evidence: { presentationId: string; receivedAt: string } | undefined,
  expiresAt: Date | null,
): boolean {
  const presentation = choice.catalogPresentation;
  const receipt = Date.parse(evidence?.receivedAt ?? '');
  return (
    choice.stage === 'confirm' &&
    !!presentation?.presentedAt &&
    presentation.presentationId === evidence?.presentationId &&
    Number.isFinite(receipt) &&
    receipt > Date.parse(presentation.presentedAt) &&
    expiresAt !== null &&
    receipt < expiresAt.getTime() &&
    expiresAt.getTime() > Date.now()
  );
}
