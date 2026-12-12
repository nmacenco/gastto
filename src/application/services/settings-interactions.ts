import type { SpreadsheetConfig } from '../../domain/entities/SpreadsheetConfig';
import type { ConversationDecision } from '../../domain/value-objects/conversation-decision';
// LAYER: Application. Versioned persisted evidence shared with transactional adapters.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { ConversationState } from '../../domain/entities/ConversationState';

export const SETTINGS_INTERACTION_VERSION = 1;

/** Bound displayed references without changing the file name/ID bound by the target hash. */
export function settingsFileLabel(fileName: string): string {
  const name = fileName.trim();
  if (name.length <= 200) return name;
  let label = '';
  for (const character of name) {
    if (label.length + character.length > 199) break;
    label += character;
  }
  return `${label}…`;
}

const presentationBase = z
  .object({
    reference: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    revision: z.number().int().positive().safe(),
    screen: z.enum([
      'entry',
      'root',
      'file',
      'file-search',
      'sheet',
      'columns',
      'mapping',
      'categories',
      'payment',
    ]),
    sourceConfigId: z.string().min(1).nullable(),
    sourceConfigHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    targetHash: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.string().datetime({ offset: true }),
    presentedAt: z.string().datetime({ offset: true }).nullable(),
    actions: z
      .array(z.enum(['e', 'o', 'c', 'a', 'b', 'x']))
      .min(1)
      .max(6),
    options: z
      .array(
        z
          .object({
            position: z.number().int().min(1).max(20),
            label: z.string().trim().min(1).max(200),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export const settingsPresentationSchema = z.discriminatedUnion('version', [
  presentationBase
    .extend({
      version: z.literal(1),
      screen: z.enum(['entry', 'root', 'sheet', 'columns', 'mapping', 'categories', 'payment']),
    })
    .strict(),
  presentationBase
    .extend({
      version: z.literal(2),
      kind: z.literal('file-change'),
      screen: z.enum(['file', 'file-search', 'sheet', 'mapping', 'categories', 'payment']),
    })
    .strict(),
]);
export const fileChangeEvidenceSchema = z
  .object({
    version: z.literal(2),
    kind: z.literal('file-change'),
    sourceConfigId: z.string().min(1),
    sourceConfigHash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export function fileChangeEvidence(payload: Record<string, unknown> | null) {
  const parsed = fileChangeEvidenceSchema.safeParse(payload?.settingsFileChange);
  return payload?.settingsInteractionVersion === 2 &&
    payload.origin === 'file' &&
    payload.accountChangeRequestId === undefined &&
    parsed.success &&
    parsed.data.sourceConfigId === payload.sourceConfigId
    ? parsed.data
    : null;
}
export type SettingsPresentation = z.infer<typeof settingsPresentationSchema>;

export function parseSettingsPresentation(
  payload: Record<string, unknown> | null,
): SettingsPresentation | null {
  const result = settingsPresentationSchema.safeParse(payload?.settingsPresentation);
  return result.success ? result.data : null;
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .filter((key) => record[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function settingsTargetHash(payload: Record<string, unknown> | null): string {
  const { settingsPresentation: _presentation, ...target } = payload ?? {};
  return createHash('sha256').update(canonical(target)).digest('hex');
}

export function isSettingsRoot(state: ConversationState): boolean {
  return state.currentState === 'SETTINGS_MENU' && state.statePayload?.screen === undefined;
}

export function isSheetSettingsCandidate(state: ConversationState): boolean {
  return (
    ['SETTINGS_SHEET', 'SETTINGS_MAPPING', 'SETTINGS_CATEGORIES'].includes(state.currentState) &&
    state.statePayload?.origin === 'sheet' &&
    state.statePayload.accountChangeRequestId === undefined
  );
}

export function isFileSettingsCandidate(state: ConversationState): boolean {
  return (
    ['SETTINGS_FILE', 'SETTINGS_SHEET', 'SETTINGS_MAPPING', 'SETTINGS_CATEGORIES'].includes(
      state.currentState,
    ) &&
    state.statePayload?.origin === 'file' &&
    state.statePayload.accountChangeRequestId === undefined
  );
}
export function isSettingsCandidate(state: ConversationState): boolean {
  return isSheetSettingsCandidate(state) || isFileSettingsCandidate(state);
}
export function isMigratedSettingsCandidate(
  state: ConversationState,
  channel?: 'telegram' | 'whatsapp',
): boolean {
  return (
    isSettingsCandidate(state) &&
    (channel !== 'whatsapp' ||
      state.statePayload?.settingsInteractionVersion !== undefined ||
      state.statePayload?.settingsPresentation !== undefined ||
      state.statePayload?.settingsFileChange !== undefined)
  );
}

/** Only trusted WhatsApp execution may retain the unmarked legacy grammar. */
export function isMigratedSheetSettingsCandidate(
  state: ConversationState,
  channel?: 'telegram' | 'whatsapp',
): boolean {
  return (
    isSheetSettingsCandidate(state) &&
    (channel !== 'whatsapp' ||
      state.statePayload?.settingsInteractionVersion !== undefined ||
      state.statePayload?.settingsPresentation !== undefined)
  );
}

export function isSettingsInteractionScope(
  state: ConversationState | null,
  channel: string | undefined,
): boolean {
  return (
    channel === 'telegram' &&
    state !== null &&
    (isSettingsRoot(state) || isSettingsCandidate(state))
  );
}

export function settingsScreen(state: ConversationState): SettingsPresentation['screen'] | null {
  if (state.currentState === 'IDLE' && state.statePayload?.screen === undefined) return 'entry';
  if (isSettingsRoot(state)) return 'root';
  if (!isSettingsCandidate(state)) return null;
  if (state.currentState === 'SETTINGS_FILE')
    return state.statePayload?.step === 'searching'
      ? 'file-search'
      : state.statePayload?.step === undefined
        ? 'file'
        : null;
  if (state.currentState === 'SETTINGS_SHEET') return 'sheet';
  if (state.currentState === 'SETTINGS_MAPPING')
    return state.statePayload?.step === 'same-columns'
      ? 'columns'
      : state.statePayload?.step === 'review'
        ? 'mapping'
        : null;
  if (
    state.statePayload?.stage !== undefined &&
    state.statePayload.stage !== 'categories' &&
    state.statePayload.stage !== 'payment_methods'
  )
    return null;
  return state.statePayload?.stage === 'payment_methods' ? 'payment' : 'categories';
}

export function settingsSubstep(state: ConversationState): string | null {
  const screen = settingsScreen(state);
  return screen && screen !== 'entry' ? `settings-${screen}` : null;
}

export function currentSettingsPresentation(
  state: ConversationState,
  now = Date.now(),
): SettingsPresentation | null {
  const presentation = parseSettingsPresentation(state.statePayload);
  const file = isFileSettingsCandidate(state);
  const evidence = fileChangeEvidence(state.statePayload);
  return presentation &&
    (file
      ? presentation.version === 2 &&
        evidence !== null &&
        presentation.sourceConfigId === evidence.sourceConfigId &&
        presentation.sourceConfigHash === evidence.sourceConfigHash
      : presentation.version === 1 &&
        (state.statePayload?.settingsInteractionVersion === undefined ||
          state.statePayload.settingsInteractionVersion === 1)) &&
    presentation.screen === settingsScreen(state) &&
    presentation.presentedAt &&
    Date.parse(presentation.expiresAt) > now &&
    Date.parse(presentation.presentedAt) <= now &&
    presentation.targetHash === settingsTargetHash(state.statePayload) &&
    (state.expiresAt === null || state.expiresAt.getTime() === Date.parse(presentation.expiresAt))
    ? presentation
    : null;
}

export const settingsControlCopies = {
  recovery:
    'Usá los botones vigentes. Para volver a mostrarlos, enviá /ajustes. Para salir del flujo, usá /cancelar.',
  stale: 'Ese control ya no está vigente. Enviá /ajustes para recuperar el paso actual.',
  unavailable: 'No pude mostrar configuración. Podés volver a intentar con /ajustes.',
  setup: 'Primero completá la configuración inicial con empezar. No se abrió configuración.',
  controls:
    'Usá el botón vigente para confirmar este cambio. /ajustes vuelve a mostrar los controles; /cancelar permite salir.',
  blocked(state: ConversationState): string {
    if (state.currentState === 'EXPENSE_SAVING' || state.currentState === 'EXPENSE_SAVING_RETRY')
      return 'Hay un guardado pendiente. Seguí su recuperación vigente antes de pedir configuración. El gasto no se vuelve a guardar automáticamente.';
    if (state.currentState === 'EXPENSE_UNDO_CONFIRMING')
      return 'Hay una solicitud de deshacer pendiente. Resolvé ese paso con sus controles vigentes antes de volver a pedir configuración.';
    if (state.currentState === 'EXPENSE_CORRECTING')
      return 'Tenés una corrección pendiente. Resolvé la selección o el consentimiento de catálogo con sus controles vigentes, o usá /cancelar. Después volvé a pedir el cambio de hoja.';
    if (state.currentState === 'EXPENSE_CLARIFYING')
      return 'Tenés un gasto pendiente de completar. Respondé el dato solicitado o usá /cancelar. Después volvé a pedir el cambio de hoja.';
    return state.currentState.startsWith('EXPENSE_')
      ? 'Tenés un gasto pendiente. Terminá este paso o cancelá el gasto con el control vigente. Después volvé a pedir el cambio de hoja; si hay más gastos en cola, resolvelos primero.'
      : 'Terminá el proceso actual o usá su salida vigente. Después volvé a pedir configuración.';
  },
};

export type SettingsSemanticDecision = Extract<
  ConversationDecision,
  {
    action:
      | 'request_settings_entry'
      | 'request_settings_controls'
      | 'find_settings_file'
      | 'edit_settings_draft'
      | 'edit_settings_mapping'
      | 'select_option'
      | 'request_contextual_help';
  }
>;
export function isSettingsSemanticDecision(
  decision: ConversationDecision,
): decision is SettingsSemanticDecision {
  return [
    'request_settings_entry',
    'request_settings_controls',
    'find_settings_file',
    'edit_settings_draft',
    'edit_settings_mapping',
    'select_option',
    'request_contextual_help',
  ].includes(decision.action);
}

export function settingsSourceHash(
  config:
    | (Pick<
        SpreadsheetConfig,
        'id' | 'fileId' | 'fileName' | 'sheetName' | 'headerRowIndex' | 'updatedAt'
      > & { readonly provider: string })
    | null,
): string | null {
  return config
    ? settingsTargetHash({
        id: config.id,
        provider: config.provider,
        fileId: config.fileId,
        fileName: config.fileName,
        sheetName: config.sheetName,
        headerRowIndex: config.headerRowIndex,
        updatedAt: config.updatedAt.toISOString(),
      })
    : null;
}
