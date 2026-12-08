// LAYER: Application. Reviewed candidate copy; provider previews never enter routing context.
import { z } from 'zod';
import type { ConversationState } from '../../domain/entities/ConversationState';
import {
  isFileSettingsCandidate,
  settingsFileLabel,
  settingsScreen,
} from './settings-interactions';
import type { SettingsScreenDescription } from '../use-cases/spreadsheet/RequestSettingsControls';

const name = z.string().trim().min(1).max(200);
const fileName = z.string().trim().min(1);
const candidateDisplay = z.object({
  fileName,
  files: z
    .array(z.object({ id: z.string().min(1), name: fileName }))
    .max(20)
    .optional(),
  fileId: z.string().min(1),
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
  if (screen === 'file' || screen === 'file-search') {
    const options =
      screen === 'file'
        ? (payload.files ?? []).map((file, i) => ({
            position: i + 1,
            label: settingsFileLabel(file.name),
          }))
        : [];
    return {
      text:
        screen === 'file-search'
          ? 'Escribí el nombre de la planilla que querés buscar (2 a 200 caracteres). Volver recupera la lista; Cancelar descarta el cambio.'
          : `Tu destino actual sigue activo. Elegí una planilla presentada, escribí buscar o buscar seguido del nombre, o enviá un enlace HTTPS de Google Sheets/Drive.\n\n${options.length ? options.map((o) => `${o.position}. ${o.label}`).join('\n') : 'No se encontraron planillas. Podés buscar por nombre o enviar un enlace.'}`,
      options,
      actions: screen === 'file-search' || !options.length ? ['b', 'x'] : ['o', 'b', 'x'],
    };
  }
  const file = isFileSettingsCandidate(state);
  const targetLink = file
    ? `\nEnlace: https://docs.google.com/spreadsheets/d/${encodeURIComponent(payload.fileId)}/edit`
    : '';
  const base = `Tu hoja actual sigue activa hasta que confirmes el cambio con el botón.\n\nArchivo: ${settingsFileLabel(payload.fileName)}${targetLink}`;
  if (screen === 'sheet') {
    const options = (payload.sheets ?? [])
      .slice(0, 20)
      .map((sheet, i) => ({ position: i + 1, label: sheet.name }));
    return {
      text: `${base}\n\nElegí una hoja de la lista presentada (hasta 20):\n${options.map((o) => `${o.position}. ${o.label}`).join('\n')}\n\n/ajustes recupera los controles; /cancelar permite salir.`,
      options,
      actions: file ? ['o', 'b', 'x'] : ['o', 'x'],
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
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nRevisá las categorías:\n${categories}\n\nPodés agregar categorías y subcategorías a la lista actual. Las existentes se conservan.\n\nEscribí el comando según lo que quieras agregar:\n\n• Una categoría: categorías: Viajes\n• Una subcategoría: categorías: Viajes > Vuelos\n• Varias subcategorías: categorías: Viajes > Vuelos, Hoteles\n\nCuando termines, pulsá Continuar revisión.`,
      options: [],
      actions: ['c', 'b', 'x'],
    };
  if (screen === 'payment')
    return {
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nColumnas:\n${mappings}\n\nCategorías:\n${categories}\n\nMedios de pago:\n${payload.paymentMethods?.join('\n') || '(sin medios de pago)'}\n\nPara modificar los medios de pago, escribí uno de estos comandos:\n\n• Agregar: agregar Efectivo\n• Cambiar un nombre: renombrar Visa a Tarjeta\n• Quitar: quitar Efectivo\n\nCuando termines, pulsá ${file ? 'Activar esta planilla' : 'Activar esta hoja'} para aplicar toda la configuración revisada y usarla en los próximos gastos.\n\nLos gastos anteriores conservan su archivo y hoja originales.`,
      options: [],
      actions: ['a', 'b', 'x'],
    };
  return null;
}
