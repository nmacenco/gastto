// LAYER: Domain
// Strict channel-neutral callback contract for typed financial controls
// (undo and save retry). Values are opaque references the application issues
// and validates against persisted state; they never authorize an effect alone.

import { isExpenseReviewOperationId } from './expense-review-binding';

export type FinancialControlCallback =
  | { readonly family: 'undo'; readonly action: 'immediate'; readonly expenseId: string }
  | {
      readonly family: 'undo';
      readonly action: 'confirm' | 'cancel';
      readonly operationId: string;
      readonly revision: number;
    }
  | {
      readonly family: 'retry';
      readonly action: 'retry' | 'reconfigure';
      readonly operationId: string;
      readonly revision: number;
    };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNDO_PREFIX = 'ud1:';
const RETRY_PREFIX = 'rt1:';
const UNDO_CODE_TO_ACTION = { e: 'confirm', x: 'cancel' } as const;
const RETRY_CODE_TO_ACTION = { r: 'retry', g: 'reconfigure' } as const;

export function isFinancialControlCallbackData(data: string): boolean {
  return data.startsWith(UNDO_PREFIX) || data.startsWith(RETRY_PREFIX);
}

export function encodeUndoImmediateCallback(expenseId: string): string {
  if (!UUID_PATTERN.test(expenseId)) throw new Error('Invalid expense ID for undo control');
  return `${UNDO_PREFIX}i:${expenseId}`;
}

export function encodeUndoConfirmationCallback(
  action: 'confirm' | 'cancel',
  operationId: string,
  revision: number,
): string {
  if (!isExpenseReviewOperationId(operationId)) throw new Error('Invalid undo operation ID');
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('Invalid undo revision');
  }
  const code = action === 'confirm' ? 'e' : 'x';
  return `${UNDO_PREFIX}${code}:${operationId}:${revision.toString(36)}`;
}

export function encodeRetryControlCallback(
  action: 'retry' | 'reconfigure',
  operationId: string,
  revision: number,
): string {
  if (!isExpenseReviewOperationId(operationId)) throw new Error('Invalid retry operation ID');
  if (!Number.isSafeInteger(revision) || revision < 1) {
    throw new Error('Invalid retry revision');
  }
  const code = action === 'retry' ? 'r' : 'g';
  return `${RETRY_PREFIX}${code}:${operationId}:${revision.toString(36)}`;
}

function parseRetryCallback(data: string): FinancialControlCallback | null {
  const parts = data.split(':');
  const action = RETRY_CODE_TO_ACTION[parts[1] as keyof typeof RETRY_CODE_TO_ACTION];
  if (!action || parts.length !== 4) return null;
  const operationId = parts[2] ?? '';
  const encodedRevision = parts[3] ?? '';
  if (!isExpenseReviewOperationId(operationId)) return null;
  if (!/^[1-9a-z][0-9a-z]*$/.test(encodedRevision)) return null;
  const revision = Number.parseInt(encodedRevision, 36);
  if (!Number.isSafeInteger(revision) || revision < 1) return null;
  return { family: 'retry', action, operationId, revision };
}

export function parseFinancialControlCallback(data: string): FinancialControlCallback | null {
  if (data.startsWith(RETRY_PREFIX)) return parseRetryCallback(data);
  if (!data.startsWith(UNDO_PREFIX)) return null;
  const parts = data.split(':');
  const code = parts[1];
  if (code === 'i') {
    if (parts.length !== 3 || !UUID_PATTERN.test(parts[2] ?? '')) return null;
    return { family: 'undo', action: 'immediate', expenseId: parts[2]! };
  }
  if (code === 'e' || code === 'x') {
    if (parts.length !== 4) return null;
    const operationId = parts[2] ?? '';
    const encodedRevision = parts[3] ?? '';
    if (!isExpenseReviewOperationId(operationId)) return null;
    if (!/^[1-9a-z][0-9a-z]*$/.test(encodedRevision)) return null;
    const revision = Number.parseInt(encodedRevision, 36);
    if (!Number.isSafeInteger(revision) || revision < 1) return null;
    return {
      family: 'undo',
      action: UNDO_CODE_TO_ACTION[code],
      operationId,
      revision,
    };
  }
  return null;
}
