export type ExpenseChoiceAction = 's' | 'b' | 'x' | 'a' | 'p' | 'n';
export type ExpenseChoiceCallback =
  | { action: 's'; reference: string; position: number }
  | { action: Exclude<ExpenseChoiceAction, 's'>; reference: string };

export function parseExpenseChoiceCallback(value: string): ExpenseChoiceCallback | null {
  const match = /^ec1:([sbxapn]):([A-Za-z0-9_-]{22})(?::([1-9a-k]))?$/.exec(value);
  if (!match || match[0] !== value) return null;
  const [, action, reference, position] = match;
  if (!reference) return null;
  if (action === 's')
    return position ? { action, reference, position: parseInt(position, 36) } : null;
  if (position !== undefined) return null;
  if (action === 'b' || action === 'x' || action === 'a' || action === 'p' || action === 'n')
    return { action, reference };
  return null;
}

export function encodeExpenseChoiceCallback(callback: ExpenseChoiceCallback): string {
  const value = `ec1:${callback.action}:${callback.reference}${callback.action === 's' ? `:${callback.position.toString(36)}` : ''}`;
  if (!parseExpenseChoiceCallback(value)) throw new Error('Invalid expense choice callback');
  return value;
}

export type ExpenseCatalogCallback = { action: 'c' | 'r' | 'b' | 'x'; reference: string };
export function parseExpenseCatalogCallback(value: string): ExpenseCatalogCallback | null {
  const match = /^eca1:([crbx]):([A-Za-z0-9_-]{22})$/.exec(value);
  if (!match || match[0] !== value) return null;
  const action = match[1];
  const reference = match[2];
  return reference && (action === 'c' || action === 'r' || action === 'b' || action === 'x')
    ? { action, reference }
    : null;
}
export function encodeExpenseCatalogCallback(callback: ExpenseCatalogCallback): string {
  const value = `eca1:${callback.action}:${callback.reference}`;
  if (!parseExpenseCatalogCallback(value)) throw new Error('Invalid expense catalog callback');
  return value;
}
