// LAYER: Application
// Shared conversational intent detection utilities.
// Centralizes confirmation, cancellation, and undo intent detection used across use cases.

const CONFIRM_WORDS = [
  'si',
  'yes',
  'ok',
  'dale',
  'confirmo',
  'correcto',
  'listo',
  'va',
  'barbaro',
  'okey',
  'perfecto',
  'yep',
  'sip',
  'vale',
  'orale',
  'ya',
];

const CANCEL_WORDS = ['cancelar', 'cancela', 'para', 'stop', 'salir', 'cancel', 'exit'];

const EXPLICIT_CANCEL_COMMANDS = ['cancelar', 'salir', 'cancel', 'exit'];

const UNDO_COMMANDS = ['deshacer', 'undo', 'borrar el ultimo'];

const REJECT_MAPPING_PHRASES = [
  'no',
  'incorrecto',
  'mal',
  'malo',
  'wrong',
  'no es correcto',
  'no esta bien',
  'no está bien',
  'no es eso',
  'cambiar todo',
  'rehacer',
  'otra vez',
];

const LIST_COLUMNS_PHRASES = [
  'mostrar columnas',
  'ver columnas',
  'listar columnas',
  'que columnas',
  'cuales columnas',
  'cuáles columnas',
  'show columns',
  'list columns',
  'available columns',
  'columnas disponibles',
];

const IDK_VARIANTS = [
  'no sé',
  'no se',
  'no lo se',
  'no sé cuál',
  'no se cual',
  'no lo sé',
  'no sé cual',
  'ni idea',
  'no tengo idea',
  'no se cual es',
  'no sé cual es',
  'no se cual usar',
  'no sé cual usar',
  'no se',
  'nose',
  'no sepa',
  'no c',
  'noce',
  'no se cual',
  'no sé cual',
];

function normalizeConfirmationIntent(rawMessage: string): string {
  return rawMessage
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/^[¿?¡!.,]+/, '')
    .replace(/[¿?¡!.,]+$/, '')
    .trim()
    .replace(/\s+/g, ' ');
}

export function isConfirmIntent(rawMessage: string): boolean {
  return CONFIRM_WORDS.includes(normalizeConfirmationIntent(rawMessage));
}

export function isOnboardingConfirmIntent(rawMessage: string): boolean {
  const normalized = normalizeConfirmationIntent(rawMessage);
  return normalized === 'confirmar' || CONFIRM_WORDS.includes(normalized);
}

export function isCancelIntent(rawMessage: string): boolean {
  const normalized = normalizeConfirmationIntent(rawMessage);
  // Whole-message authority only. A prefix such as "Para cambiar de hoja..."
  // or a command mixed with another request is not cancellation consent.
  return [
    ...CANCEL_WORDS,
    'no',
    'no quiero',
    'no registres',
    'do not register',
    'cancel it',
    'cancelar todo',
  ].includes(normalized);
}

export function isExplicitCancelCommand(rawMessage: string): boolean {
  return EXPLICIT_CANCEL_COMMANDS.includes(rawMessage.toLocaleLowerCase('es').trim());
}

export function isStartOnboardingCommand(rawMessage: string): boolean {
  return rawMessage.toLocaleLowerCase('es').trim() === 'empezar';
}

export function isUndoIntent(rawMessage: string): boolean {
  const normalized = rawMessage
    .toLocaleLowerCase('es')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return UNDO_COMMANDS.includes(normalized);
}

export function isListColumnsIntent(rawMessage: string): boolean {
  const normalized = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return LIST_COLUMNS_PHRASES.some(
    (phrase) => normalized === phrase || normalized.includes(phrase),
  );
}

export function isRejectMappingIntent(rawMessage: string): boolean {
  const normalized = rawMessage
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return REJECT_MAPPING_PHRASES.some((phrase) => {
    if (normalized === phrase) return true;
    const boundaryPattern = new RegExp(`(?:^|\\s)${phrase}(?:\\s|$)`);
    return boundaryPattern.test(normalized);
  });
}

export function isIdkVariant(rawMessage: string): boolean {
  const normalized = rawMessage.toLowerCase().trim().replace(/\s+/g, ' ');
  return IDK_VARIANTS.includes(normalized);
}
