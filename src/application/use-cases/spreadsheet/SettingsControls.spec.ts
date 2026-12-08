import { describe, expect, it } from 'vitest';
import type { FsmState } from '../../../domain/entities/ConversationState';
import { currentSettingsPresentation } from '../../services/settings-interactions';
import { parseSettingsCallback } from '../../../domain/value-objects/settings-callback';
import { settingsFixture } from './settings-test-fixture';
import { projectSettingsMapping } from '../../services/settings-mapping-context';

describe('settings entry and controls', () => {
  it.each(['file', 'sheet'] as const)(
    'delivers a complete 29-category payment review within the transport budget and recovers its controls (%s)',
    async (origin) => {
      const t = largePaymentReviewFixture(origin);
      const { categories, mappings, expiresAt } = t;
      const active = structuredClone(t.config);
      for (let attempt = 0; attempt < 2; attempt++) {
        t.presenter.present.mockClear();
        expect(await t.run(() => t.controls.execute(t.input()))).toEqual({ status: 'presented' });
        const messages = t.presenter.present.mock.calls.map(([input]) => input);
        expect(messages.length).toBeGreaterThan(1);
        const fullText = messages.map((message) => message.text).join('');
        for (const category of categories) expect(fullText).toContain(category.name);
        expect(fullText).toContain('solo en Gastto');
        expect(fullText).toContain('Efectivo');
        for (const message of messages) expect(message.text.length).toBeLessThanOrEqual(4096);
        for (const message of messages.slice(0, -1)) expect(message.buttons).toEqual([]);
        const final = messages.at(-1)!;
        expect(final.text).toContain(
          origin === 'file' ? 'Activar esta planilla' : 'Activar esta hoja',
        );
        expect(final.text).toContain('Los gastos anteriores');
        expect(final.buttons.map((row) => row[0]?.text)).toEqual([
          origin === 'file' ? 'Activar esta planilla' : 'Activar esta hoja',
          'Volver',
          'Cancelar',
        ]);
        const current = currentSettingsPresentation(t.state())!;
        expect(current.actions).toEqual(['a', 'b', 'x']);
        expect(
          await t.run(() =>
            t.controls.validAction({
              ...t.input(),
              reference: current.reference,
              receivedAt: new Date().toISOString(),
            }),
          ),
        ).not.toBeNull();
        expect(t.state().statePayload?.categories).toEqual(categories);
        expect(t.state().statePayload?.mappings).toEqual(mappings);
        expect(t.state().statePayload?.paymentMethods).toEqual(['Efectivo']);
        expect(t.state().expiresAt).toEqual(expiresAt);
        expect(t.config).toEqual(active);
      }
    },
  );

  it.each([
    { origin: 'sheet' as const, count: 40, unicode: false },
    { origin: 'file' as const, count: 40, unicode: false },
    { origin: 'sheet' as const, count: 60, unicode: false },
    { origin: 'file' as const, count: 60, unicode: true },
  ])(
    'delivers every reviewed column and current buttons within the transport budget ($origin, $count, $unicode)',
    async ({ origin, count, unicode }) => {
      const headers = Array.from({ length: count }, (_, index) =>
        unicode
          ? `Encabezado ${index + 1} ${'😀'.repeat(90)}`
          : `Encabezado ${index + 1} `.padEnd(count === 40 ? 100 : 200, 'A'),
      );
      const preview = [{ index: 1, values: headers }];
      const mappings = [
        { field: 'fecha', columnIndex: 1, columnHeader: headers[1]! },
        { field: 'categoria', columnIndex: 2, columnHeader: headers[2]! },
        { field: 'monto', columnIndex: 4, columnHeader: headers[4]! },
      ];
      const expiresAt = new Date(Date.now() + 60_000);
      const t = settingsFixture({
        currentState: 'SETTINGS_MAPPING',
        expiresAt,
        statePayload: {
          flowId: 'flow',
          sourceConfigId: 'config',
          origin,
          step: 'review',
          fileId: origin === 'file' ? 'candidate-file' : 'file',
          fileName: 'Gastos',
          sheetName: 'Nueva',
          headerRowIndex: 1,
          preview,
          mappings,
        },
      });
      t.presenter.present.mockImplementation((input) =>
        Promise.resolve(
          input.text.length <= 4096
            ? { status: 'success' }
            : { status: 'failure', errorCode: 'message_too_long' },
        ),
      );
      expect(await t.run(() => t.controls.execute(t.input()))).toEqual({ status: 'presented' });
      const presentation = currentSettingsPresentation(t.state());
      expect(presentation?.actions).toEqual(['c', 'b', 'x']);
      const text = t.presenter.present.mock.calls.at(-1)?.[0].text ?? '';
      expect(text.length).toBeLessThanOrEqual(4096);
      for (let position = 1; position <= headers.length; position++)
        expect(text).toMatch(new RegExp(`^${position}: `, 'm'));
      expect(text).toContain('abreviados');
      expect(text).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u,
      );
      expect(t.state().statePayload?.preview).toEqual(preview);
      expect(t.state().statePayload?.mappings).toEqual(mappings);
      expect(projectSettingsMapping(t.state())?.columns.map((column) => column.header)).toEqual(
        headers,
      );
      expect(t.state().expiresAt).toEqual(expiresAt);
    },
  );

  it('presents only back/cancel for oversized mapping headers without dropping candidate data or renewing expiry', async () => {
    const header = 'A'.repeat(201);
    const mappings = [{ field: 'monto', columnIndex: 0, columnHeader: header }];
    const expiresAt = new Date(Date.now() + 60_000);
    const t = settingsFixture({
      currentState: 'SETTINGS_MAPPING',
      expiresAt,
      statePayload: {
        flowId: 'flow',
        sourceConfigId: 'config',
        origin: 'sheet',
        step: 'review',
        fileId: 'file',
        fileName: 'Gastos',
        sheetName: 'Nueva',
        headerRowIndex: 1,
        preview: [{ index: 1, values: [header] }],
        mappings,
      },
    });
    expect(await t.run(() => t.controls.execute(t.input()))).toEqual({ status: 'presented' });
    expect(currentSettingsPresentation(t.state())?.actions).toEqual(['b', 'x']);
    expect(t.state().statePayload?.mappings).toEqual(mappings);
    expect(t.state().expiresAt).toEqual(expiresAt);
  });

  it('opens one owned menu from an explicit semantic request without changing the destination', async () => {
    const t = settingsFixture();
    const result = await t.run(() =>
      t.entry.execute({ ...t.input(), source: { kind: 'semantic' } }),
    );
    expect(result.status).toBe('opened');
    expect(t.state().currentState).toBe('SETTINGS_MENU');
    expect(currentSettingsPresentation(t.state())?.screen).toBe('root');
    expect(t.config.sheetName).toBe('Actual');
    expect(t.state().statePayload).not.toHaveProperty('pendingSettingsRequest');
  });

  it('issues an idle entry control and validates its delivered reference before entering', async () => {
    const t = settingsFixture();
    await t.run(() => t.controls.execute(t.input()));
    expect(t.state().currentState).toBe('IDLE');
    const reference = currentSettingsPresentation(t.state())!.reference;
    const result = await t.run(() =>
      t.entry.execute({
        ...t.input(),
        source: {
          kind: 'callback',
          reference,
          receivedAt: new Date().toISOString(),
          sourceMessageId: 'click',
        },
      }),
    );
    expect(result.status).toBe('opened');
    const repeated = await t.run(() =>
      t.entry.execute({
        ...t.input(),
        source: {
          kind: 'callback',
          reference,
          receivedAt: new Date().toISOString(),
          sourceMessageId: 'again',
        },
      }),
    );
    expect(repeated.status).toBe('stale_context');
  });

  it.each<FsmState>([
    'EXPENSE_RECEIVING',
    'EXPENSE_CLARIFYING',
    'EXPENSE_REVIEW',
    'EXPENSE_CORRECTING',
    'EXPENSE_SAVING_RETRY',
    'EXPENSE_UNDO_CONFIRMING',
  ])('preserves the full active %s and stores no deferred request', async (currentState) => {
    const t = settingsFixture({
      currentState,
      statePayload: { draft: 'unchanged', binding: 'current', queue: ['a', 'b'] },
      expiresAt: new Date(Date.now() + 60_000),
    });
    const before = structuredClone(t.state());
    const result = await t.run(() =>
      t.entry.execute({ ...t.input(), source: { kind: 'semantic' } }),
    );
    expect(result.status).toBe('blocked_active_flow');
    expect(t.state()).toEqual(before);
    expect(t.writeState).not.toHaveBeenCalled();
    expect(t.presenter.present).not.toHaveBeenCalled();
  });

  it.each(['failed_send', 'lost_lease', 'failed_mark'] as const)(
    'does not authorize an unseen entry after %s',
    async (failure) => {
      const t = settingsFixture();
      if (failure === 'failed_send')
        t.presenter.present.mockRejectedValueOnce(new Error('delivery'));
      if (failure === 'lost_lease')
        t.presenter.present.mockImplementationOnce(() => {
          t.loseLease();
          return Promise.resolve({ status: 'success' });
        });
      if (failure === 'failed_mark') t.failMark();
      await t.run(() => t.controls.execute(t.input())).catch(() => undefined);
      expect(currentSettingsPresentation(t.state())).toBeNull();
      expect(t.state().currentState).toBe('IDLE');
    },
  );

  it('rejects a stale captured revision before entry', async () => {
    const t = settingsFixture();
    const input = t.input();
    t.setState({ ...t.state(), revision: '2' });
    expect(await t.run(() => t.entry.execute({ ...input, source: { kind: 'semantic' } }))).toEqual({
      status: 'stale_context',
    });
    expect(t.writeState).not.toHaveBeenCalled();
  });

  it('rejects a tampered target and an expired or earlier click without replacing current controls', async () => {
    const t = settingsFixture();
    await t.run(() => t.controls.execute(t.input()));
    const valid = currentSettingsPresentation(t.state())!;
    expect(
      await t.run(() =>
        t.controls.validAction({
          ...t.input(),
          reference: valid.reference,
          receivedAt: '2000-01-01T00:00:00Z',
        }),
      ),
    ).toBeNull();
    t.setState({
      ...t.state(),
      statePayload: { ...t.state().statePayload, unexpectedTarget: 'different' },
    });
    expect(currentSettingsPresentation(t.state())).toBeNull();
    expect(t.state().statePayload?.settingsPresentation).toEqual(valid);
  });

  it('does not open settings for an incomplete destination or WhatsApp', async () => {
    const t = settingsFixture();
    t.config.sheetName = '';
    expect(
      (await t.run(() => t.entry.execute({ ...t.input(), source: { kind: 'semantic' } }))).status,
    ).toBe('setup_required');
    expect(
      (
        await t.run(() =>
          t.entry.execute({ ...t.input(), channel: 'whatsapp', source: { kind: 'semantic' } }),
        )
      ).status,
    ).toBe('stale_context');
    expect(t.writeState).not.toHaveBeenCalled();
  });

  it.each([
    'st1:a:short',
    'st2:e:abcdefghijklmnopqrstuv',
    'st1:o:abcdefghijklmnopqrstuv:0',
    'st1:o:abcdefghijklmnopqrstuv:21',
    'st1:e:abcdefghijklmnopqrstuv:1',
    'st1:a:abcdefghijklmnopqrstuv:extra',
  ])('rejects malformed callback %s', (value) => expect(parseSettingsCallback(value)).toBeNull());
  it('rejects same-ID source changes and foreign identity without replacing valid controls', async () => {
    const t = settingsFixture();
    await t.run(() => t.controls.execute(t.input()));
    const before = structuredClone(t.state());
    const reference = currentSettingsPresentation(t.state())!.reference;
    t.config.sheetName = 'Changed outside the flow';
    expect(
      await t.run(() =>
        t.controls.validAction({ ...t.input(), reference, receivedAt: new Date().toISOString() }),
      ),
    ).toBeNull();
    expect(t.state()).toEqual(before);
    t.users.findByMessagingIdentity.mockResolvedValueOnce({ userId: 'foreign-user' });
    expect(
      (await t.run(() => t.entry.execute({ ...t.input(), source: { kind: 'semantic' } }))).status,
    ).toBe('stale_context');
    expect(t.state()).toEqual(before);
  });
});

function largePaymentReviewFixture(origin: 'file' | 'sheet' = 'sheet') {
  const categories = Array.from({ length: 29 }, (_, i) => ({
    name: `Categoría ${i + 1} `.padEnd(120, 'A'),
    subcategories: [],
  }));
  const mappings = [
    { field: 'monto', columnIndex: 1, columnHeader: 'Importe' },
    { field: 'categoria', columnIndex: 2, columnHeader: 'Categoría' },
  ];
  const expiresAt = new Date(Date.now() + 60_000);
  const t = settingsFixture({
    currentState: 'SETTINGS_CATEGORIES',
    expiresAt,
    statePayload: {
      flowId: 'flow',
      sourceConfigId: 'config',
      origin,
      fileId: origin === 'file' ? 'candidate-file' : 'file',
      fileName: 'Gastos',
      sheetName: 'Nueva',
      proposalId: 'proposal',
      headerRowIndex: 1,
      accessVerifiedAt: new Date().toISOString(),
      preview: [{ index: 1, values: ['Pago', 'Importe', 'Categoría'] }],
      stage: 'payment_methods',
      categories,
      mappings,
      paymentMethods: ['Efectivo'],
      paymentColumnMapped: false,
    },
  });
  t.presenter.present.mockImplementation((input) =>
    Promise.resolve(
      input.text.length <= 4096
        ? { status: 'success' }
        : { status: 'failure', errorCode: 'message_too_long' },
    ),
  );
  return { ...t, categories, mappings, expiresAt };
}

describe('long payment review delivery', () => {
  it('preserves long Unicode hierarchies and payment catalogs with controls only after the complete review', async () => {
    const t = largePaymentReviewFixture('file');
    const categories = [
      {
        name: 'Viajes',
        subcategories: Array.from({ length: 50 }, (_, i) => `${i}: ${'😀'.repeat(90)}`),
      },
    ];
    const paymentMethods = Array.from({ length: 30 }, (_, i) => `Tarjeta ${i}: ${'💳'.repeat(90)}`);
    const mappings = [...t.mappings, { field: 'medio_pago', columnIndex: 0, columnHeader: 'Pago' }];
    t.setState({
      ...t.state(),
      statePayload: {
        ...t.state().statePayload,
        categories,
        paymentMethods,
        mappings,
        paymentColumnMapped: true,
      },
    });
    t.presenter.present.mockImplementation((input) => {
      expect(currentSettingsPresentation(t.state())).toBeNull();
      return Promise.resolve(
        input.text.length <= 4096
          ? { status: 'success' }
          : { status: 'failure', errorCode: 'message_too_long' },
      );
    });
    expect(await t.run(() => t.controls.execute(t.input()))).toEqual({ status: 'presented' });
    const messages = t.presenter.present.mock.calls.map(([input]) => input);
    const fullText = messages.map((message) => message.text).join('');
    expect(messages.length).toBeGreaterThan(3);
    for (const name of [...categories[0]!.subcategories, ...paymentMethods])
      expect(fullText).toContain(name);
    expect(fullText).toContain('columna 1 (Pago)');
    for (const message of messages) {
      expect(message.text.length).toBeLessThanOrEqual(4096);
      expect(message.text.trim().length).toBeGreaterThan(0);
      expect(message.text).not.toMatch(
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u,
      );
    }
    for (const message of messages.slice(0, -1)) expect(message.buttons).toEqual([]);
    expect(messages.at(-1)!.buttons).toHaveLength(3);
    expect(currentSettingsPresentation(t.state())?.actions).toEqual(['a', 'b', 'x']);
    expect(t.state().statePayload).toMatchObject({ categories, paymentMethods, mappings });
    expect(t.state().expiresAt).toEqual(t.expiresAt);
  });

  it.each(['first_return', 'last_throw', 'mark'] as const)(
    'recovers the full payment review after %s without granting partial authority or renewing expiry',
    async (failure) => {
      const t = largePaymentReviewFixture('file');
      if (failure === 'first_return')
        t.presenter.present.mockResolvedValueOnce({ status: 'failure', errorCode: 'test_failure' });
      if (failure === 'last_throw') {
        t.presenter.present.mockResolvedValueOnce({ status: 'success' });
        t.presenter.present.mockRejectedValueOnce(new Error('delivery unavailable'));
      }
      if (failure === 'mark') t.failMark();
      if (failure === 'mark')
        await expect(t.run(() => t.controls.execute(t.input()))).rejects.toThrow();
      else
        expect(await t.run(() => t.controls.execute(t.input()))).toEqual({
          status: 'delivery_failed',
        });
      expect(currentSettingsPresentation(t.state())).toBeNull();
      if (failure === 'first_return') {
        expect(t.presenter.present).toHaveBeenCalledOnce();
        expect(t.presenter.present.mock.calls[0]![0].buttons).toEqual([]);
      }
      const failed = t.state().statePayload?.settingsPresentation;
      t.failMark(false);
      t.presenter.present.mockClear();
      expect(await t.run(() => t.controls.execute(t.input()))).toEqual({ status: 'presented' });
      const fullText = t.presenter.present.mock.calls.map(([input]) => input.text).join('');
      for (const category of t.categories) expect(fullText).toContain(category.name);
      expect(currentSettingsPresentation(t.state())?.actions).toEqual(['a', 'b', 'x']);
      expect(t.state().statePayload?.settingsPresentation).not.toEqual(failed);
      expect(t.state().statePayload?.categories).toEqual(t.categories);
      expect(t.state().statePayload?.paymentMethods).toEqual(['Efectivo']);
      expect(t.state().expiresAt).toEqual(t.expiresAt);
      expect(t.config.sheetName).toBe('Actual');
    },
  );

  it.each(['success', 'failure'] as const)(
    'stops before the control message after losing execution ownership during a preceding fragment (%s)',
    async (delivery) => {
      const t = largePaymentReviewFixture();
      t.presenter.present.mockImplementationOnce(() => {
        t.loseLease();
        return Promise.resolve(
          delivery === 'success'
            ? { status: 'success' }
            : { status: 'failure', errorCode: 'test_failure' },
        );
      });
      await expect(t.run(() => t.controls.execute(t.input()))).rejects.toThrow();
      expect(t.presenter.present).toHaveBeenCalledOnce();
      expect(t.presenter.present.mock.calls[0]![0].buttons).toEqual([]);
      expect(currentSettingsPresentation(t.state())).toBeNull();
      expect(t.state().statePayload?.categories).toEqual(t.categories);
      expect(t.state().expiresAt).toEqual(t.expiresAt);
    },
  );
});
