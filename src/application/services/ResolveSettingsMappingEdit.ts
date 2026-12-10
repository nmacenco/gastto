// LAYER: Application. Resolve an untrusted proposal against the owned header snapshot.
import type { SettingsMappingDecision } from '../../domain/value-objects/conversation-decision';
import type { SettingsDestinationCandidate } from '../ports/SettingsConfigurationActivation';
import { RuleBasedColumnMappingCorrectionParser } from './ColumnMappingCorrectionParser';
import {
  settingsMappingDecisionSchema,
  settingsMappingAssignmentsSchema,
  SETTINGS_FIELD_LABELS,
} from './settings-mapping-context';

type Mapping = SettingsDestinationCandidate['mappings'][number];
export type SettingsMappingRejection = {
  readonly status: 'edit_rejected';
  readonly reason:
    | 'invalid_reference'
    | 'ambiguous_reference'
    | 'column_in_use'
    | 'unsupported_request';
  readonly text: string;
};
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const reject = (
  reason: SettingsMappingRejection['reason'],
  text: string,
): SettingsMappingRejection => ({ status: 'edit_rejected', reason, text });
const referenceHint =
  'Indicá una sola columna existente, con encabezado libre para el campo que querés asociar. La propuesta sigue pendiente.';
const fieldParser = new RuleBasedColumnMappingCorrectionParser();

function letterPosition(reference: string): number {
  return [...reference.toUpperCase()].reduce(
    (position, letter) => position * 26 + letter.charCodeAt(0) - 64,
    0,
  );
}

export class ResolveSettingsMappingEdit {
  execute(input: {
    rawMessage: string;
    proposal: SettingsMappingDecision;
    columns: readonly { position: number; header: string }[];
    mappings: readonly Mapping[];
  }): { status: 'resolved'; mappings: Mapping[] } | SettingsMappingRejection {
    const checked = settingsMappingDecisionSchema.safeParse(input.proposal);
    const stored = settingsMappingAssignmentsSchema.safeParse(input.mappings);
    if (
      !checked.success ||
      !stored.success ||
      stored.data.some(
        (mapping) => !input.columns.some((column) => column.position === mapping.columnIndex + 1),
      ) ||
      !input.rawMessage.trim() ||
      input.rawMessage.length > 8000
    )
      return reject('unsupported_request', referenceHint);
    const proposal = checked.data;
    const raw = normalize(input.rawMessage);
    const reference = normalize(proposal.columnReference);
    // Quoted headers are data, not commands or other column references.
    const prose = raw.replace(/(["'])[\s\S]*?\1/g, ' ');
    if (
      /\b(no|nunca|jamas|tampoco|sin|confirmar|confirma|confirmame|confirmalo|activar|activa|activala|activalo|guardar|guarda|cancelar|cancela|salir|eliminar|borra)\b/u.test(
        prose,
      ) ||
      /\/(?:cancelar|ajustes)\b/u.test(prose) ||
      /\bsi\b/u.test(input.rawMessage.toLowerCase())
    )
      return reject(
        'unsupported_request',
        'Pedí un solo cambio de columna, sin mezclarlo con confirmar, activar o cancelar. La propuesta sigue pendiente.',
      );
    const fields = fieldParser.recognizeFields(prose);
    if (fields.length > 1)
      return reject(
        'unsupported_request',
        'Indicá un solo campo por mensaje. La propuesta sigue pendiente.',
      );
    if (fields.length === 1 && fields[0] !== proposal.field)
      return reject('unsupported_request', referenceHint);
    // An exact canonical command cannot be silently reinterpreted as a different field/index.
    const canonical = raw.match(/^([a-z_]+)\s*=\s*(\d+)$/u);
    if (canonical && (canonical[1] !== proposal.field || canonical[2] !== reference))
      return reject('invalid_reference', referenceHint);
    const escaped = reference.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'u').test(raw))
      return reject('invalid_reference', referenceHint);
    const quoted = [...raw.matchAll(/(["'])(.*?)\1/gu)];
    const headerReference = quoted.some((match) => normalize(match[2] ?? '') === reference);
    const numbers = [
      ...prose.matchAll(/(?<![\p{L}\p{N}_])-?\d+(?:[.,]\d+)?(?![\p{L}\p{N}_])/gu),
    ].map((match) => match[0]);
    const explicit = [
      ...prose.matchAll(/\b(?:columna|culumna|column|col)\b\s*([a-z]{1,3}\b|\d+(?:[.,]\d+)?)/gu),
    ].map((match) => match[1]!);
    const alternatives = [
      ...prose.matchAll(/\b([a-z]{1,3})\s+(?:o|u|y)\s+([a-z]{1,3})\b/gu),
    ].flatMap((match) => [match[1]!, match[2]!]);
    const references = [...numbers, ...explicit, ...alternatives];
    if (
      new Set(references).size > 1 ||
      quoted.length > 1 ||
      references.some((value) => value !== reference) ||
      (headerReference && references.length)
    )
      return reject(
        'ambiguous_reference',
        'Encontré más de una referencia de columna. Indicá una sola para conservar el resto del mapeo.',
      );
    let matches: readonly { position: number; header: string }[];
    if (!headerReference && /^\d+$/u.test(reference)) {
      const position = Number(reference);
      matches =
        Number.isSafeInteger(position) && position > 0
          ? input.columns.filter((column) => column.position === position)
          : [];
    } else if (!headerReference && /^[a-z]{1,3}$/u.test(reference)) {
      matches = input.columns.filter((column) => column.position === letterPosition(reference));
    } else {
      matches = input.columns.filter((column) => normalize(column.header) === reference);
    }
    if (matches.length > 1)
      return reject(
        'ambiguous_reference',
        'Ese encabezado aparece en varias columnas. Indicá su número o letra.',
      );
    const column = matches[0];
    if (!column || !column.header.trim())
      return reject(
        'invalid_reference',
        'Esa columna no está disponible o no tiene encabezado. Elegí una de las columnas mostradas.',
      );
    const owner = input.mappings.find(
      (mapping) => mapping.columnIndex === column.position - 1 && mapping.field !== proposal.field,
    );
    if (owner)
      return reject(
        'column_in_use',
        `La columna ${column.position} ya está asociada a ${SETTINGS_FIELD_LABELS[owner.field]}. Elegí una columna libre; el mapeo se conserva.`,
      );
    return {
      status: 'resolved',
      mappings: [
        ...input.mappings
          .filter((mapping) => mapping.field !== proposal.field)
          .map((mapping) => ({ ...mapping })),
        { field: proposal.field, columnIndex: column.position - 1, columnHeader: column.header },
      ],
    };
  }
}
