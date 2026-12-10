// LAYER: Application. One read-only operation with application-owned identity and snapshots.
import type { ConversationStatePrecondition } from '../../../domain/entities/ConversationState';
import type {
  IUserRepository,
  ISpreadsheetConfigRepository,
} from '../../../domain/ports/repositories';
import {
  CONTEXTUAL_HELP_TOPICS,
  type ContextualHelpTopic,
  type ContextualHelpResult,
} from '../../../domain/value-objects/contextual-help';
import { tryNormalizeExpenseReviewPayload } from '../../../domain/value-objects/expense-review-payload';
import type { ValidateConversationSnapshot } from '../../services/semantic-router/ValidateConversationSnapshot';
import { helpGuidance, type HelpCapabilities } from '../../services/contextual-help/catalog';
import type { GetSpreadsheetSettings } from '../spreadsheet/GetSpreadsheetSettings';

export interface GetContextualHelpInput {
  readonly userId: string;
  readonly externalId: string;
  readonly channel: 'telegram' | 'whatsapp';
  readonly expected: ConversationStatePrecondition;
  readonly topic: ContextualHelpTopic;
}

export class GetContextualHelp {
  constructor(
    private readonly deps: {
      readonly users: Pick<IUserRepository, 'findByMessagingIdentity'>;
      readonly configs: Pick<ISpreadsheetConfigRepository, 'findByUserId'>;
      readonly settings: Pick<GetSpreadsheetSettings, 'execute'>;
      readonly snapshotValidator: Pick<ValidateConversationSnapshot, 'execute'>;
      readonly capabilities: HelpCapabilities;
      readonly logger: { error(data: Record<string, unknown>): void };
    },
  ) {}

  async execute(input: GetContextualHelpInput): Promise<ContextualHelpResult> {
    if (!CONTEXTUAL_HELP_TOPICS.includes(input.topic)) return { code: 'unsupported_topic' };
    try {
      const user = await this.deps.users.findByMessagingIdentity(input.channel, input.externalId);
      if (user?.userId !== input.userId) return { code: 'invalid_state_context' };
      const snapshot = await this.deps.snapshotValidator.execute(input);
      if (snapshot.status !== 'current') return { code: 'stale_context' };
      const state = snapshot.state;
      if (
        state.userId !== input.userId ||
        !['IDLE', 'EXPENSE_REVIEW'].includes(state.currentState) ||
        (state.statePayload?.step !== null &&
          state.statePayload?.step !== undefined &&
          state.statePayload.step !== 'default') ||
        (state.currentState === 'IDLE' &&
          state.statePayload?.screen !== null &&
          state.statePayload?.screen !== undefined)
      ) {
        return { code: 'invalid_state_context' };
      }
      const review =
        state.currentState === 'EXPENSE_REVIEW'
          ? tryNormalizeExpenseReviewPayload(state.statePayload)
          : null;
      if (state.currentState === 'EXPENSE_REVIEW' && !review?.reviewBinding?.presentedAt)
        return { code: 'invalid_state_context' };
      const config = await this.deps.configs.findByUserId(input.userId);
      if (config && (config.userId !== input.userId || !config.isActive))
        return { code: 'invalid_state_context' };
      const settings = await this.deps.settings.execute({ userId: input.userId });
      const currentConfig = await this.deps.configs.findByUserId(input.userId);
      const currentSettings = await this.deps.settings.execute({ userId: input.userId });
      const current = await this.deps.snapshotValidator.execute(input);
      if (
        current.status !== 'current' ||
        JSON.stringify(config) !== JSON.stringify(currentConfig) ||
        settings.credentialStatus !== currentSettings.credentialStatus ||
        settings.provider !== currentSettings.provider
      )
        return { code: 'stale_context' };
      const capabilities = {
        ...this.deps.capabilities,
        googleSettings:
          this.deps.capabilities.googleSettings &&
          (config?.provider ?? settings.provider ?? 'google') === 'google',
        emailReplacement: this.deps.capabilities.emailReplacement && input.channel === 'telegram',
        accountDeletion: this.deps.capabilities.accountDeletion && input.channel === 'telegram',
      };
      if (input.topic === 'change_sheet' && !capabilities.googleSettings)
        return { code: 'unavailable' };
      const guidance = helpGuidance(
        input.topic,
        capabilities,
        review ? 'finish_or_cancel_expense' : 'none',
        review?.awaitingZeroConfirmation
          ? 'zero_amount'
          : review?.pendingHighAmountConfirmation
            ? 'high_amount'
            : 'normal',
      );
      if (
        settings.credentialStatus !== 'available' ||
        !config?.fileId ||
        !config.sheetName ||
        !config.categoriesConfirmedAt
      ) {
        const useAccessAdmission = capabilities.accessApproval && input.channel === 'telegram';
        const reconnectDestination =
          settings.credentialStatus !== 'available' &&
          Boolean(config?.fileId && config.sheetName) &&
          !useAccessAdmission;
        if (reconnectDestination && !capabilities.googleSettings) return { code: 'unavailable' };
        return {
          code: 'setup_required',
          guidance,
          nextStep:
            settings.credentialStatus !== 'available' && useAccessAdmission
              ? 'continue_oauth'
              : reconnectDestination
                ? 'reauthorize_google'
                : 'start_onboarding',
        };
      }
      return { code: 'available', guidance };
    } catch {
      this.deps.logger.error({
        msg: 'Contextual help lookup failed',
        endpoint: 'GetContextualHelp.execute',
        code: 'CONTEXTUAL_HELP_UNAVAILABLE',
        userId: input.userId,
      });
      return { code: 'unavailable' };
    }
  }
}
