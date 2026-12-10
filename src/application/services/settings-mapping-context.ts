// LAYER: Application. Only reviewed field labels and header positions enter model context.
import { z } from 'zod';
import { SUPPORTED_GASTTO_FIELDS } from '../../domain/entities/SpreadsheetConfig';
import type { GasttoField } from '../../domain/entities/SpreadsheetConfig';
import type { ConversationState } from '../../domain/entities/ConversationState';

export const SETTINGS_MAPPING_MAX_COLUMNS = 60;
export const settingsMappingAssignmentsSchema = z
  .array(
    z
      .object({
        field: z.enum(SUPPORTED_GASTTO_FIELDS),
        columnIndex: z
          .number()
          .int()
          .nonnegative()
          .max(SETTINGS_MAPPING_MAX_COLUMNS - 1),
        columnHeader: z.string().max(200),
      })
      .strict(),
  )
  .max(SUPPORTED_GASTTO_FIELDS.length)
  .refine(
    (mappings) =>
      new Set(mappings.map((mapping) => mapping.field)).size === mappings.length &&
      new Set(mappings.map((mapping) => mapping.columnIndex)).size === mappings.length,
  );
export const settingsMappingDecisionSchema = z
  .object({
    action: z.literal('edit_settings_mapping'),
    field: z.enum(SUPPORTED_GASTTO_FIELDS),
    columnReference: z.string().trim().min(1).max(200),
  })
  .strict();
export const SETTINGS_FIELD_LABELS: Record<GasttoField, string> = {
  monto: 'Monto',
  moneda: 'Moneda',
  categoria: 'Categoría',
  subcategoria: 'Subcategoría',
  fecha: 'Fecha',
  concepto: 'Descripción',
  medio_pago: 'Medio de pago',
};
export const settingsMappingContextSchema = z
  .object({
    fields: z
      .array(
        z
          .object({
            field: z.enum(SUPPORTED_GASTTO_FIELDS),
            label: z.string().min(1).max(200),
          })
          .strict(),
      )
      .length(SUPPORTED_GASTTO_FIELDS.length),
    columns: z
      .array(
        z
          .object({
            position: z.number().int().positive().max(SETTINGS_MAPPING_MAX_COLUMNS),
            header: z.string().max(200),
          })
          .strict(),
      )
      .min(1)
      .max(SETTINGS_MAPPING_MAX_COLUMNS),
  })
  .strict()
  .refine(
    (value) =>
      new Set(value.fields.map((item) => item.field)).size === value.fields.length &&
      value.columns.every((column, index) => column.position === index + 1),
  );
const previewSchema = z.object({
  headerRowIndex: z.number().int().positive(),
  preview: z.array(z.object({ index: z.number().int().positive(), values: z.array(z.unknown()) })),
});

export function projectSettingsMapping(state: Pick<ConversationState, 'statePayload'>) {
  const parsed = previewSchema.safeParse(state.statePayload);
  if (!parsed.success) return null;
  const header = parsed.data.preview.find((row) => row.index === parsed.data.headerRowIndex);
  if (!header) return null;
  const result = settingsMappingContextSchema.safeParse({
    fields: SUPPORTED_GASTTO_FIELDS.map((field) => ({
      field,
      label: SETTINGS_FIELD_LABELS[field],
    })),
    columns: header.values.map((value, index) => ({
      position: index + 1,
      header:
        typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? String(value)
          : '',
    })),
  });
  return result.success ? result.data : null;
}
