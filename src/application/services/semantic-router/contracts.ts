// LAYER: Application. Runtime trust boundaries; domain types remain library-neutral.
import { z } from 'zod';
import { FSM_STATES } from '../../../domain/entities/ConversationState';
import type {
  SemanticRouterInput,
  SemanticRouterResult,
} from '../../../domain/ports/SemanticRouterPort';
import type { ConversationDecision } from '../../../domain/value-objects/conversation-decision';
import { CONTEXTUAL_HELP_TOPICS } from '../../../domain/value-objects/contextual-help';
import { allowedActionsFor } from './policy';
import {
  settingsMappingDecisionSchema,
  settingsMappingContextSchema,
} from '../settings-mapping-context';

export const CONTRACT_VERSION = 'semantic-contract-v12';
export const helpTopicSchema = z.enum(CONTEXTUAL_HELP_TOPICS);
export const actionSchema = z.enum([
  'request_settings_entry',
  'request_settings_controls',
  'find_settings_file',
  'edit_settings_draft',
  'edit_settings_mapping',
  'request_choice_controls',
  'request_review_controls',
  'register_expense',
  'cancel_current_flow',
  'correct_expense',
  'list_expense_categories',
  'get_current_destination',
  'request_contextual_help',
  'provide_missing_expense_data',
  'undo_last_expense',
  'select_option',
  'request_save_retry',
  'request_reconfiguration',
  'request_clarification',
  'out_of_scope',
]);
export const ConversationDecisionSchema = z.discriminatedUnion('action', [
  settingsMappingDecisionSchema,
  z.object({ action: z.literal('request_settings_entry') }).strict(),
  z
    .object({
      action: z.literal('find_settings_file'),
      kind: z.enum(['search', 'link']),
      userReference: z.string().trim().min(1).max(2048),
    })
    .strict(),
  z
    .object({
      action: z.literal('request_settings_controls'),
      intent: z.enum(['show', 'confirm', 'cancel', 'back']),
    })
    .strict(),
  z
    .object({
      action: z.literal('edit_settings_draft'),
      kind: z.enum(['mapping', 'categories', 'payment_methods']),
    })
    .strict(),
  z
    .object({
      action: z.literal('request_choice_controls'),
      intent: z.enum(['show', 'back', 'cancel', 'add', 'next', 'previous', 'confirm', 'choose']),
    })
    .strict(),
  z
    .object({
      action: z.literal('request_review_controls'),
      intent: z.enum(['confirm', 'cancel', 'show']),
    })
    .strict(),
  z.object({ action: z.literal('register_expense') }).strict(),
  z.object({ action: z.literal('cancel_current_flow') }).strict(),
  z.object({ action: z.literal('correct_expense') }).strict(),
  z.object({ action: z.literal('list_expense_categories') }).strict(),
  z.object({ action: z.literal('get_current_destination') }).strict(),
  z.object({ action: z.literal('request_contextual_help'), topic: helpTopicSchema }).strict(),
  z.object({ action: z.literal('provide_missing_expense_data') }).strict(),
  z.object({ action: z.literal('undo_last_expense') }).strict(),
  z.object({ action: z.literal('request_save_retry') }).strict(),
  z.object({ action: z.literal('request_reconfiguration') }).strict(),
  z.object({ action: z.literal('out_of_scope') }).strict(),
  z
    .object({
      action: z.literal('select_option'),
      userReference: z.string().trim().min(1).max(200),
    })
    .strict(),
  z
    .object({
      action: z.literal('request_clarification'),
      reason: z.enum([
        'ambiguous_intent',
        'mixed_intents',
        'ambiguous_reference',
        'explicit_confirmation_required',
      ]),
    })
    .strict(),
]) satisfies z.ZodType<ConversationDecision>;

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const date = new Date(`${v}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === v;
  });
export const SemanticRouterInputSchema = z
  .object({
    rawMessage: z
      .string()
      .min(1)
      .max(8000)
      .refine((v) => v.trim().length > 0),
    state: z.enum(FSM_STATES),
    substep: z.string().min(1).max(80).nullable(),
    allowedActions: z.array(actionSchema).min(1).max(10),
    context: z
      .object({
        settingsMapping: settingsMappingContextSchema.optional(),
        help: z
          .object({ topics: z.array(helpTopicSchema).min(1).max(2) })
          .strict()
          .nullable()
          .optional(),
        pendingQuestion: z.string().min(1).max(1000).nullable(),
        missingFields: z.array(z.enum(['monto', 'moneda'])).max(2),
        expense: z
          .object({
            amount: z.number().finite().nonnegative().nullable(),
            currency: z.enum(['ARS', 'EUR', 'USD', 'MXN', 'GBP', 'BRL']).nullable(),
            date: dateSchema.nullable(),
            concept: z.string().max(500).nullable(),
          })
          .strict()
          .nullable(),
        options: z
          .array(
            z
              .object({ position: z.number().int().positive(), label: z.string().min(1).max(200) })
              .strict(),
          )
          .max(20),
      })
      .strict(),
  })
  .strict()
  .superRefine((input, ctx) => {
    const allowed = allowedActionsFor(input.state, input.substep);
    if (!allowed || input.allowedActions.some((a) => !allowed.includes(a))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['allowedActions'],
        message: 'Unsupported state/substep or action expansion',
      });
    }
    if (
      new Set(input.allowedActions).size !== input.allowedActions.length ||
      new Set(input.context.missingFields).size !== input.context.missingFields.length ||
      new Set(input.context.options.map((o) => o.position)).size !== input.context.options.length
    ) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Duplicate values' });
    }
    if (
      input.context.help &&
      (!input.allowedActions.includes('request_contextual_help') ||
        new Set(input.context.help.topics).size !== input.context.help.topics.length)
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['context', 'help'],
        message: 'Unsupported or duplicate help topics',
      });
    if (JSON.stringify(input).length > 20000)
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Input too large' });
    if (
      input.context.settingsMapping &&
      (input.state !== 'SETTINGS_MAPPING' || input.substep !== 'settings-mapping')
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Mapping context outside mapping review',
      });
    if (input.allowedActions.includes('edit_settings_mapping') && !input.context.settingsMapping)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Mapping action requires reviewed columns',
      });
  }) satisfies z.ZodType<SemanticRouterInput>;

export const errorCodeSchema = z.enum([
  'INVALID_INPUT',
  'INPUT_TOO_LARGE',
  'UNSUPPORTED_CONFIGURATION',
  'TIMEOUT',
  'PROVIDER_ERROR',
  'MODEL_REFUSAL',
  'INVALID_OUTPUT',
  'OUTPUT_TOO_LARGE',
]);
export const metadataSchema = z
  .object({
    provider: z.string().regex(/^[a-zA-Z0-9._/-]{1,120}$/),
    model: z.string().regex(/^[a-zA-Z0-9._/-]{1,120}$/),
    promptVersion: z.string().regex(/^[a-zA-Z0-9._-]{1,80}$/),
    contractVersion: z.literal(CONTRACT_VERSION),
    latencyMs: z.number().finite().nonnegative(),
    inputTokens: z.number().int().nonnegative().nullable(),
    outputTokens: z.number().int().nonnegative().nullable(),
  })
  .strict();
export const SemanticRouterResultSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('proposed'),
      decision: ConversationDecisionSchema,
      metadata: metadataSchema,
    })
    .strict(),
  z
    .object({ status: z.literal('failed'), code: errorCodeSchema, metadata: metadataSchema })
    .strict(),
]) satisfies z.ZodType<SemanticRouterResult>;

export type ProposalAssessment =
  | { status: 'allowed' | 'forbidden_action'; decision: ConversationDecision }
  | { status: 'router_failure'; code: z.infer<typeof errorCodeSchema> };

export function assessSemanticProposal(
  input: SemanticRouterInput,
  result: SemanticRouterResult,
): ProposalAssessment {
  if (!SemanticRouterInputSchema.safeParse(input).success)
    return { status: 'router_failure', code: 'INVALID_INPUT' };
  const parsed = SemanticRouterResultSchema.safeParse(result);
  if (!parsed.success) return { status: 'router_failure', code: 'INVALID_OUTPUT' };
  if (parsed.data.status === 'failed') return { status: 'router_failure', code: parsed.data.code };
  return {
    status:
      input.allowedActions.includes(parsed.data.decision.action) &&
      (parsed.data.decision.action !== 'edit_settings_mapping' ||
        input.context.settingsMapping !== undefined) &&
      (parsed.data.decision.action !== 'request_choice_controls' ||
        (input.substep === 'catalog-confirmation'
          ? ['show', 'confirm', 'choose', 'back', 'cancel'].includes(parsed.data.decision.intent)
          : ['show', 'back', 'cancel', 'add', 'next', 'previous'].includes(
              parsed.data.decision.intent,
            ))) &&
      (parsed.data.decision.action !== 'request_contextual_help' ||
        input.context.help?.topics.includes(parsed.data.decision.topic) === true)
        ? 'allowed'
        : 'forbidden_action',
    decision: parsed.data.decision,
  };
}
