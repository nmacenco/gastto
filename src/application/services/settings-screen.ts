// LAYER: Application. Reviewed candidate copy; provider previews never enter routing context.
import { z } from 'zod';
import type { ConversationState } from '../../domain/entities/ConversationState';
import { projectSettingsMapping, SETTINGS_FIELD_LABELS } from './settings-mapping-context';
import {
  isFileSettingsCandidate,
  settingsFileLabel,
  settingsScreen,
} from './settings-interactions';
import type { SettingsScreenDescription } from '../use-cases/spreadsheet/RequestSettingsControls';
import { SETTINGS_ACTION_TEXT_LIMIT } from '../ports/output/settings-action.presenter';

function abbreviateHeader(header: string, limit: number): string {
  if (header.length <= limit) return header;
  let end = limit - 1;
  const last = header.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end--;
  return `${header.slice(0, end)}…`;
}

function describePaymentReview(body: string, instructions: string): SettingsScreenDescription {
  const messages: string[] = [];
  let start = 0;
  while (body.length - start > SETTINGS_ACTION_TEXT_LIMIT) {
    let end = body.lastIndexOf('\n', start + SETTINGS_ACTION_TEXT_LIMIT - 1) + 1;
    if (end <= start || !body.slice(start, end).trim()) end = start + SETTINGS_ACTION_TEXT_LIMIT;
    // A long category/subcategory line may need splitting inside the line.
    const last = body.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end--;
    messages.push(body.slice(start, end));
    start = end;
  }
  const tail = body.slice(start);
  if (tail.length + 2 + instructions.length <= SETTINGS_ACTION_TEXT_LIMIT)
    messages.push(`${tail}\n\n${instructions}`);
  else messages.push(tail, instructions);
  const text = messages.pop()!;
  return {
    text,
    ...(messages.length ? { precedingTexts: messages } : {}),
    options: [],
    actions: ['a', 'b', 'x'],
  };
}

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
  paymentColumnMapped: z.boolean().optional(),
});

export function describeSettingsCandidate(
  state: ConversationState,
): SettingsScreenDescription | null {
  const screen = settingsScreen(state);
  const mappingContext = screen === 'mapping' ? projectSettingsMapping(state) : undefined;
  // An oversized mapped header must still permit back/cancel recovery.
  const parsed = candidateDisplay.safeParse(
    mappingContext === null ? { ...state.statePayload, mappings: [] } : state.statePayload,
  );
  if (!parsed.success) return null;
  const payload = parsed.data;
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
  if (screen === 'mapping') {
    const context = mappingContext;
    if (!context)
      return {
        text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nNo pude representar los encabezados de esta hoja para revisar sus columnas. Usá Volver para elegir otra hoja o Cancelar para salir.`,
        options: [],
        actions: ['b', 'x'],
      };
    const missing = context.fields.filter(
      (item) => !payload.mappings?.some((mapping) => mapping.field === item.field),
    );
    const owners = new Map(payload.mappings?.map((m) => [m.columnIndex + 1, m.field]));
    const paymentColumns = context.columns.filter(
      ({ header, position }) =>
        !owners.has(position) && /^(?:pago|medio[ _]+(?:de[ _]+)?pago)$/iu.test(header.trim()),
    );
    const position = paymentColumns.length === 1 ? paymentColumns[0]?.position : undefined;
    let guidance =
      'Para corregir una asociación, indicá el campo y el número de una columna libre con encabezado.';
    if (missing.some(({ field }) => field === 'medio_pago')) {
      guidance = position
        ? `Para asociar Medio de pago, escribí uno de estos comandos:\n• medio de pago columna ${position}\n• medio_pago=${position}`
        : 'Para asociar Medio de pago, indicá el número de la columna libre con encabezado que usás para los pagos. Si le falta el encabezado, agregalo en la planilla y volvé a seleccionar la hoja.';
    }
    // Keep every column position and field association; shorten only displayed headers.
    for (const width of [200, 120, 80, 60, 40, 24, 12, 4, 1]) {
      let abbreviated = false;
      const displayHeader = (header: string) => {
        if (header.length > width) abbreviated = true;
        return abbreviateHeader(header, width);
      };
      const available = context.columns
        .map(({ position, header }) => {
          const owner = owners.get(position);
          const label = context.fields.find(({ field }) => field === owner)?.label ?? owner;
          const status = owner ? ` (asociada a ${label})` : header.trim() ? ' (libre)' : '';
          return `${position}: ${header.trim() ? displayHeader(header) : '(sin encabezado)'}${status}`;
        })
        .join('\n');
      const displayedMappings = (payload.mappings ?? [])
        .map(
          (mapping) =>
            `${mapping.field}: ${mapping.columnIndex + 1} (${displayHeader(mapping.columnHeader)})`,
        )
        .join('\n');
      const note = abbreviated
        ? '\n\nLos encabezados largos se muestran abreviados. Elegí la columna por su número o letra.'
        : '';
      const text = `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nRevisá las columnas:\n${displayedMappings}\n\nColumnas de la hoja:\n${available}${note}\n\nCampos sin asociar: ${missing.map((item) => `${SETTINGS_FIELD_LABELS[item.field]} (${item.field})`).join(', ') || '(ninguno)'}\n\n${guidance}\n\nCuando termines, pulsá Continuar revisión.`;
      if (text.length <= SETTINGS_ACTION_TEXT_LIMIT)
        return { text, options: [], actions: ['c', 'b', 'x'] };
    }
    return {
      text: 'No pude mostrar todas las columnas en este mensaje. Usá Volver para elegir otra hoja o Cancelar para salir.',
      options: [],
      actions: ['b', 'x'],
    };
  }
  if (screen === 'categories')
    return {
      text: `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nRevisá las categorías:\n${categories}\n\nPodés agregar categorías y subcategorías a la lista actual. Las existentes se conservan.\n\nEscribí el comando según lo que quieras agregar:\n\n• Una categoría: categorías: Viajes\n• Una subcategoría: categorías: Viajes > Vuelos\n• Varias subcategorías: categorías: Viajes > Vuelos, Hoteles\n\nCuando termines, pulsá Continuar revisión.`,
      options: [],
      actions: ['c', 'b', 'x'],
    };
  if (screen === 'payment') {
    // Older drafts may lack detection metadata; mappings own where future values are written.
    const paymentColumn = payload.mappings?.find((mapping) => mapping.field === 'medio_pago');
    const readiness = paymentColumn
      ? `Medio de pago asociado a la columna ${paymentColumn.columnIndex + 1} (${paymentColumn.columnHeader}).${payload.paymentMethods?.length ? '' : '\nNo se encontraron medios de pago en esa columna. Podés agregarlos manualmente.'}`
      : 'Sin columna asociada a medio de pago. Los medios que agregues se guardarán solo en Gastto.\n\nPara asociarla, pulsá Volver para revisar categorías y Volver otra vez para revisar columnas. Después tendrás que revisar nuevamente categorías y medios de pago.';
    return describePaymentReview(
      `${base}\nHoja propuesta: ${payload.sheetName ?? ''}\n\nColumnas:\n${mappings}\n\nCategorías:\n${categories}\n\n${readiness}\n\nMedios de pago:\n${payload.paymentMethods?.join('\n') || '(sin medios de pago)'}`,
      `Para modificar los medios de pago, escribí uno de estos comandos:\n\n• Agregar: agregar Efectivo\n• Cambiar un nombre: renombrar Visa a Tarjeta\n• Quitar: quitar Efectivo\n\nCuando termines, pulsá ${file ? 'Activar esta planilla' : 'Activar esta hoja'} para aplicar toda la configuración revisada y usarla en los próximos gastos.\n\nLos gastos anteriores conservan su archivo y hoja originales.`,
    );
  }
  return null;
}
