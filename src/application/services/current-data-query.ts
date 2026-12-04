// LAYER: Application. Read-only query contracts and authenticated snapshot validation.
import type {
  ConversationState,
  ConversationStatePrecondition,
} from '../../domain/entities/ConversationState';
import type { SpreadsheetConfig } from '../../domain/entities/SpreadsheetConfig';
import type {
  IUserRepository,
  ISpreadsheetConfigRepository,
} from '../../domain/ports/repositories';
import { tryNormalizeExpenseReviewPayload } from '../../domain/value-objects/expense-review-payload';
import type { ValidateConversationSnapshot } from './semantic-router/ValidateConversationSnapshot';

export interface CurrentDataQueryInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
}

export type CurrentDataQueryFailure = {
  readonly code:
    | 'missing_configuration'
    | 'stale_context'
    | 'invalid_state_context'
    | 'unavailable';
};

export interface CurrentDataQueryDeps {
  readonly users: Pick<IUserRepository, 'findByMessagingIdentity'>;
  readonly configs: Pick<ISpreadsheetConfigRepository, 'findByUserId'>;
  readonly snapshotValidator: Pick<ValidateConversationSnapshot, 'execute'>;
  readonly logger: { error(data: Record<string, unknown>): void };
}

export function isCurrentDataQueryScope(state: ConversationState, channel: string): boolean {
  if (channel !== 'telegram') return false;
  if (
    state.statePayload?.executionClaim !== undefined &&
    state.statePayload.executionClaim !== null
  )
    return false;
  if (
    state.expiresAt !== null &&
    (!Number.isFinite(state.expiresAt.getTime()) || state.expiresAt.getTime() <= Date.now())
  )
    return false;
  const step = state.statePayload?.step;
  if (step !== undefined && step !== null && step !== 'default') return false;
  if (state.currentState === 'IDLE')
    return state.statePayload?.screen === undefined || state.statePayload.screen === null;
  if (state.currentState !== 'EXPENSE_REVIEW' || state.expiresAt === null) return false;
  return Boolean(tryNormalizeExpenseReviewPayload(state.statePayload)?.reviewBinding?.presentedAt);
}

function configFingerprint(config: SpreadsheetConfig | null): string {
  if (!config) return 'null';
  return JSON.stringify([
    config.id,
    config.userId,
    config.isActive,
    config.provider,
    config.fileId,
    config.fileName,
    config.sheetName,
    config.updatedAt,
  ]);
}

export class CurrentDataQueryContext {
  constructor(private readonly deps: CurrentDataQueryDeps) {}

  async load(
    input: CurrentDataQueryInput,
  ): Promise<
    | { readonly code: 'current'; readonly config: SpreadsheetConfig; readonly fingerprint: string }
    | CurrentDataQueryFailure
  > {
    const before = await this.deps.snapshotValidator.execute(input);
    if (before.status !== 'current') return { code: 'stale_context' };
    if (
      before.state.userId !== input.userId ||
      !isCurrentDataQueryScope(before.state, input.channel)
    )
      return { code: 'invalid_state_context' };
    const user = await this.deps.users.findByMessagingIdentity(input.channel, input.externalId);
    if (user?.userId !== input.userId) return { code: 'invalid_state_context' };
    const config = await this.deps.configs.findByUserId(input.userId);
    const fingerprint = configFingerprint(config);
    if (config && config.userId !== input.userId) return { code: 'invalid_state_context' };
    const current = await this.validate(input, fingerprint);
    if (!current) return { code: 'stale_context' };
    if (!config || config.isActive === false) return { code: 'missing_configuration' };
    if (config.isActive !== true) return { code: 'invalid_state_context' };
    if (
      ![config.id, config.fileId, config.fileName, config.sheetName].every(
        (value) => typeof value === 'string' && value.trim().length > 0,
      )
    )
      return { code: 'missing_configuration' };
    if (
      !['google', 'microsoft'].includes(config.provider) ||
      !(config.updatedAt instanceof Date) ||
      !Number.isFinite(config.updatedAt.getTime())
    )
      return { code: 'invalid_state_context' };
    return { code: 'current', config, fingerprint };
  }

  async validate(input: CurrentDataQueryInput, fingerprint: string): Promise<boolean> {
    const config = await this.deps.configs.findByUserId(input.userId);
    const current = await this.deps.snapshotValidator.execute(input);
    return (
      current.status === 'current' &&
      current.state.userId === input.userId &&
      isCurrentDataQueryScope(current.state, input.channel) &&
      configFingerprint(config) === fingerprint
    );
  }
}
