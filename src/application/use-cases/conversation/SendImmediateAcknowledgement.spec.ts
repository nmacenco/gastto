// LAYER: Application / Tests
// Unit tests for SendImmediateAcknowledgement use case.
// Covers success, port-level failure, and unexpected exceptions.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SendImmediateAcknowledgement } from './SendImmediateAcknowledgement';
import type { MessagingOutputPort, SendResult } from '../../ports/output/messaging.port';
import type { AccessRequestRepository } from '../../../domain/ports/AccessRequestRepository';
import type { IUserRepository } from '../../../domain/ports/repositories';
import {
  AccountDeletionInProgressError,
  type AccountExternalWorkFence,
} from '../../ports/AccountExternalWorkFence';

const mockSendMessage = vi.fn();

function buildMockPort(): MessagingOutputPort {
  return { sendMessage: mockSendMessage };
}

const baseInput = { chatId: '123456789', channel: 'telegram' as const };

describe('SendImmediateAcknowledgement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSendMessage.mockResolvedValue({ status: 'success' } satisfies SendResult);
  });

  it('sends the processing acknowledgment and returns the success result', async () => {
    const messagingPort = buildMockPort();
    const useCase = new SendImmediateAcknowledgement(messagingPort);

    const result = await useCase.execute(baseInput);

    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    expect(mockSendMessage).toHaveBeenCalledWith('123456789', 'Recibido, procesando tu mensaje…');
    expect(result).toEqual({ status: 'success' });
  });

  it('returns the failure result from the port without throwing', async () => {
    const failure: SendResult = { status: 'failure', errorCode: 'SEND_FAILED' };
    mockSendMessage.mockResolvedValue(failure);
    const messagingPort = buildMockPort();
    const useCase = new SendImmediateAcknowledgement(messagingPort);

    const result = await useCase.execute(baseInput);

    expect(mockSendMessage).toHaveBeenCalledTimes(1);
    expect(result).toEqual(failure);
  });

  it('surfaces a rejected sendMessage as a SendResultFailure', async () => {
    mockSendMessage.mockRejectedValue(new Error('Network timeout'));
    const messagingPort = buildMockPort();
    const useCase = new SendImmediateAcknowledgement(messagingPort);

    const result = await useCase.execute(baseInput);

    expect(result).toEqual({ status: 'failure', errorCode: 'SEND_FAILED' });
  });

  it('accepts an optional userId', async () => {
    const messagingPort = buildMockPort();
    const useCase = new SendImmediateAcknowledgement(messagingPort);

    await useCase.execute({ ...baseInput, userId: 'user-123' });

    expect(mockSendMessage).toHaveBeenCalledWith('123456789', 'Recibido, procesando tu mensaje…');
  });

  it('accepts whatsapp as channel', async () => {
    const messagingPort = buildMockPort();
    const useCase = new SendImmediateAcknowledgement(messagingPort);

    await useCase.execute({ ...baseInput, channel: 'whatsapp' });

    expect(mockSendMessage).toHaveBeenCalledWith('123456789', 'Recibido, procesando tu mensaje…');
  });

  it('does not send a processing acknowledgment before Telegram access is approved', async () => {
    const findByMessagingIdentity = vi.fn().mockResolvedValue({ userId: 'user-123' });
    const findApproved = vi.fn().mockResolvedValue(null);
    const useCase = new SendImmediateAcknowledgement(
      buildMockPort(),
      { findApproved } as unknown as AccessRequestRepository,
      { findByMessagingIdentity } as unknown as IUserRepository,
    );

    expect(await useCase.execute(baseInput)).toEqual({ status: 'success' });
    expect(findApproved).toHaveBeenCalledWith('user-123');
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('does not send a processing acknowledgment before a new chat has an identity', async () => {
    const findApproved = vi.fn();
    const useCase = new SendImmediateAcknowledgement(
      buildMockPort(),
      { findApproved } as unknown as AccessRequestRepository,
      { findByMessagingIdentity: vi.fn().mockResolvedValue(null) } as unknown as IUserRepository,
    );

    expect(await useCase.execute(baseInput)).toEqual({ status: 'success' });
    expect(findApproved).not.toHaveBeenCalled();
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('keeps the processing acknowledgment for approved Telegram users', async () => {
    const useCase = new SendImmediateAcknowledgement(
      buildMockPort(),
      {
        findApproved: vi.fn().mockResolvedValue({ id: 'approved-1' }),
      } as unknown as AccessRequestRepository,
      {
        findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: 'user-123' }),
      } as unknown as IUserRepository,
    );

    expect(await useCase.execute(baseInput)).toEqual({ status: 'success' });
    expect(mockSendMessage).toHaveBeenCalledWith('123456789', 'Recibido, procesando tu mensaje…');
  });

  it('does not acknowledge an identity being deleted', async () => {
    const gate = { isIdentityDeleting: vi.fn().mockResolvedValue(true) };
    const useCase = new SendImmediateAcknowledgement(buildMockPort(), undefined, undefined, gate);
    expect(await useCase.execute(baseInput)).toEqual({ status: 'success' });
    expect(gate.isIdentityDeleting).toHaveBeenCalledWith('telegram', '123456789');
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  it('uses the verified identity for the fence and skips an acknowledgment after the barrier', async () => {
    const fence = { run: vi.fn().mockRejectedValue(new AccountDeletionInProgressError()) };
    const useCase = new SendImmediateAcknowledgement(
      buildMockPort(),
      undefined,
      {
        findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: 'verified-user' }),
      } as unknown as IUserRepository,
      { isIdentityDeleting: vi.fn().mockResolvedValue(false) },
      fence,
    );

    expect(await useCase.execute({ ...baseInput, userId: 'untrusted-user' })).toEqual({
      status: 'success',
    });
    expect(fence.run).toHaveBeenCalledWith('verified-user', expect.any(Function));
    expect(mockSendMessage).not.toHaveBeenCalled();
  });

  describe('fence failure after the send', () => {
    function fencedUseCase(fence: AccountExternalWorkFence) {
      return new SendImmediateAcknowledgement(
        buildMockPort(),
        undefined,
        {
          findByMessagingIdentity: vi.fn().mockResolvedValue({ userId: 'verified-user' }),
        } as unknown as IUserRepository,
        undefined,
        fence,
      );
    }

    function fenceThatFailsAfter(error: unknown): AccountExternalWorkFence {
      return {
        async run<T>(_userId: string, work: () => Promise<T>): Promise<T> {
          await work();
          throw error;
        },
      };
    }

    it('keeps a delivered acknowledgment as success and reports the bounded fence code', async () => {
      const useCase = fencedUseCase(
        fenceThatFailsAfter(new Error('ACCOUNT_EXTERNAL_WORK_RELEASE_MISSING')),
      );

      expect(await useCase.execute(baseInput)).toEqual({
        status: 'success',
        fenceErrorCode: 'ACCOUNT_EXTERNAL_WORK_RELEASE_MISSING',
      });
      expect(mockSendMessage).toHaveBeenCalledOnce();
    });

    it('reports only the error name for an unbounded fence message', async () => {
      const useCase = fencedUseCase(fenceThatFailsAfter(new TypeError('secret detail here')));

      expect(await useCase.execute(baseInput)).toEqual({
        status: 'success',
        fenceErrorCode: 'TypeError',
      });
    });

    it('still reports SEND_FAILED when the send itself failed before the fence error', async () => {
      mockSendMessage.mockResolvedValue({ status: 'failure', errorCode: 'NETWORK' });
      const useCase = fencedUseCase(
        fenceThatFailsAfter(new Error('ACCOUNT_EXTERNAL_WORK_RELEASE_MISSING')),
      );

      expect(await useCase.execute(baseInput)).toEqual({
        status: 'failure',
        errorCode: 'SEND_FAILED',
      });
    });
  });
});
