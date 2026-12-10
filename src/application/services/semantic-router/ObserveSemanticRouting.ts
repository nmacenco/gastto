import { isSettingsInteractionScope, isSettingsSemanticDecision } from '../settings-interactions';
import { isExpenseChoiceScope } from '../expense-choice-controls';
import { isExplicitReviewScope } from '../expense-review-controls';
import { isCurrentDataQueryScope } from '../current-data-query';
import {
  isCurrentDataQueryDecision,
  isCurrentDataQueryAction,
  type CurrentDataQueryDecision,
} from './query-capabilities';
import type {
  ContextualHelpRequest,
  ContextualHelpResult,
  ContextualHelpTopic,
} from '../../../domain/value-objects/contextual-help';
// LAYER: Application. Resolves one constrained semantic turn without business-effect ports.
import { z } from 'zod';
import {
  FSM_STATES,
  type ConversationState,
  type ConversationStatePrecondition,
} from '../../../domain/entities/ConversationState';
import type {
  SemanticRouterErrorCode,
  SemanticRouterPort,
} from '../../../domain/ports/SemanticRouterPort';
import type { ConversationDecision } from '../../../domain/value-objects/conversation-decision';
import {
  actionSchema,
  assessSemanticProposal,
  CONTRACT_VERSION,
  errorCodeSchema,
  SemanticRouterResultSchema,
} from './contracts';
import type { DeterministicRoutingDecision } from './deterministic-routing';
import {
  isControlCapabilityAllowed,
  isControlSemanticDecision,
  type ControlSemanticDecision,
  type SemanticControlProvenance,
} from './control-capabilities';
import {
  isExpenseCapabilityAllowed,
  isExpenseSemanticDecision,
  type ExpenseSemanticDecision,
} from './expense-capabilities';
import {
  isEnabledOptionSelectionState,
  isOptionSelectionSemanticDecision,
  shouldBypassSemanticOptionSelection,
  type OptionSelectionSemanticDecision,
} from './option-capabilities';
import {
  projectOptionSelectionSnapshot,
  type OptionSelectionSnapshot,
} from './ResolveOptionReference';
import { POLICY_VERSION } from './policy';
import type { ProjectSemanticRouterInput } from './ProjectSemanticRouterInput';
import type { SemanticRoutingMode, SemanticRoutingPolicy } from './runtime-policy';
import type { ValidateConversationSnapshot } from './ValidateConversationSnapshot';

export type SemanticPolicyOutcome =
  | 'allowed_shadow'
  | 'forbidden_action'
  | 'router_failure'
  | 'invalid_context'
  | 'stale_context'
  | 'deterministic_bypass'
  | 'not_sampled'
  | 'disabled'
  | 'enabled_capability_unavailable'
  | 'allowed_enabled'
  | 'dispatch_rejected'
  | 'dispatch_failed';

export type SemanticFallbackReason =
  | 'state_off'
  | 'outside_cohort'
  | 'not_sampled'
  | 'deterministic_bypass'
  | 'shadow_only';

export type SemanticRoutingTurnOutcome =
  | {
      readonly status: 'settings_action';
      readonly decision: Extract<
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
      readonly expected: ConversationStatePrecondition;
    }
  | {
      readonly status: 'choice_controls';
      readonly decision: Extract<ConversationDecision, { action: 'request_choice_controls' }>;
      readonly expected: ConversationStatePrecondition;
    }
  | {
      readonly status: 'query_action';
      readonly decision: CurrentDataQueryDecision;
      readonly expected: ConversationStatePrecondition;
    }
  | {
      readonly status: 'review_controls';
      readonly decision: Extract<ConversationDecision, { action: 'request_review_controls' }>;
      readonly expected: ConversationStatePrecondition;
    }
  | {
      readonly status: 'help_action';
      readonly decision: ContextualHelpRequest;
      readonly expected: ConversationStatePrecondition;
    }
  | { readonly status: 'deterministic'; readonly reason: SemanticFallbackReason }
  | {
      readonly status: 'expense_action';
      readonly decision: ExpenseSemanticDecision;
      readonly expected: ConversationStatePrecondition;
    }
  | {
      readonly status: 'control_action';
      readonly decision: ControlSemanticDecision;
      readonly expected: ConversationStatePrecondition;
      readonly provenance: SemanticControlProvenance;
    }
  | {
      readonly status: 'option_selection';
      readonly decision: OptionSelectionSemanticDecision;
      readonly expected: ConversationStatePrecondition;
      readonly snapshot: OptionSelectionSnapshot;
    }
  | {
      readonly status: 'clarification';
      readonly reason:
        | 'ambiguous_intent'
        | 'mixed_intents'
        | 'ambiguous_reference'
        | 'not_found'
        | 'stale_context'
        | 'unsupported_action'
        | 'router_failure';
    };

export interface ResolveSemanticRoutingTurn {
  execute(input: {
    readonly userId: string;
    readonly externalMessageId: string;
    readonly rawMessage: string;
    readonly channel?: 'telegram' | 'whatsapp';
    readonly conversationState: ConversationState;
    readonly deterministicDecision: DeterministicRoutingDecision;
  }): Promise<SemanticRoutingTurnOutcome>;
}

export interface SemanticRoutingObservation {
  readonly event: 'semantic_router_observation';
  readonly reviewControlIntent?: 'confirm' | 'cancel' | 'show' | undefined;
  readonly helpTopic?: ContextualHelpTopic | undefined;
  readonly helpContentVersion?: string | undefined;
  readonly deliveryOutcome?: 'success' | 'failure' | undefined;
  readonly toolDispatched?: boolean | undefined;
  readonly toolResultCode?: string | undefined;
  readonly mode: SemanticRoutingMode;
  readonly state: ConversationState['currentState'];
  readonly substep: string | null;
  readonly deterministicDecision: DeterministicRoutingDecision['kind'];
  readonly proposedAction: ConversationDecision['action'] | null;
  readonly policyOutcome: SemanticPolicyOutcome;
  readonly provider: string | null;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly contractVersion: string;
  readonly policyVersion: string;
  readonly latencyMs: number | null;
  readonly errorCode:
    | SemanticRouterErrorCode
    | 'STALE_CONTEXT'
    | 'INVALID_STATE_CONTEXT'
    | 'ENABLED_CAPABILITY_UNAVAILABLE'
    | null;
}

export const SemanticRoutingObservationSchema = z
  .object({
    event: z.literal('semantic_router_observation'),
    reviewControlIntent: z.enum(['confirm', 'cancel', 'show']).optional(),
    helpTopic: z.enum(['change_sheet', 'settings_overview']).optional(),
    helpContentVersion: z
      .string()
      .regex(/^[a-zA-Z0-9._-]{1,80}$/)
      .optional(),
    deliveryOutcome: z.enum(['success', 'failure']).optional(),
    toolDispatched: z.boolean().optional(),
    toolResultCode: z
      .enum([
        'presented',
        'current_controls',
        'delivery_failed',
        'stale',
        'expired',
        'operation_in_progress',
        'review',
        'conflict',
        'clarification_required',
        'available',
        'setup_required',
        'unsupported_topic',
        'empty',
        'missing_configuration',
        'unavailable',
        'stale_context',
        'invalid_state_context',
        'unsupported_action',
        'dispatch_failed',
        'oauth_rejected',
        'lease_lost',
      ])
      .optional(),
    mode: z.enum(['off', 'shadow', 'enabled']),
    state: z.enum(FSM_STATES),
    substep: z.string().min(1).max(80).nullable(),
    deterministicDecision: z.enum([
      'fsm_handler',
      'expense_guidance',
      'typed_callback',
      'sensitive_command',
      'unsupported',
    ]),
    proposedAction: actionSchema.nullable(),
    policyOutcome: z.enum([
      'allowed_shadow',
      'forbidden_action',
      'router_failure',
      'invalid_context',
      'stale_context',
      'deterministic_bypass',
      'not_sampled',
      'disabled',
      'enabled_capability_unavailable',
      'allowed_enabled',
      'dispatch_rejected',
      'dispatch_failed',
    ]),
    provider: z
      .string()
      .regex(/^[a-zA-Z0-9._/-]{1,120}$/)
      .nullable(),
    model: z
      .string()
      .regex(/^[a-zA-Z0-9._/-]{1,120}$/)
      .nullable(),
    promptVersion: z
      .string()
      .regex(/^[a-zA-Z0-9._-]{1,80}$/)
      .nullable(),
    contractVersion: z.literal(CONTRACT_VERSION),
    policyVersion: z.literal(POLICY_VERSION),
    latencyMs: z.number().finite().nonnegative().nullable(),
    errorCode: errorCodeSchema
      .or(z.enum(['STALE_CONTEXT', 'INVALID_STATE_CONTEXT', 'ENABLED_CAPABILITY_UNAVAILABLE']))
      .nullable(),
  })
  .strict() satisfies z.ZodType<SemanticRoutingObservation>;

export interface SemanticRoutingTelemetryPort {
  record(observation: SemanticRoutingObservation): void;
}

interface ObserveSemanticRoutingDeps {
  readonly policy: SemanticRoutingPolicy;
  readonly projector: Pick<ProjectSemanticRouterInput, 'execute' | 'substepFor'>;
  readonly router: SemanticRouterPort | null;
  readonly snapshotValidator: Pick<ValidateConversationSnapshot, 'execute'>;
  readonly telemetry: SemanticRoutingTelemetryPort;
  readonly optionSelectionAvailable?: boolean;
  readonly expenseChoiceSelectionAvailable?: boolean;
  readonly controlActionAvailable?: boolean;
  readonly queryActionAvailable?: boolean;
}

export class ObserveSemanticRouting implements ResolveSemanticRoutingTurn {
  private readonly pendingDispatchObservations = new WeakMap<
    Extract<
      SemanticRoutingTurnOutcome,
      {
        status:
          | 'expense_action'
          | 'option_selection'
          | 'control_action'
          | 'help_action'
          | 'review_controls'
          | 'query_action'
          | 'choice_controls'
          | 'settings_action';
      }
    >,
    SemanticRoutingObservation
  >();

  constructor(private readonly deps: ObserveSemanticRoutingDeps) {}

  canOfferExpenseChoiceSelection(
    userId: string,
    kind: 'category' | 'subcategory' = 'category',
  ): boolean {
    return (
      this.deps.router !== null &&
      this.deps.expenseChoiceSelectionAvailable !== false &&
      this.deps.policy.canOfferFreeText?.({
        userId,
        state: 'EXPENSE_CORRECTING',
        substep: kind === 'category' ? 'category-choice' : 'subcategory-choice',
      }) === true
    );
  }

  recordAdmissionRejected(
    turn: SemanticRoutingTurnOutcome | undefined,
    reason: 'oauth_rejected' | 'lease_lost' | 'stale_context',
  ): void {
    if (!turn || !('expected' in turn)) return;
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    this.record({
      ...observation,
      policyOutcome: 'dispatch_rejected',
      toolDispatched: false,
      toolResultCode: reason,
    });
  }

  recordSettingsDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'settings_action' }>,
    status: string,
    deliveryOutcome?: 'success' | 'failure',
  ): void {
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    this.record({
      ...observation,
      toolDispatched: true,
      toolResultCode: status,
      ...(deliveryOutcome ? { deliveryOutcome } : {}),
      policyOutcome:
        status === 'stale_context'
          ? 'dispatch_rejected'
          : status === 'delivery_failed' || status === 'unavailable'
            ? 'dispatch_failed'
            : 'allowed_enabled',
    });
  }

  recordHelpDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'help_action' }>,
    result: ContextualHelpResult,
    deliveryOutcome: 'success' | 'failure',
  ): void {
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    this.record({
      ...observation,
      helpTopic: turn.decision.topic,
      ...('guidance' in result ? { helpContentVersion: result.guidance.contentVersion } : {}),
      toolDispatched: true,
      toolResultCode: result.code,
      deliveryOutcome,
      policyOutcome:
        result.code === 'available' || result.code === 'setup_required'
          ? 'allowed_enabled'
          : result.code === 'unavailable'
            ? 'dispatch_failed'
            : 'dispatch_rejected',
    });
  }

  recordQueryDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'query_action' }>,
    result: { readonly code: string },
    deliveryOutcome: 'success' | 'failure',
    dispatched = true,
  ): void {
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    this.record({
      ...observation,
      toolDispatched: dispatched,
      toolResultCode: result.code,
      deliveryOutcome,
      policyOutcome:
        result.code === 'unavailable'
          ? 'dispatch_failed'
          : ['stale_context', 'invalid_state_context', 'lease_lost'].includes(result.code)
            ? 'dispatch_rejected'
            : 'allowed_enabled',
    });
  }

  recordReviewControlsDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'review_controls' }>,
    status: string,
    deliveryOutcome?: 'success' | 'failure',
  ): void {
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    this.record({
      ...observation,
      toolDispatched: true,
      toolResultCode: status,
      ...(deliveryOutcome ? { deliveryOutcome } : {}),
      policyOutcome:
        status === 'presented' || status === 'current_controls'
          ? 'allowed_enabled'
          : 'dispatch_rejected',
    });
  }

  recordChoiceControlsDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'choice_controls' }>,
    status: string,
    deliveryOutcome: 'success' | 'failure',
    dispatched = true,
  ): void {
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    const result = [
      'current_controls',
      'presented',
      'delivery_failed',
      'unavailable',
      'stale',
      'expired',
      'operation_in_progress',
      'lease_lost',
    ].includes(status)
      ? status
      : 'unavailable';
    this.record({
      ...observation,
      toolDispatched: dispatched,
      toolResultCode: result,
      deliveryOutcome,
      policyOutcome:
        status === 'presented' || status === 'current_controls'
          ? 'allowed_enabled'
          : 'dispatch_rejected',
    });
  }

  recordExpenseDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'expense_action' }>,
    outcome: {
      readonly status: string;
      readonly reason?: string;
      readonly result?: { readonly code: string };
      readonly toolDispatched?: boolean | undefined;
    },
  ): void {
    this.recordDispatch(turn, outcome);
  }

  recordOptionDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'option_selection' }>,
    outcome: {
      readonly status: string;
      readonly reason?: string;
      readonly result?: { readonly code: string };
      readonly toolDispatched?: boolean | undefined;
    },
  ): void {
    this.recordDispatch(turn, outcome);
  }

  recordControlDispatch(
    turn: Extract<SemanticRoutingTurnOutcome, { status: 'control_action' }>,
    outcome: {
      readonly status: string;
      readonly reason?: string;
      readonly result?: { readonly code: string };
      readonly toolDispatched?: boolean | undefined;
    },
  ): void {
    this.recordDispatch(turn, outcome);
  }

  private recordDispatch(
    turn: Extract<
      SemanticRoutingTurnOutcome,
      {
        status:
          | 'expense_action'
          | 'option_selection'
          | 'control_action'
          | 'help_action'
          | 'review_controls'
          | 'query_action'
          | 'choice_controls'
          | 'settings_action';
      }
    >,
    outcome: {
      readonly status: string;
      readonly reason?: string;
      readonly result?: { readonly code: string };
      readonly toolDispatched?: boolean | undefined;
    },
  ): void {
    const observation = this.pendingDispatchObservations.get(turn);
    if (!observation) return;
    this.pendingDispatchObservations.delete(turn);
    this.record({
      ...observation,
      ...(turn.status === 'option_selection' && turn.snapshot.state === 'EXPENSE_CORRECTING'
        ? {
            toolDispatched: true,
            toolResultCode: [
              'review',
              'stale',
              'conflict',
              'unavailable',
              'clarification_required',
            ].includes(outcome.status)
              ? outcome.status
              : 'unavailable',
          }
        : {}),
      policyOutcome:
        outcome.status === 'clarification_required'
          ? outcome.reason === 'dispatch_failed'
            ? 'dispatch_failed'
            : 'dispatch_rejected'
          : ['selection_rejected', 'edit_rejected', 'stale', 'conflict', 'unavailable'].includes(
                outcome.status,
              )
            ? 'dispatch_rejected'
            : 'allowed_enabled',
    });
  }

  async execute(input: {
    readonly userId: string;
    readonly externalMessageId: string;
    readonly rawMessage: string;
    readonly channel?: 'telegram' | 'whatsapp';
    readonly conversationState: ConversationState;
    readonly deterministicDecision: DeterministicRoutingDecision;
  }): Promise<SemanticRoutingTurnOutcome> {
    const messageKind =
      input.deterministicDecision.kind === 'typed_callback'
        ? 'typed_callback'
        : isExplicitReviewScope(input.conversationState, input.channel) ||
            isExpenseChoiceScope(input.conversationState, input.channel) ||
            isSettingsInteractionScope(input.conversationState, input.channel) ||
            (input.channel === 'telegram' &&
              input.deterministicDecision.kind === 'sensitive_command' &&
              input.deterministicDecision.command === 'settings')
          ? 'free_text'
          : input.deterministicDecision.kind === 'sensitive_command'
            ? 'sensitive_command'
            : shouldBypassSemanticOptionSelection(input.conversationState, input.rawMessage)
              ? 'sensitive_command'
              : 'free_text';
    const substep = this.deps.projector.substepFor(input.conversationState);
    const resolution = this.deps.policy.resolve({
      userId: input.userId,
      externalMessageId: input.externalMessageId,
      state: input.conversationState.currentState,
      substep,
      messageKind,
      providerAvailable: this.deps.router !== null,
    });
    const base = {
      event: 'semantic_router_observation' as const,
      state: input.conversationState.currentState,
      substep,
      deterministicDecision: input.deterministicDecision.kind,
      proposedAction: null,
      provider: null,
      model: null,
      promptVersion: null,
      contractVersion: CONTRACT_VERSION,
      policyVersion: POLICY_VERSION,
      latencyMs: null,
      errorCode: null,
    };

    if (resolution.mode === 'off') {
      this.record({
        ...base,
        mode: 'off',
        policyOutcome:
          resolution.reason === 'deterministic_bypass'
            ? 'deterministic_bypass'
            : resolution.reason === 'not_sampled' || resolution.reason === 'outside_cohort'
              ? 'not_sampled'
              : 'disabled',
      });
      return { status: 'deterministic', reason: resolution.reason };
    }
    if (resolution.mode === 'unavailable') {
      if (resolution.code === 'UNSUPPORTED_CONFIGURATION') {
        const projection = this.deps.projector.execute({
          rawMessage: input.rawMessage,
          ...(input.channel ? { channel: input.channel } : {}),
          conversationState: input.conversationState,
        });
        if (projection.status === 'unsupported') {
          this.record({
            ...base,
            mode: resolution.requestedMode,
            policyOutcome: 'invalid_context',
            errorCode: 'INVALID_STATE_CONTEXT',
          });
          return resolution.requestedMode === 'enabled'
            ? { status: 'clarification', reason: 'unsupported_action' }
            : { status: 'deterministic', reason: 'shadow_only' };
        }
      }
      this.record({
        ...base,
        mode: resolution.requestedMode,
        policyOutcome:
          resolution.code === 'ENABLED_CAPABILITY_UNAVAILABLE'
            ? 'enabled_capability_unavailable'
            : 'router_failure',
        errorCode: resolution.code === 'PROVIDER_UNAVAILABLE' ? 'PROVIDER_ERROR' : resolution.code,
      });
      return resolution.requestedMode === 'enabled'
        ? { status: 'clarification', reason: 'unsupported_action' }
        : { status: 'deterministic', reason: 'shadow_only' };
    }

    const projection = this.deps.projector.execute({
      rawMessage: input.rawMessage,
      ...(input.channel ? { channel: input.channel } : {}),
      conversationState: input.conversationState,
    });
    if (projection.status === 'unsupported') {
      this.record({
        ...base,
        mode: resolution.mode,
        policyOutcome: 'invalid_context',
        errorCode: 'INVALID_STATE_CONTEXT',
      });
      return resolution.mode === 'enabled'
        ? { status: 'clarification', reason: 'unsupported_action' }
        : { status: 'deterministic', reason: 'shadow_only' };
    }

    const startedAt = performance.now();
    const routerInput = {
      ...projection.input,
      allowedActions: projection.input.allowedActions.filter(
        (action) => !isCurrentDataQueryAction(action) || this.deps.queryActionAvailable === true,
      ),
    };
    let result;
    try {
      result = await this.deps.router!.decide(routerInput);
    } catch {
      if (!(await this.snapshotIsCurrent(input))) {
        this.record({
          ...base,
          mode: resolution.mode,
          policyOutcome: 'stale_context',
          latencyMs: performance.now() - startedAt,
          errorCode: 'STALE_CONTEXT',
        });
        return resolution.mode === 'enabled'
          ? { status: 'clarification', reason: 'stale_context' }
          : { status: 'deterministic', reason: 'shadow_only' };
      }
      this.record({
        ...base,
        mode: resolution.mode,
        policyOutcome: 'router_failure',
        latencyMs: performance.now() - startedAt,
        errorCode: 'PROVIDER_ERROR',
      });
      return resolution.mode === 'enabled'
        ? { status: 'clarification', reason: 'router_failure' }
        : { status: 'deterministic', reason: 'shadow_only' };
    }
    const parsedResult = SemanticRouterResultSchema.safeParse(result);
    if (!parsedResult.success) {
      this.record({
        ...base,
        mode: resolution.mode,
        policyOutcome: 'router_failure',
        latencyMs: performance.now() - startedAt,
        errorCode: 'INVALID_OUTPUT',
      });
      return resolution.mode === 'enabled'
        ? { status: 'clarification', reason: 'router_failure' }
        : { status: 'deterministic', reason: 'shadow_only' };
    }
    result = parsedResult.data;
    const metadata = {
      provider: result.metadata.provider,
      model: result.metadata.model,
      promptVersion: result.metadata.promptVersion,
      latencyMs: result.metadata.latencyMs,
    };
    if (!(await this.snapshotIsCurrent(input))) {
      this.record({
        ...base,
        ...metadata,
        mode: resolution.mode,
        proposedAction: result.status === 'proposed' ? result.decision.action : null,
        policyOutcome: 'stale_context',
        errorCode: 'STALE_CONTEXT',
      });
      return resolution.mode === 'enabled'
        ? { status: 'clarification', reason: 'stale_context' }
        : { status: 'deterministic', reason: 'shadow_only' };
    }
    const assessment = assessSemanticProposal(routerInput, result);
    if (assessment.status === 'router_failure') {
      this.record({
        ...base,
        ...metadata,
        mode: resolution.mode,
        policyOutcome: 'router_failure',
        errorCode: assessment.code,
      });
      return resolution.mode === 'enabled'
        ? { status: 'clarification', reason: 'router_failure' }
        : { status: 'deterministic', reason: 'shadow_only' };
    }

    if (resolution.mode === 'shadow') {
      this.record({
        ...base,
        ...metadata,
        mode: 'shadow',
        proposedAction: assessment.decision.action,
        ...(assessment.decision.action === 'request_review_controls'
          ? { reviewControlIntent: assessment.decision.intent }
          : {}),
        ...(assessment.decision.action === 'request_contextual_help'
          ? { helpTopic: assessment.decision.topic }
          : {}),
        policyOutcome: assessment.status === 'allowed' ? 'allowed_shadow' : 'forbidden_action',
      });
      return { status: 'deterministic', reason: 'shadow_only' };
    }

    if (assessment.status !== 'allowed') {
      this.record({
        ...base,
        ...metadata,
        mode: 'enabled',
        proposedAction: assessment.decision.action,
        ...(assessment.decision.action === 'request_review_controls'
          ? { reviewControlIntent: assessment.decision.intent }
          : {}),
        ...(assessment.decision.action === 'request_contextual_help'
          ? { helpTopic: assessment.decision.topic }
          : {}),
        policyOutcome: 'forbidden_action',
        errorCode: null,
      });
      return { status: 'clarification', reason: 'unsupported_action' };
    }

    if (
      assessment.decision.action === 'request_clarification' ||
      assessment.decision.action === 'out_of_scope'
    ) {
      this.record({
        ...base,
        ...metadata,
        mode: 'enabled',
        proposedAction: assessment.decision.action,
        policyOutcome: 'allowed_enabled',
      });
      return {
        status: 'clarification',
        reason:
          assessment.decision.action === 'request_clarification' &&
          (assessment.decision.reason === 'ambiguous_intent' ||
            assessment.decision.reason === 'mixed_intents')
            ? assessment.decision.reason
            : 'unsupported_action',
      };
    }

    const expected = {
      revision: input.conversationState.revision,
      currentState: input.conversationState.currentState,
      expiry: 'unexpired',
    } as const;
    const observation: SemanticRoutingObservation = {
      ...base,
      ...metadata,
      mode: 'enabled',
      proposedAction: assessment.decision.action,
      ...(assessment.decision.action === 'request_review_controls'
        ? { reviewControlIntent: assessment.decision.intent }
        : {}),
      ...(assessment.decision.action === 'request_contextual_help'
        ? { helpTopic: assessment.decision.topic }
        : {}),
      policyOutcome: 'allowed_enabled',
    };

    if (
      assessment.decision.action === 'request_settings_entry' ||
      (isSettingsInteractionScope(input.conversationState, input.channel) &&
        isSettingsSemanticDecision(assessment.decision))
    ) {
      const turn = { status: 'settings_action', decision: assessment.decision, expected } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }
    if (assessment.decision.action === 'request_choice_controls') {
      const turn = { status: 'choice_controls', decision: assessment.decision, expected } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }
    if (assessment.decision.action === 'request_review_controls') {
      const turn = { status: 'review_controls', decision: assessment.decision, expected } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }

    if (assessment.decision.action === 'request_contextual_help') {
      const turn = { status: 'help_action', decision: assessment.decision, expected } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }

    if (isCurrentDataQueryDecision(assessment.decision)) {
      if (
        this.deps.queryActionAvailable !== true ||
        !isCurrentDataQueryScope(input.conversationState, input.channel ?? 'telegram')
      ) {
        this.record({
          ...observation,
          policyOutcome: 'enabled_capability_unavailable',
          errorCode: 'ENABLED_CAPABILITY_UNAVAILABLE',
        });
        return { status: 'clarification', reason: 'unsupported_action' };
      }
      const turn = { status: 'query_action', decision: assessment.decision, expected } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }

    if (isOptionSelectionSemanticDecision(assessment.decision)) {
      const snapshot = projectOptionSelectionSnapshot(input.conversationState);
      if (
        (snapshot?.state === 'EXPENSE_CORRECTING'
          ? this.deps.expenseChoiceSelectionAvailable === false
          : this.deps.optionSelectionAvailable === false) ||
        !isEnabledOptionSelectionState(input.conversationState) ||
        snapshot === null
      ) {
        this.record({
          ...observation,
          policyOutcome: 'enabled_capability_unavailable',
          errorCode: 'ENABLED_CAPABILITY_UNAVAILABLE',
        });
        return { status: 'clarification', reason: 'unsupported_action' };
      }
      const turn = {
        status: 'option_selection',
        decision: assessment.decision,
        expected,
        snapshot,
      } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }

    if (isControlSemanticDecision(assessment.decision)) {
      if (
        this.deps.controlActionAvailable === false ||
        !isControlCapabilityAllowed(
          input.conversationState.currentState,
          substep,
          assessment.decision,
        )
      ) {
        this.record({
          ...observation,
          policyOutcome: 'enabled_capability_unavailable',
          errorCode: 'ENABLED_CAPABILITY_UNAVAILABLE',
        });
        return { status: 'clarification', reason: 'unsupported_action' };
      }
      const turn = {
        status: 'control_action',
        decision: assessment.decision,
        expected,
        provenance: {
          kind: 'semantic_proposal',
          sourceMessageId: input.externalMessageId,
        },
      } as const;
      this.pendingDispatchObservations.set(turn, observation);
      return turn;
    }

    if (
      !isExpenseSemanticDecision(assessment.decision) ||
      !isExpenseCapabilityAllowed(input.conversationState.currentState, assessment.decision)
    ) {
      this.record({
        ...observation,
        policyOutcome: 'enabled_capability_unavailable',
        errorCode: 'ENABLED_CAPABILITY_UNAVAILABLE',
      });
      return { status: 'clarification', reason: 'unsupported_action' };
    }

    const turn = {
      status: 'expense_action',
      decision: assessment.decision,
      expected,
    } as const;
    this.pendingDispatchObservations.set(turn, observation);
    return turn;
  }

  private async snapshotIsCurrent(input: {
    readonly userId: string;
    readonly conversationState: ConversationState;
  }): Promise<boolean> {
    try {
      const snapshot = await this.deps.snapshotValidator.execute({
        userId: input.userId,
        expected: {
          revision: input.conversationState.revision,
          currentState: input.conversationState.currentState,
          expiry: 'unexpired',
        },
      });
      return snapshot.status === 'current';
    } catch {
      return false;
    }
  }

  private record(observation: SemanticRoutingObservation): SemanticRoutingObservation {
    const parsed = SemanticRoutingObservationSchema.safeParse(observation);
    if (!parsed.success) return observation;
    try {
      this.deps.telemetry.record(parsed.data);
    } catch {
      // Shadow telemetry must never prevent the deterministic route.
    }
    return parsed.data;
  }
}
