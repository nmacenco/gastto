// LAYER: Bootstrap
// BullMQ queues used by the HTTP ingress and the workers.
import { Queue } from 'bullmq';
import type { Redis } from 'ioredis';
import type { Logger } from 'pino';
import type { ProcessMessageJobData } from '../application/ports/ProcessMessageJob';
import type { IncomingMessageJobData } from '../application/ports/IncomingMessageJob';
import { registerBullMqErrorListener } from '../interfaces/workers/bullMqRuntime';

export function buildQueues(redis: Redis, rootLogger: Logger) {
  // process-message jobs run side-effectful FSM handlers that send
  // user-facing messages. Retrying them re-runs those side effects and
  // can duplicate outbound messages (see ADR-015). The worker wraps the
  // handler in a try/catch and surfaces a single fallback message, so
  // non-lock errors must NOT be retried. Twelve attempts provide 42.5 seconds
  // of accumulated backoff for contention during spreadsheet inference.
  // This is a bounded mitigation, not a deadline for the active handler.
  // A custom backoff strategy (registered on the Worker) returns -1 for
  // every error except UserAlreadyProcessingError, ensuring only lock
  // contention triggers a retry with exponential backoff.
  const messageQueue = new Queue<ProcessMessageJobData>('process-message', {
    connection: redis,
    defaultJobOptions: {
      attempts: 12,
      backoff: { type: 'custom' },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  registerBullMqErrorListener(messageQueue, {
    logger: rootLogger,
    queue: 'process-message',
    resourceKind: 'queue',
  });

  const incomingMessageQueue = new Queue<IncomingMessageJobData>('incoming-message', {
    connection: redis,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  registerBullMqErrorListener(incomingMessageQueue, {
    logger: rootLogger,
    queue: 'incoming-message',
    resourceKind: 'queue',
  });

  const reminderQueue = new Queue('oauth-reminder', {
    connection: redis,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  });
  registerBullMqErrorListener(reminderQueue, {
    logger: rootLogger,
    queue: 'oauth-reminder',
    resourceKind: 'queue',
  });

  return { messageQueue, incomingMessageQueue, reminderQueue };
}
