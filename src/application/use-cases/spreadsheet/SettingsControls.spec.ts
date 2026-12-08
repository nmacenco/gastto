import { describe, expect, it } from 'vitest';
import type { FsmState } from '../../../domain/entities/ConversationState';
import { currentSettingsPresentation } from '../../services/settings-interactions';
import { parseSettingsCallback } from '../../../domain/value-objects/settings-callback';
import { settingsFixture } from './settings-test-fixture';
import { projectSettingsMapping } from '../../services/settings-mapping-context';

describe('settings entry and controls', () => {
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
