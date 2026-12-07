// LAYER: Application. Reviewed candidate copy; provider previews never enter routing context.
import { z } from 'zod';
import type { ConversationState } from '../../domain/entities/ConversationState';
import { settingsScreen } from './settings-interactions';
import type { SettingsScreenDescription } from '../use-cases/spreadsheet/RequestSettingsControls';

const name = z.string().trim().min(1).max(200);
const candidateDisplay = z.object({
  fileName: name,
  sheetName: name.optional(),
  sheets: z.array(z.object({ name, index: z.number().int().nonnegative() })).optional(),
  mappings: z
    .array(
      z.object({
        field: name,
        columnIndex: z.number().int().nonnegative(),
        columnHeader: z.string().max(200),
      }),
    )
    .optional(),
  categories: z.array(z.object({ name, subcategories: z.array(name) })).optional(),
  paymentMethods: z.array(name).optional(),
});

export function describeSettingsCandidate(
  state: ConversationState,
): SettingsScreenDescription | null {
  const parsed = candidateDisplay.safeParse(state.statePayload);
  if (!parsed.success) return null;
  const payload = parsed.data;
  const screen = settingsScreen(state);
  const base = `Tu hoja actual sigue activa hasta que confirmes el cambio con el botón.\n\nArchivo: ${payload.fileName}`;
  if (screen === 'sheet') {
    const options = (payload.sheets ?? [])
      .slice(0, 20)
      .map((sheet, i) => ({ position: i + 1, label: sheet.name }));
    return {
      text: `${base}\n\nElegí una hoja de la lista presentada (hasta 20):\n${options.map((o) => `${o.position}. ${o.label}`).join('\n')}\n\n/ajustes recupera los controles; /cancelar permite salir.`,
      options,
      actions: ['o', 'x'],
    };
  }
  if (screen === 'columns')
    return {
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\n¿Las columnas conservan las mismas posiciones? La aplicación verificará los encabezados antes de reutilizarlas.`,
      options: [
        { position: 1, label: 'Reutilizar posiciones' },
        { position: 2, label: 'Volver a mapear' },
      ],
      actions: ['o', 'b', 'x'],
    };
  const mappings = (payload.mappings ?? [])
    .map((m) => `${m.field}: ${m.columnIndex + 1} (${m.columnHeader})`)
    .join('\n');
  const categories = (payload.categories ?? [])
    .map((c) => `${c.name}${c.subcategories.length ? ` > ${c.subcategories.join(', ')}` : ''}`)
    .join('\n');
  if (screen === 'mapping')
    return {
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nRevisá las columnas:\n${mappings}\n\nPara corregir: monto=2. Para aceptar esta revisión, usá Continuar revisión.`,
      options: [],
      actions: ['c', 'b', 'x'],
    };
  if (screen === 'categories')
    return {
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nRevisá las categorías:\n${categories}\n\nPara editar: categorías: Nombre; Otra > Subcategoría. Después usá Continuar revisión.`,
      options: [],
      actions: ['c', 'b', 'x'],
    };
  if (screen === 'payment')
    return {
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nColumnas:\n${mappings}\n\nCategorías:\n${categories}\n\nMedios de pago:\n${payload.paymentMethods?.join('\n') || '(sin medios de pago)'}\n\nPodés editar con agregar Efectivo, renombrar Visa a Tarjeta o quitar Efectivo. Activar esta hoja confirma todo el destino revisado. Tus gastos anteriores conservan su destino original.`,
      options: [],
      actions: ['a', 'b', 'x'],
    };
  return null;
}
