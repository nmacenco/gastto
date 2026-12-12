import {
  parseExpenseChoiceCallback,
  parseExpenseCatalogCallback,
} from '../../domain/value-objects/expense-choice-callback';
// LAYER: Application
// Shared type for BullMQ job data enqueued by the webhook route.
// Lives in the Application layer because both the route (Interfaces)
// and the thin worker (Interfaces) depend on its shape.
// Timestamp is serialized as ISO string because BullMQ job data
// must be JSON-serializable.

import { z } from 'zod';
import { parseSettingsCallback } from '../../domain/value-objects/settings-callback';
import { parseOnboardingCallback } from '../../domain/value-objects/onboarding-callback';
import { parseFinancialControlCallback } from '../../domain/value-objects/financial-control-callback';

const BoundCallbackDataSchema = z
  .object({
    version: z.literal(1),
    action: z.enum(['confirm', 'correct', 'cancel']),
    operationId: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
    reviewRevision: z.number().int().positive().safe(),
  })
  .strict();

const LegacyCallbackDataSchema = z
  .object({
    action: z.enum(['confirm', 'correct', 'cancel']),
    field: z.string().min(1).optional(),
  })
  .strict();

const InvalidCallbackDataSchema = z.object({ invalid: z.literal(true) }).strict();

export const CallbackDataSchema = z.union([
  z
    .object({
      settings: z
        .string()
        .max(64)
        .refine((value) => parseSettingsCallback(value) !== null),
    })
    .strict(),
  z
    .object({
      choice: z
        .string()
        .max(64)
        .refine(
          (value) =>
            parseExpenseChoiceCallback(value) !== null ||
            parseExpenseCatalogCallback(value) !== null,
        ),
    })
    .strict(),
  z
    .object({
      onboarding: z
        .string()
        .max(64)
        .refine((value) => parseOnboardingCallback(value) !== null),
    })
    .strict(),
  z
    .object({
      financialControl: z
        .string()
        .max(64)
        .refine((value) => parseFinancialControlCallback(value) !== null),
    })
    .strict(),
  BoundCallbackDataSchema,
  LegacyCallbackDataSchema,
  InvalidCallbackDataSchema,
]);

export const IncomingMessageJobDataSchema = z
  .object({
    messageType: z.enum(['TEXT', 'UNSUPPORTED', 'MALFORMED', 'CALLBACK']),
    chatId: z.string().min(1),
    userId: z.string().min(1).optional(),
    text: z.string().optional(),
    callbackData: CallbackDataSchema.optional(),
    timestamp: z.string().datetime({ offset: true }),
    channel: z.enum(['telegram', 'whatsapp']),
    externalMessageId: z.string().min(1),
    rawPayload: z.unknown().optional(),
  })
  .strict();

export type IncomingMessageJobData = z.infer<typeof IncomingMessageJobDataSchema>;
