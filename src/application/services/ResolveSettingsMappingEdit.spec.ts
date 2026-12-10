import { describe, expect, it } from 'vitest';
import { ResolveSettingsMappingEdit } from './ResolveSettingsMappingEdit';
import { projectSettingsMapping, settingsMappingDecisionSchema } from './settings-mapping-context';
import { ConversationDecisionSchema, SemanticRouterInputSchema } from './semantic-router/contracts';
import type { SettingsMappingDecision } from '../../domain/value-objects/conversation-decision';
import type { SettingsDestinationCandidate } from '../ports/SettingsConfigurationActivation';
import { settingsFixture } from '../use-cases/spreadsheet/settings-test-fixture';
import { describeSettingsCandidate } from './settings-screen';

const columns = [
  { position: 1, header: 'Medio de pago' },
  { position: 2, header: 'Fecha' },
  { position: 3, header: 'Categoría' },
  { position: 4, header: '' },
  { position: 5, header: 'Importe' },
  { position: 6, header: 'Categoría' },
];
const mappings: SettingsDestinationCandidate['mappings'] = [
  { field: 'fecha', columnIndex: 1, columnHeader: 'Fecha' },
  { field: 'categoria', columnIndex: 2, columnHeader: 'Categoría' },
  { field: 'monto', columnIndex: 4, columnHeader: 'Importe' },
];
const proposal = (columnReference: string): SettingsMappingDecision => ({
  action: 'edit_settings_mapping',
  field: 'medio_pago',
  columnReference,
});

describe('ResolveSettingsMappingEdit', () => {
  const resolver = new ResolveSettingsMappingEdit();
  it('rejects a proposed field that contradicts the request even when its header reference is quoted', () => {
    const before = structuredClone(mappings);
    const result = resolver.execute({
      rawMessage: 'fecha en "Pago"',
      proposal: proposal('Pago'),
      columns: [{ position: 1, header: 'Pago' }, ...columns.slice(1)],
      mappings,
    });
    expect(result.status).toBe('edit_rejected');
    expect(mappings).toEqual(before);
  });

  it('resolves the requested field independently of the quoted header name', () => {
    expect(
      resolver.execute({
        rawMessage: 'fecha en "Pago"',
        proposal: { action: 'edit_settings_mapping', field: 'fecha', columnReference: 'Pago' },
        columns: [{ position: 1, header: 'Pago' }, ...columns.slice(1)],
        mappings,
      }),
    ).toEqual({
      status: 'resolved',
      mappings: [
        ...mappings.filter((mapping) => mapping.field !== 'fecha'),
        { field: 'fecha', columnIndex: 0, columnHeader: 'Pago' },
      ],
    });
  });

  it.each([
    'Medio de pago en la columna "Pago"',
    'Payment method in column "Pago"',
    'Medio de pago en col "Pago"',
  ])(
    'resolves a unique quoted header without treating part of a column keyword as a reference (%s)',
    (rawMessage) => {
      expect(
        resolver.execute({
          rawMessage,
          proposal: proposal('Pago'),
          columns: [{ position: 1, header: 'Pago' }, ...columns.slice(1)],
          mappings,
        }),
      ).toEqual({
        status: 'resolved',
        mappings: [...mappings, { field: 'medio_pago', columnIndex: 0, columnHeader: 'Pago' }],
      });
    },
  );

  it.each([
    ['medio_pago=1', '1'],
    ['Medio de pago columna 1', '1'],
    ['Medio de pago culumna 1', '1'],
    ['El medio de pago está en A', 'A'],
    ['Medio de pago en "Medio de pago"', 'Medio de pago'],
  ])('adds an omitted field from a literal reference (%s)', (rawMessage, reference) => {
    const before = structuredClone(mappings);
    expect(
      resolver.execute({ rawMessage, proposal: proposal(reference), columns, mappings }),
    ).toEqual({
      status: 'resolved',
      mappings: [...before, { field: 'medio_pago', columnIndex: 0, columnHeader: 'Medio de pago' }],
    });
    expect(mappings).toEqual(before);
  });

  it('moves an existing field to a free column while preserving other fields', () => {
    const result = resolver.execute({
      rawMessage: 'El monto está en la columna A',
      proposal: { action: 'edit_settings_mapping', field: 'monto', columnReference: 'A' },
      columns,
      mappings,
    });
    expect(result).toEqual({
      status: 'resolved',
      mappings: [
        mappings[0],
        mappings[1],
        { field: 'monto', columnIndex: 0, columnHeader: 'Medio de pago' },
      ],
    });
  });

  it('rejects occupied columns without displacing their owner', () => {
    const result = resolver.execute({
      rawMessage: 'medio de pago columna 2',
      proposal: proposal('2'),
      columns,
      mappings,
    });
    expect(result.status).toBe('edit_rejected');
    if (result.status !== 'edit_rejected') throw new Error('Expected rejection');
    expect(result.reason).toBe('column_in_use');
    expect(result.text).toContain('Fecha');
    expect(mappings).toHaveLength(3);
  });

  it.each([
    ['Medio de pago columna 1', '2'],
    ['medio_pago=1', 'A'],
    ['medio de pago columna 12', '1'],
    ['medio de pago columna 1.5', '1'],
    ['medio de pago columna 0', '0'],
    ['medio de pago columna -1', '1'],
    ['si podés, medio de pago columna 1', '1'],
    ['medio de pago columna 61', '61'],
    ['medio de pago columna 4', '4'],
    ['medio de pago columna B', 'B'],
    ['medio de pago columna 1 o 2', '1'],
    ['medio de pago en A o B', 'A'],
    ['medio de pago en A o B', 'B'],
    ['medio de pago en "Categoría"', 'Categoría'],
    ['no cambies medio de pago columna 1', '1'],
    ['medio de pago columna 1 y confirmá', '1'],
    ['medio de pago columna 1 y activá', '1'],
    ['medio de pago columna 1 y /cancelar', '1'],
    ['medio de pago columna 1 y fecha columna 2', '1'],
    ['monto columna 1', '1'],
    ['medio_pago=1 y guardar', '1'],
    ['medio de pago en "Fecha" o "Medio de pago"', 'Medio de pago'],
  ])(
    'rejects invalid/ambiguous/mixed proposals without mutating mappings (%s)',
    (rawMessage, reference) => {
      const before = structuredClone(mappings);
      expect(
        resolver.execute({ rawMessage, proposal: proposal(reference), columns, mappings }).status,
      ).toBe('edit_rejected');
      expect(mappings).toEqual(before);
    },
  );
});

describe('settings mapping boundaries', () => {
  it('retains back/cancel recovery when a mapped header exceeds the projection bound', () => {
    const header = 'A'.repeat(201);
    const fixture = settingsFixture({
      currentState: 'SETTINGS_MAPPING',
      statePayload: {
        origin: 'sheet',
        step: 'review',
        fileId: 'file',
        fileName: 'Gastos',
        sheetName: 'Nueva',
        headerRowIndex: 1,
        preview: [{ index: 1, values: [header] }],
        mappings: [{ field: 'monto', columnIndex: 0, columnHeader: header }],
      },
    });
    expect(describeSettingsCandidate(fixture.state())).toMatchObject({
      actions: ['b', 'x'],
      options: [],
    });
  });

  it('accepts only the closed mapping proposal', () => {
    expect(ConversationDecisionSchema.parse(proposal('1'))).toEqual(proposal('1'));
    for (const invalid of [
      { ...proposal('1'), field: 'cuenta' },
      { ...proposal('1'), columnIndex: 0 },
      { ...proposal('1'), fileId: 'other' },
      proposal(''),
      proposal('a'.repeat(201)),
    ])
      expect(settingsMappingDecisionSchema.safeParse(invalid).success).toBe(false);
  });

  it('projects only field labels and the actual header row, with bounded columns', () => {
    const state = {
      statePayload: {
        headerRowIndex: 2,
        fileId: 'private-id',
        arbitrary: 'private-value',
        preview: [
          { index: 1, values: ['private sample'] },
          { index: 2, values: columns.map((column) => column.header) },
        ],
      },
    };
    const context = projectSettingsMapping(state);
    expect(context?.columns).toEqual(columns);
    expect(context?.fields).toContainEqual({ field: 'medio_pago', label: 'Medio de pago' });
    expect(JSON.stringify(context)).not.toMatch(/private/);
    expect(
      projectSettingsMapping({
        statePayload: {
          headerRowIndex: 1,
          preview: [{ index: 1, values: Array.from({ length: 61 }, () => 'Header') }],
        },
      }),
    ).toBeNull();
    expect(projectSettingsMapping({ statePayload: { headerRowIndex: 3, preview: [] } })).toBeNull();
    expect(
      SemanticRouterInputSchema.safeParse({
        rawMessage: 'hola',
        state: 'IDLE',
        substep: null,
        allowedActions: ['register_expense'],
        context: {
          pendingQuestion: null,
          missingFields: [],
          expense: null,
          options: [],
          settingsMapping: context,
        },
      }).success,
    ).toBe(false);
  });
});
