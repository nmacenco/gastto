import { describe, expect, it, vi } from 'vitest';
import { TelegramFinancialControlPresenter } from './TelegramFinancialControlPresenter';
import { parseFinancialControlCallback } from '../../../domain/value-objects/financial-control-callback';

const EXPENSE_ID = '6f1d2a3e-4b5c-4d6e-8f70-123456789abc';

describe('TelegramFinancialControlPresenter', () => {
  it('renders the immediate undo as an opaque callback for the saved expense', async () => {
    const sendMessageWithInlineKeyboard = vi.fn().mockResolvedValue({ status: 'success' });
    const presenter = new TelegramFinancialControlPresenter({
      sendMessageWithInlineKeyboard,
    });

    await presenter.presentImmediateUndo('chat-1', 'Guardado', EXPENSE_ID);

    const [chatId, text, buttons] = sendMessageWithInlineKeyboard.mock.calls[0] as [
      string,
      string,
      { text: string; callbackData: string }[][],
    ];
    expect(chatId).toBe('chat-1');
    expect(text).toBe('Guardado');
    expect(buttons).toEqual([[{ text: 'Deshacer', callbackData: `ud1:i:${EXPENSE_ID}` }]]);
    expect(parseFinancialControlCallback(buttons[0]![0]!.callbackData)).toMatchObject({
      action: 'immediate',
      expenseId: EXPENSE_ID,
    });
  });

  it('renders confirm and cancel controls bound to the presented revision', async () => {
    const sendMessageWithInlineKeyboard = vi.fn().mockResolvedValue({ status: 'success' });
    const presenter = new TelegramFinancialControlPresenter({
      sendMessageWithInlineKeyboard,
    });

    await presenter.presentUndoConfirmation('chat-1', 'Eliminar?', {
      operationId: 'abcdefghijklmnopqrstuv',
      revision: 3,
      presentedAt: null,
    });

    const [, , buttons] = sendMessageWithInlineKeyboard.mock.calls[0] as [
      string,
      string,
      { text: string; callbackData: string }[][],
    ];
    expect(buttons.map((row) => row[0]!.text)).toEqual(['Eliminar último', 'Cancelar']);
    expect(parseFinancialControlCallback(buttons[0]![0]!.callbackData)).toEqual({
      family: 'undo',
      action: 'confirm',
      operationId: 'abcdefghijklmnopqrstuv',
      revision: 3,
    });
    expect(parseFinancialControlCallback(buttons[1]![0]!.callbackData)).toEqual({
      family: 'undo',
      action: 'cancel',
      operationId: 'abcdefghijklmnopqrstuv',
      revision: 3,
    });
  });

  it('renders retry and reconfigure controls bound to the presented authorization', async () => {
    const sendMessageWithInlineKeyboard = vi.fn().mockResolvedValue({ status: 'success' });
    const presenter = new TelegramFinancialControlPresenter({
      sendMessageWithInlineKeyboard,
    });

    await presenter.presentRetryAuthorization('chat-1', 'Falló', {
      operationId: 'abcdefghijklmnopqrstuv',
      revision: 2,
      presentedAt: null,
    });

    const [, , buttons] = sendMessageWithInlineKeyboard.mock.calls[0] as [
      string,
      string,
      { text: string; callbackData: string }[][],
    ];
    expect(buttons.map((row) => row[0]!.text)).toEqual(['Reintentar', 'Reconfigurar']);
    expect(parseFinancialControlCallback(buttons[0]![0]!.callbackData)).toMatchObject({
      family: 'retry',
      action: 'retry',
      revision: 2,
    });
    expect(parseFinancialControlCallback(buttons[1]![0]!.callbackData)).toMatchObject({
      family: 'retry',
      action: 'reconfigure',
      revision: 2,
    });
  });
});
