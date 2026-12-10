import { it, expect } from 'vitest';
import { settingsFixture } from './settings-test-fixture';

it.each([
  { headers: ['', 'Fecha', 'Categoría', '', 'Fecha'], example: undefined },
  { headers: ['', 'Fecha', ' MEDIO DE PAGO '], example: 3 },
  { headers: ['Pago', 'Fecha'], example: 1 },
  { headers: ['', 'Pago', 'Descripción'], example: undefined },
  { headers: ['Pago', 'Fecha', 'Medio de pago'], example: undefined },
])('offers an actionable payment example for $headers', async ({ headers, example }) => {
  const t = settingsFixture({
    currentState: 'SETTINGS_MAPPING',
    expiresAt: new Date(Date.now() + 60_000),
    statePayload: {
      flowId: 'flow',
      sourceConfigId: 'config',
      origin: 'sheet',
      step: 'review',
      fileId: 'file',
      fileName: 'Gastos',
      sheetName: 'T 6',
      headerRowIndex: 1,
      preview: [{ index: 1, values: headers }],
      mappings: [{ field: 'fecha', columnIndex: 1, columnHeader: headers[1] }],
    },
  });
  expect(await t.run(() => t.controls.execute(t.input()))).toEqual({ status: 'presented' });
  const text = t.presenter.present.mock.calls[0]![0].text;
  if (example) {
    expect(text).toContain(`medio de pago columna ${example}`);
    expect(text).toContain(`medio_pago=${example}`);
  } else {
    expect(text).not.toMatch(/medio_pago=\d/);
    expect(text).toContain('volvé a seleccionar la hoja');
  }
  expect(text).toContain('asociada a Fecha');
});
