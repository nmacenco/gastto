// CAPA: Domain
// Estado conversacional de la FSM. Derivado de las tablas
// `conversation_states` y `expense_queue` del esquema SQL (ADR-003).

export const FSM_STATES = [
  'IDLE',
  'SETTINGS_MENU',
  'SETTINGS_OAUTH',
  'SETTINGS_FILE',
  'SETTINGS_SHEET',
  'SETTINGS_MAPPING',
  'SETTINGS_CATEGORIES',
  'ONBOARDING_START',
  'ONBOARDING_DRIVE',
  'ONBOARDING_FILE',
  'ONBOARDING_SHEET',
  'ONBOARDING_VALIDATING_ACCESS',
  'ONBOARDING_MAPPING',
  'ONBOARDING_CATEGORIES',
  'EXPENSE_RECEIVING',
  'EXPENSE_CLARIFYING',
  'EXPENSE_REVIEW',
  'EXPENSE_CORRECTING',
  'EXPENSE_SAVING',
  'EXPENSE_SAVING_RETRY',
  'EXPENSE_UNDO_CONFIRMING',
] as const;

export type FsmState = (typeof FSM_STATES)[number];

export interface ConversationState {
  userId: string;
  /** Monotonic optimistic-concurrency token, serialized as decimal text. */
  revision: string;
  currentState: FsmState;
  statePayload: Record<string, unknown> | null; // JSONB: datos del flujo activo
  enteredAt: Date;
  expiresAt: Date | null; // NULL = sin timeout
  updatedAt: Date;
}

export type ConversationStateExpiryPrecondition = 'unexpired' | 'expired' | 'any';

export interface ConversationStatePrecondition {
  revision: string;
  currentState: string;
  expiry: ConversationStateExpiryPrecondition;
}

export type FinancialExecutionKind = 'save' | 'retry' | 'undo';

export interface FinancialExecutionClaim {
  claimId: string;
  kind: FinancialExecutionKind;
  operationId: string;
  sourceMessageId: string | null;
  status: 'in_flight' | 'outcome_unknown';
  target: Record<string, unknown>;
}

export function getFinancialExecutionClaim(
  payload: Record<string, unknown> | null,
): FinancialExecutionClaim | null {
  const value = payload?.executionClaim;
  if (typeof value !== 'object' || value === null) return null;
  const claim = value as Record<string, unknown>;
  if (
    typeof claim.claimId !== 'string' ||
    !['save', 'retry', 'undo'].includes(String(claim.kind)) ||
    typeof claim.operationId !== 'string' ||
    (claim.sourceMessageId !== null && typeof claim.sourceMessageId !== 'string') ||
    !['in_flight', 'outcome_unknown'].includes(String(claim.status)) ||
    typeof claim.target !== 'object' ||
    claim.target === null
  ) {
    return null;
  }
  return claim as unknown as FinancialExecutionClaim;
}

export type ConversationStateWriteResult =
  | { status: 'updated'; state: ConversationState }
  | { status: 'stale' | 'expired' | 'missing' | 'operation_in_progress' };

// Cola de gastos pendientes (máx. 2 posiciones, 1–2). ADR-003 + E1-US-13.
export interface ExpenseQueueItem {
  id: string;
  userId: string;
  position: 1 | 2; // SMALLINT CHECK BETWEEN 1 AND 2
  rawMessage: string;
  receivedAt: Date;
  channel: 'telegram' | 'whatsapp';
}

// Transiciones válidas de la FSM. La FSM rechaza cualquier transición
// no listada aquí (principio de máquina de estados estricta).
export const FSM_TRANSITIONS: Record<FsmState, FsmState[]> = {
  IDLE: [
    'IDLE',
    'SETTINGS_MENU',
    'ONBOARDING_START',
    'EXPENSE_RECEIVING',
    'EXPENSE_UNDO_CONFIRMING',
  ],
  SETTINGS_MENU: ['SETTINGS_MENU', 'SETTINGS_OAUTH', 'SETTINGS_FILE', 'SETTINGS_SHEET', 'IDLE'],
  SETTINGS_OAUTH: ['SETTINGS_OAUTH', 'IDLE'],
  SETTINGS_FILE: ['SETTINGS_FILE', 'SETTINGS_SHEET', 'SETTINGS_MENU', 'IDLE'],
  SETTINGS_SHEET: ['SETTINGS_SHEET', 'SETTINGS_MAPPING', 'SETTINGS_FILE', 'IDLE'],
  SETTINGS_MAPPING: ['SETTINGS_MAPPING', 'SETTINGS_SHEET', 'SETTINGS_CATEGORIES', 'IDLE'],
  SETTINGS_CATEGORIES: ['SETTINGS_CATEGORIES', 'SETTINGS_MAPPING', 'IDLE'],
  ONBOARDING_START: ['ONBOARDING_START', 'ONBOARDING_DRIVE', 'IDLE'],
  ONBOARDING_DRIVE: ['ONBOARDING_FILE', 'ONBOARDING_DRIVE', 'IDLE'],
  ONBOARDING_FILE: ['ONBOARDING_FILE', 'ONBOARDING_SHEET', 'ONBOARDING_START', 'IDLE'],
  ONBOARDING_SHEET: [
    'ONBOARDING_SHEET',
    'ONBOARDING_VALIDATING_ACCESS',
    'ONBOARDING_START',
    'IDLE',
  ],
  ONBOARDING_VALIDATING_ACCESS: [
    'ONBOARDING_MAPPING',
    'ONBOARDING_SHEET',
    'ONBOARDING_START',
    'IDLE',
  ],
  ONBOARDING_MAPPING: [
    'ONBOARDING_MAPPING',
    'ONBOARDING_CATEGORIES',
    'ONBOARDING_SHEET',
    'ONBOARDING_START',
    'IDLE',
  ],
  ONBOARDING_CATEGORIES: [
    'IDLE',
    'ONBOARDING_CATEGORIES',
    'ONBOARDING_START',
    'ONBOARDING_MAPPING',
  ],
  EXPENSE_RECEIVING: ['EXPENSE_CLARIFYING', 'EXPENSE_REVIEW', 'IDLE', 'ONBOARDING_START'],
  EXPENSE_CLARIFYING: ['EXPENSE_REVIEW', 'IDLE', 'ONBOARDING_START'],
  EXPENSE_REVIEW: ['EXPENSE_REVIEW', 'EXPENSE_SAVING', 'EXPENSE_CORRECTING', 'IDLE'],
  EXPENSE_CORRECTING: ['EXPENSE_REVIEW', 'EXPENSE_CORRECTING', 'IDLE'],
  EXPENSE_SAVING: ['EXPENSE_SAVING', 'IDLE', 'EXPENSE_SAVING_RETRY', 'ONBOARDING_START'],
  EXPENSE_SAVING_RETRY: ['EXPENSE_SAVING_RETRY', 'IDLE', 'ONBOARDING_VALIDATING_ACCESS'],
  EXPENSE_UNDO_CONFIRMING: ['EXPENSE_UNDO_CONFIRMING', 'IDLE'],
};

export function canTransition(from: FsmState, to: FsmState): boolean {
  return FSM_TRANSITIONS[from].includes(to);
}
