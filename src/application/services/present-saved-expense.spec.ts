import { describe, expect, it, vi } from 'vitest';
import { presentSavedExpense } from './present-saved-expense';

const EXPENSE_ID = '6f1d2a3e-4b5c-4d6e-8f70-123456789abc';

describe('presentSavedExpense', () => {
  it('attaches the immediate undo control on Telegram when delivered', async () => {
    const sendMessage = vi.fn();
    const presentImmediateUndo = vi.fn().mockResolvedValue({ status: 'success' });

    await presentSavedExpense(
      {
        messagingPort: { sendMessage },
        controls: {
          presentImmediateUndo,
          presentUndoConfirmation: vi.fn(),
          presentRetryAuthorization: vi.fn(),
        },
      },
      { chatId: 'chat-1', channel: 'telegram', text: 'Guardado', expenseId: EXPENSE_ID },
    );

    expect(presentImmediateUndo).toHaveBeenCalledWith('chat-1', 'Guardado', EXPENSE_ID);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('falls back to plain text when the control delivery fails', async () => {
    const sendMessage = vi.fn().mockResolvedValue({ status: 'success' });
    const presentImmediateUndo = vi.fn().mockResolvedValue({ status: 'failure', errorCode: 'x' });

    await presentSavedExpense(
      {
        messagingPort: { sendMessage },
        controls: {
          presentImmediateUndo,
          presentUndoConfirmation: vi.fn(),
          presentRetryAuthorization: vi.fn(),
        },
      },
      { chatId: 'chat-1', channel: 'telegram', text: 'Guardado', expenseId: EXPENSE_ID },
    );

    expect(sendMessage).toHaveBeenCalledWith('chat-1', 'Guardado');
  });

  it.each([
    { name: 'WhatsApp', channel: 'whatsapp' as const, expenseId: EXPENSE_ID, controls: true },
    {
      name: 'a missing expense ID',
      channel: 'telegram' as const,
      expenseId: undefined,
      controls: true,
    },
    {
      name: 'no controls port',
      channel: 'telegram' as const,
      expenseId: EXPENSE_ID,
      controls: false,
    },
  ])('sends plain text without a control for $name', async ({ channel, expenseId, controls }) => {
    const sendMessage = vi.fn().mockResolvedValue({ status: 'success' });
    const presentImmediateUndo = vi.fn();

    await presentSavedExpense(
      {
        messagingPort: { sendMessage },
        controls: controls
          ? {
              presentImmediateUndo,
              presentUndoConfirmation: vi.fn(),
              presentRetryAuthorization: vi.fn(),
            }
          : null,
      },
      { chatId: 'chat-1', channel, text: 'Guardado', expenseId },
    );

    expect(presentImmediateUndo).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledWith('chat-1', 'Guardado');
  });
});
