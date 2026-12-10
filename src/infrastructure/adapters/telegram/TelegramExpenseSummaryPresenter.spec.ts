// LAYER: Infrastructure / Tests
// Contract tests for TelegramExpenseSummaryPresenter.
// Mocks both plain-text and inline-keyboard messaging ports so no real
// Telegram calls are made. Verifies the summary format and button layout.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TelegramExpenseSummaryPresenter } from './TelegramExpenseSummaryPresenter';
import type { ExpenseSummary } from '../../../application/dtos/expense-summary.dto';
import type { MessagingOutputPort } from '../../../application/ports/output/messaging.port';
import type { InlineKeyboardOutputPort } from '../../../application/ports/output/inline-keyboard.port';

const REVIEW_BINDING = {
  operationId: 'abcdefghijklmnopqrstuv',
  revision: 35,
  presentedAt: null,
} as const;

function buildSummary(overrides: Partial<ExpenseSummary> = {}): ExpenseSummary {
  return {
    concept: 'Café con leche 100 EUR',
    amount: 100,
    currency: 'EUR',
    category: 'Comida',
    subcategory: '',
    date: '2026-07-25',
    categoryConfidence: 'alta',
    categoryStatus: 'confirmed',
    subcategoryConfidence: 'nula',
    subcategoryStatus: 'none',
    subcategoryEnabled: false,
    paymentLabel: null,
    paymentStatus: 'none',
    actions: { confirm: true, correct: true, cancel: true },
    isHighAmount: false,
    requiresExplicitConfirmation: false,
    ...overrides,
  };
}

function buildMockMessaging(): {
  sendMessage: ReturnType<typeof vi.fn<MessagingOutputPort['sendMessage']>>;
} {
  return {
    sendMessage: vi
      .fn<MessagingOutputPort['sendMessage']>()
      .mockResolvedValue({ status: 'success' }),
  };
}

function buildMockInlineKeyboard(): {
  sendMessageWithInlineKeyboard: ReturnType<
    typeof vi.fn<InlineKeyboardOutputPort['sendMessageWithInlineKeyboard']>
  >;
} {
  return {
    sendMessageWithInlineKeyboard: vi
      .fn<InlineKeyboardOutputPort['sendMessageWithInlineKeyboard']>()
      .mockResolvedValue({ status: 'success' }),
  };
}

describe('TelegramExpenseSummaryPresenter', () => {
  let messaging: ReturnType<typeof buildMockMessaging>;
  let inlineKeyboard: ReturnType<typeof buildMockInlineKeyboard>;
  let presenter: TelegramExpenseSummaryPresenter;

  beforeEach(() => {
    messaging = buildMockMessaging();
    inlineKeyboard = buildMockInlineKeyboard();
    presenter = new TelegramExpenseSummaryPresenter(messaging, inlineKeyboard, '123456789');
  });

  it('presents the summary with all five fields and inline buttons', async () => {
    await presenter.presentSummary(buildSummary(), REVIEW_BINDING);

    expect(inlineKeyboard.sendMessageWithInlineKeyboard).toHaveBeenCalledTimes(1);
    const [chatId, text, buttons] = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]!;
    expect(chatId).toBe('123456789');
    expect(text).toContain('Resumen del gasto');
    expect(text).toContain('Café con leche 100 EUR');
    expect(text).toContain('100 EUR');
    expect(text).toContain('Comida');
    expect(text).toContain('2026-07-25');

    expect(buttons).toHaveLength(3);
    expect(buttons[0]).toEqual([
      { text: 'Confirmar', callbackData: 'er1:c:abcdefghijklmnopqrstuv:z' },
    ]);
    expect(buttons[1]).toEqual([
      { text: 'Corregir', callbackData: 'er1:e:abcdefghijklmnopqrstuv:z' },
    ]);
    expect(buttons[2]).toEqual([
      { text: 'Cancelar', callbackData: 'er1:x:abcdefghijklmnopqrstuv:z' },
    ]);
  });

  it('marks ambiguous category with the correct marker', async () => {
    await presenter.presentSummary(buildSummary({ categoryStatus: 'ambiguous' }), REVIEW_BINDING);

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('Comida (¿correcto?)');
  });

  it('marks fallback category with the correct marker', async () => {
    await presenter.presentSummary(buildSummary({ categoryStatus: 'fallback' }), REVIEW_BINDING);

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('Comida (sugerida)');
  });

  it('renders a selected subcategory after its parent when hierarchy support is enabled', async () => {
    await presenter.presentSummary(
      buildSummary({
        subcategory: 'Restaurante',
        subcategoryConfidence: 'alta',
        subcategoryStatus: 'confirmed',
        subcategoryEnabled: true,
      }),
      REVIEW_BINDING,
    );

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain(
      '• Categoría: Comida\n• Subcategoría: Restaurante\n• Medio de pago: Sin medio de pago\n• Fecha:',
    );
  });

  it('renders an explicit empty subcategory when hierarchy support is enabled', async () => {
    await presenter.presentSummary(buildSummary({ subcategoryEnabled: true }), REVIEW_BINDING);

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('• Subcategoría: ❓ Sin subcategoría');
  });

  it.each([
    {
      name: 'ambiguous',
      status: 'ambiguous' as const,
      confidence: 'alta' as const,
      marker: '(¿correcto?)',
    },
    {
      name: 'low-confidence confirmed',
      status: 'confirmed' as const,
      confidence: 'baja' as const,
      marker: '(¿correcto?)',
    },
    {
      name: 'fallback',
      status: 'fallback' as const,
      confidence: 'nula' as const,
      marker: '(sugerida)',
    },
  ])(
    'marks a $name subcategory independently of its parent',
    async ({ status, confidence, marker }) => {
      await presenter.presentSummary(
        buildSummary({
          categoryStatus: 'confirmed',
          categoryConfidence: 'alta',
          subcategory: 'Restaurante',
          subcategoryStatus: status,
          subcategoryConfidence: confidence,
          subcategoryEnabled: true,
        }),
        REVIEW_BINDING,
      );

      const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
      expect(text).toContain(`Subcategoría: Restaurante ${marker}`);
      expect(text).toContain('Categoría: Comida\n');
    },
  );

  it('preserves the exact category-only output when hierarchy support is disabled', async () => {
    await presenter.presentSummary(buildSummary(), REVIEW_BINDING);

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toBe(
      [
        '📋 *Resumen del gasto:*',
        '• Concepto: Café con leche 100 EUR',
        '• Monto: 100 EUR',
        '• Categoría: Comida',
        '• Medio de pago: Sin medio de pago',
        '• Fecha: 2026-07-25',
        '',
        'Para guardar, tocá Confirmar. Podés usar Corregir o Cancelar.',
        '',
        'Si no ves los botones, enviá /revisar. Para descartar este gasto, enviá /cancelar.',
      ].join('\n'),
    );
  });

  it('shows an unresolved payment and omits the Confirmar action', async () => {
    const messaging = buildMockMessaging();
    const inlineKeyboard = buildMockInlineKeyboard();
    const presenter = new TelegramExpenseSummaryPresenter(messaging, inlineKeyboard, 'chat-1');
    await presenter.presentSummary(
      buildSummary({
        paymentLabel: 'Tarjeta nueva',
        paymentStatus: 'unresolved',
        actions: { confirm: false, correct: true, cancel: true },
      }),
      REVIEW_BINDING,
    );
    const [chatId, text, buttons] = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]!;
    expect(chatId).toBe('chat-1');
    expect(text).toContain('❓ Tarjeta nueva (sin resolver)');
    expect(buttons.flat().map((button) => button.text)).not.toContain('Confirmar');
  });

  it('keeps a high-amount unresolved review focused on payment resolution', async () => {
    await presenter.presentSummary(
      buildSummary({
        isHighAmount: true,
        paymentLabel: 'Nueva',
        paymentStatus: 'unresolved',
        actions: { confirm: false, correct: true, cancel: true },
      }),
      REVIEW_BINDING,
    );
    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('⚠️ *Monto inusualmente alto*');
    expect(text).toContain('❓ Nueva (sin resolver)');
    expect(text).not.toContain('¿Confirmamos que es correcto?');
  });

  it('shows the high-amount warning and explicit confirmation prompt', async () => {
    await presenter.presentSummary(
      buildSummary({ isHighAmount: true, requiresExplicitConfirmation: true }),
      REVIEW_BINDING,
    );

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('⚠️ *Monto inusualmente alto*');
    expect(text).toContain('¿Confirmamos que es correcto?');
  });

  it('labels the date as Hoy when it is today', async () => {
    await presenter.presentSummary(buildSummary({ date: 'today' }), REVIEW_BINDING);

    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('• Fecha: Hoy');
  });

  it('sends the timeout warning via plain text', async () => {
    await presenter.showTimeoutWarning();

    expect(messaging.sendMessage).toHaveBeenCalledTimes(1);
    expect(messaging.sendMessage).toHaveBeenCalledWith(
      '123456789',
      expect.stringContaining('Confirmamos'),
    );
  });

  it('sends the cancellation notice via plain text', async () => {
    await presenter.notifyCancellation();

    expect(messaging.sendMessage).toHaveBeenCalledTimes(1);
    expect(messaging.sendMessage).toHaveBeenCalledWith(
      '123456789',
      expect.stringContaining('cancelado'),
    );
  });

  it('sends the high-amount confirmation prompt via plain text', async () => {
    await presenter.requestHighAmountConfirmation(
      buildSummary({ isHighAmount: true }),
      REVIEW_BINDING,
    );

    expect(inlineKeyboard.sendMessageWithInlineKeyboard).toHaveBeenCalledTimes(1);
    const text = inlineKeyboard.sendMessageWithInlineKeyboard.mock.calls[0]![1];
    expect(text).toContain('⚠️ *Monto inusualmente alto*');
    expect(text).toContain('Resumen del gasto');
  });
});
