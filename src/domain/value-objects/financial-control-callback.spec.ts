import { describe, expect, it } from 'vitest';
import {
  encodeRetryControlCallback,
  encodeUndoConfirmationCallback,
  encodeUndoImmediateCallback,
  isFinancialControlCallbackData,
  parseFinancialControlCallback,
} from './financial-control-callback';

const EXPENSE_ID = '6f1d2a3e-4b5c-4d6e-8f70-123456789abc';
const OPERATION_ID = 'abcdefghijklmnopqrstuv';

describe('financial control callbacks', () => {
  it('round-trips immediate and delayed undo controls within Telegram limits', () => {
    const immediate = encodeUndoImmediateCallback(EXPENSE_ID);
    const confirm = encodeUndoConfirmationCallback('confirm', OPERATION_ID, 12);
    const cancel = encodeUndoConfirmationCallback('cancel', OPERATION_ID, 1);

    expect(parseFinancialControlCallback(immediate)).toEqual({
      family: 'undo',
      action: 'immediate',
      expenseId: EXPENSE_ID,
    });
    expect(parseFinancialControlCallback(confirm)).toEqual({
      family: 'undo',
      action: 'confirm',
      operationId: OPERATION_ID,
      revision: 12,
    });
    expect(parseFinancialControlCallback(cancel)).toEqual({
      family: 'undo',
      action: 'cancel',
      operationId: OPERATION_ID,
      revision: 1,
    });
    for (const value of [immediate, confirm, cancel]) {
      expect(new TextEncoder().encode(value).length).toBeLessThanOrEqual(64);
      expect(isFinancialControlCallbackData(value)).toBe(true);
    }
  });

  it.each([
    'ud1:x',
    'ud1:i:not-a-uuid',
    'ud1:e:short:1',
    `ud1:e:${OPERATION_ID}:0`,
    `ud1:e:${OPERATION_ID}:1:extra`,
    `ud1:z:${OPERATION_ID}:1`,
    `ud1:e:${OPERATION_ID}:zz!`,
    `er1:c:${OPERATION_ID}:1`,
    '',
  ])('rejects malformed or foreign callback data %j', (value) => {
    expect(parseFinancialControlCallback(value)).toBeNull();
  });

  it('rejects encoding of invalid references', () => {
    expect(() => encodeUndoImmediateCallback('not-a-uuid')).toThrow();
    expect(() => encodeUndoConfirmationCallback('confirm', 'short', 1)).toThrow();
    expect(() => encodeUndoConfirmationCallback('confirm', OPERATION_ID, 0)).toThrow();
  });

  it('round-trips retry and reconfigure controls within Telegram limits', () => {
    const retry = encodeRetryControlCallback('retry', OPERATION_ID, 3);
    const reconfigure = encodeRetryControlCallback('reconfigure', OPERATION_ID, 3);

    expect(parseFinancialControlCallback(retry)).toEqual({
      family: 'retry',
      action: 'retry',
      operationId: OPERATION_ID,
      revision: 3,
    });
    expect(parseFinancialControlCallback(reconfigure)).toEqual({
      family: 'retry',
      action: 'reconfigure',
      operationId: OPERATION_ID,
      revision: 3,
    });
    for (const value of [retry, reconfigure]) {
      expect(new TextEncoder().encode(value).length).toBeLessThanOrEqual(64);
      expect(isFinancialControlCallbackData(value)).toBe(true);
    }
  });

  it.each([`rt1:x:${OPERATION_ID}:1`, `rt1:r:${OPERATION_ID}:0`, `rt1:r:${OPERATION_ID}`])(
    'rejects malformed retry callback %j',
    (value) => {
      expect(parseFinancialControlCallback(value)).toBeNull();
    },
  );
});
